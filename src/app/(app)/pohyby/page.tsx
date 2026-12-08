import { ActionForm } from "@/components/ActionForm";
import { FilterBar } from "@/components/FilterBar";
import { requireUser } from "@/lib/auth";
import { czk, dateTime, MOVEMENT_LABELS, qty } from "@/lib/format";
import { filtersToQuery, getMovements, listMachines, parseFilters } from "@/lib/reports";
import { reverseAsAdmin } from "../admin/actions";

export const metadata = { title: "Pohyby – Sklad dílů" };

const LIMIT = 500;

export default async function MovementsPage({ searchParams }: PageProps<"/pohyby">) {
  const session = await requireUser(["admin", "nakup", "zakaznik"]);
  const params = await searchParams;
  const filters = parseFilters(params);
  const type = typeof params.druh === "string" ? params.druh : null;
  const [rows, machines] = await Promise.all([
    getMovements(session.uid, filters, { type, limit: LIMIT }),
    listMachines(session.uid),
  ]);
  const isAdmin = session.role === "admin";
  const query = filtersToQuery(filters) + (type ? `&typ_pohybu=${type}` : "");

  return (
    <main>
      <h1>Pohyby (audit log)</h1>
      <FilterBar
        action="/pohyby"
        filters={filters}
        machines={machines}
        extra={
          <div className="field">
            <label htmlFor="druh">Typ</label>
            <select id="druh" name="druh" defaultValue={type ?? ""}>
              <option value="">Všechny</option>
              {Object.entries(MOVEMENT_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        }
      />
      <p className="row no-print">
        <a className="button" href={`/api/export?typ=pohyby&${query}`}>
          Stáhnout CSV pro Excel
        </a>
        {rows.length === LIMIT && <span className="small muted">Zobrazeno prvních {LIMIT} záznamů, kompletní data jsou v CSV.</span>}
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Čas</th>
              <th>Typ</th>
              <th>Díl</th>
              <th>Stroj</th>
              <th>Kdo</th>
              <th className="num">Změna</th>
              <th className="num">Náklad</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="small">{dateTime(r.serverTime)}</td>
                <td>
                  <span className={`badge ${r.type === "storno" ? "warn" : ""}`}>{MOVEMENT_LABELS[r.type] ?? r.type}</span>
                </td>
                <td>
                  {r.partName}
                  <div className="small muted">
                    {r.partCode} · {r.locationCode}
                    {r.note ? ` · ${r.note}` : ""}
                  </div>
                </td>
                <td>{r.machineCode ?? <span className="muted">–</span>}</td>
                <td className="small">{r.userName}</td>
                <td className="num">
                  {r.qtyChange > 0 ? "+" : ""}
                  {qty(r.qtyChange, r.unit)}
                </td>
                <td className="num">{r.cost == null ? "" : czk(r.cost)}</td>
                {isAdmin && (
                  <td>
                    {r.isReversed ? (
                      <span className="badge">stornováno</span>
                    ) : r.type !== "storno" ? (
                      <ActionForm
                        action={reverseAsAdmin}
                        submitLabel="Storno"
                        danger
                        confirm={`Stornovat pohyb ${r.partCode} (${qty(r.qtyChange, r.unit)})?`}
                      >
                        <input type="hidden" name="id" value={r.id} />
                      </ActionForm>
                    ) : null}
                  </td>
                )}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={isAdmin ? 8 : 7} className="muted">
                  Žádné pohyby za zvolené období.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
