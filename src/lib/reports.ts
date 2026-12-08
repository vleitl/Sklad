import "server-only";
import { sql, type Expression, type SqlBool } from "kysely";
import { asUser, type Tx } from "@/lib/db";

export const TZ = "Europe/Prague";

export type Filters = {
  /** YYYY-MM-DD, včetně */
  from: string;
  /** YYYY-MM-DD, včetně */
  to: string;
  machineId: string | null;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function pragueDate(date: Date): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(date);
}

type Params = Record<string, string | string[] | undefined>;

/** Filtry z adresy stránky. Výchozí období: posledních 6 kalendářních měsíců. */
export function parseFilters(params: Params): Filters {
  const one = (key: string) => {
    const v = params[key];
    return Array.isArray(v) ? v[0] : v;
  };
  const today = pragueDate(new Date());
  const [y, m] = today.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1 - 5, 1));
  const defaultFrom = start.toISOString().slice(0, 10);

  const from = one("od");
  const to = one("do");
  const machine = one("stroj");
  return {
    from: from && DATE.test(from) ? from : defaultFrom,
    to: to && DATE.test(to) ? to : today,
    machineId: machine && UUID.test(machine) ? machine : null,
  };
}

export function filtersToQuery(filters: Filters): string {
  const q = new URLSearchParams({ od: filters.from, do: filters.to });
  if (filters.machineId) q.set("stroj", filters.machineId);
  return q.toString();
}

/** Podmínka na období (v pražském čase) a stroj nad pohledem movement_report. */
function periodWhere(filters: Filters, column = "server_time"): Expression<SqlBool> {
  const col = sql.ref(column);
  const machine = filters.machineId ? sql`and machine_id = ${filters.machineId}` : sql``;
  return sql<SqlBool>`(${col} >= (${filters.from}::date)::timestamp at time zone ${TZ}
    and ${col} < ((${filters.to}::date + 1)::timestamp at time zone ${TZ}) ${machine})`;
}

export type Dashboard = {
  totals: { cost: number; issues: number; parts: number; openAlerts: number };
  monthly: { month: string; cost: number; issues: number }[];
  byMachine: { machineId: string | null; code: string | null; name: string | null; cost: number; issues: number }[];
  topParts: { partId: string; code: string; name: string; unit: string; qty: number; cost: number; issues: number }[];
};

async function dashboardQuery(tx: Tx, filters: Filters): Promise<Dashboard> {
  const base = () =>
    tx.selectFrom("movement_report").where("is_consumption", "=", true).where(periodWhere(filters));

  const [totals, monthly, byMachine, topParts, alerts] = await Promise.all([
    base()
      .select([
        sql<number>`coalesce(sum(cost), 0)`.as("cost"),
        sql<number>`count(*) filter (where type = 'vydej') - count(*) filter (where type = 'storno')`.as("issues"),
        sql<number>`count(distinct part_id)`.as("parts"),
      ])
      .executeTakeFirstOrThrow(),
    base()
      .select([
        sql<string>`to_char(date_trunc('month', server_time at time zone ${TZ}), 'YYYY-MM')`.as("month"),
        sql<number>`coalesce(sum(cost), 0)`.as("cost"),
        sql<number>`count(*) filter (where type = 'vydej') - count(*) filter (where type = 'storno')`.as("issues"),
      ])
      .groupBy(sql`1`)
      .orderBy(sql`1`)
      .execute(),
    base()
      .select([
        "machine_id as machineId",
        "machine_code as code",
        "machine_name as name",
        sql<number>`coalesce(sum(cost), 0)`.as("cost"),
        sql<number>`count(*) filter (where type = 'vydej') - count(*) filter (where type = 'storno')`.as("issues"),
      ])
      .groupBy(["machine_id", "machine_code", "machine_name"])
      .orderBy("cost", "desc")
      .execute(),
    base()
      .select([
        sql<string>`part_id`.as("partId"),
        sql<string>`part_code`.as("code"),
        sql<string>`part_name`.as("name"),
        sql<string>`unit`.as("unit"),
        sql<number>`-sum(qty_change)`.as("qty"),
        sql<number>`coalesce(sum(cost), 0)`.as("cost"),
        sql<number>`count(*) filter (where type = 'vydej') - count(*) filter (where type = 'storno')`.as("issues"),
      ])
      .groupBy(["part_id", "part_code", "part_name", "unit"])
      .orderBy("issues", "desc")
      .orderBy("cost", "desc")
      .limit(10)
      .execute(),
    tx
      .selectFrom("alerts")
      .select(sql<number>`count(*)`.as("n"))
      .where("resolved_at", "is", null)
      .executeTakeFirstOrThrow(),
  ]);

  return {
    totals: { ...totals, openAlerts: alerts.n },
    monthly: fillMonths(filters, monthly),
    byMachine,
    topParts: topParts.filter((p) => p.issues > 0),
  };
}

