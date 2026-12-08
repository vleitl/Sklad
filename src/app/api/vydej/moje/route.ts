import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { errorResponse, unauthorized } from "@/lib/api";
import type { RecentIssue } from "@/lib/issue-types";

const STORNO_MINUTES = 15;

/** Posledních 10 výdejů přihlášeného uživatele za 24 hodin. */
export async function GET() {
  const session = await apiUser(["skladnik", "admin"]);
  if (!session) return unauthorized();
  try {
    const rows = await asUser(session.uid, (tx) =>
      tx
        .selectFrom("movements as m")
        .innerJoin("parts as p", "p.id", "m.part_id")
        .innerJoin("locations as l", "l.id", "m.location_id")
        .leftJoin("machines as ma", "ma.id", "m.machine_id")
        .leftJoin("movements as r", "r.reverses_id", "m.id")
        .select([
          "m.id",
          "m.server_time",
          "m.qty_change",
          "p.code as part_code",
          "p.name as part_name",
          "p.unit",
          "l.code as location_code",
          "ma.code as machine_code",
          "r.id as reversal_id",
        ])
        .where("m.user_id", "=", session.uid)
        .where("m.type", "=", "vydej")
        .where("m.server_time", ">", new Date(Date.now() - 24 * 3600 * 1000))
        .orderBy("m.server_time", "desc")
        .limit(10)
        .execute(),
    );
    const now = Date.now();
    const result: RecentIssue[] = rows.map((r) => ({
      id: r.id,
      serverTime: r.server_time.toISOString(),
      partCode: r.part_code,
      partName: r.part_name,
      unit: r.unit,
      qty: -r.qty_change,
      machineCode: r.machine_code,
      locationCode: r.location_code,
      reversed: r.reversal_id !== null,
      reversible:
        r.reversal_id === null &&
        (session.role === "admin" || now - r.server_time.getTime() < STORNO_MINUTES * 60 * 1000),
    }));
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