/** Doplní měsíce bez spotřeby nulou, aby graf neměl mezery. */
function fillMonths(filters: Filters, rows: { month: string; cost: number; issues: number }[]) {
  const result: { month: string; cost: number; issues: number }[] = [];
  let [y, m] = filters.from.split("-").map(Number);
  const [ty, tm] = filters.to.split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    result.push(rows.find((r) => r.month === key) ?? { month: key, cost: 0, issues: 0 });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (result.length > 60) break;
  }
  return result;
}

export function getDashboard(userId: string, filters: Filters): Promise<Dashboard> {
  return asUser(userId, (tx) => dashboardQuery(tx, filters));
}

export type MovementRow = {
  id: string;
  type: string;
  serverTime: Date;
  partCode: string;
  partName: string;
  unit: string;
  locationCode: string;
  machineCode: string | null;
  machineName: string | null;
  userName: string | null;
  qtyChange: number;
  unitPrice: number | null;
  cost: number | null;
  reversesId: string | null;
  isReversed: boolean;
  note: string | null;
};

export function getMovements(
  userId: string,
  filters: Filters,
  options: { type?: string | null; limit?: number } = {},
): Promise<MovementRow[]> {
  return asUser(userId, async (tx) => {
    let query = tx
      .selectFrom("movement_report")
      .select([
        "id",
        "type",
        "server_time",
        "part_code",
        "part_name",
        "unit",
        "location_code",
        "machine_code",
        "machine_name",
        "user_name",
        "qty_change",
        "unit_price",
        "cost",
        "reverses_id",
        "is_reversed",
        "note",
      ])
      .where(periodWhere(filters))
      .orderBy("server_time", "desc");
    if (options.type === "vydej" || options.type === "prijem" || options.type === "storno" || options.type === "inventura") {
      query = query.where("type", "=", options.type);
    }
    if (options.limit) query = query.limit(options.limit);
    const rows = await query.execute();
    return rows.map((r) => ({
      id: r.id!,
      type: r.type!,
      serverTime: r.server_time!,
      partCode: r.part_code!,
      partName: r.part_name!,
      unit: r.unit!,
      locationCode: r.location_code!,
      machineCode: r.machine_code,
      machineName: r.machine_name,
      userName: r.user_name,
      qtyChange: r.qty_change!,
      unitPrice: r.unit_price,
      cost: r.type === "vydej" || r.type === "storno" ? r.cost : null,
      reversesId: r.reverses_id,
      isReversed: r.is_reversed ?? false,
      note: r.note,
    }));
  });
}

export type StockRow = {
  partId: string;
  code: string;
  name: string;
  unit: string;
  locationCode: string;
  locationName: string;
  qty: number;
  minQty: number;
  price: number | null;
  alertSince: Date | null;
};

export function getStock(userId: string, onlyBelowMin = false): Promise<StockRow[]> {
  return asUser(userId, async (tx) => {
    let query = tx
      .selectFrom("stock as s")
      .innerJoin("parts as p", "p.id", "s.part_id")
      .innerJoin("locations as l", "l.id", "s.location_id")
      .leftJoin("alerts as a", (join) =>
        join.onRef("a.part_id", "=", "s.part_id").onRef("a.location_id", "=", "s.location_id").on("a.resolved_at", "is", null),
      )
      .select([
        "p.id as partId",
        "p.code",
        "p.name",
        "p.unit",
        "l.code as locationCode",
        "l.name as locationName",
        "s.qty",
        "s.min_qty as minQty",
        "a.created_at as alertSince",
        sql<number | null>`sklad.current_price(p.id, l.branch_id)`.as("price"),
      ])
      .where("p.active", "=", true)
      .orderBy("p.code")
      .orderBy("l.code");
    if (onlyBelowMin) query = query.where("a.id", "is not", null);
    return query.execute();
  });
}

export async function listMachines(userId: string) {
  return asUser(userId, (tx) =>
    tx.selectFrom("machines").select(["id", "code", "name", "active"]).orderBy("code").execute(),
  );
}
