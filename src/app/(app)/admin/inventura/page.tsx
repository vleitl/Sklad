import { ActionForm } from "@/components/ActionForm";
import { requireUser } from "@/lib/auth";
import { qty } from "@/lib/format";
import { asUser } from "@/lib/db";
import { adjust } from "../actions";

export const metadata = { title: "Inventura – Sklad dílů" };

export default async function InventoryPage() {
  const session = await requireUser(["admin"]);
  const rows = await asUser(session.uid, (tx) =>
    tx
      .selectFrom("stock as s")
      .innerJoin("parts as p", "p.id", "s.part_id")
      .innerJoin("locations as l", "l.id", "s.location_id")
      .select(["s.part_id", "s.location_id", "s.qty", "p.code", "p.name", "p.unit", "l.code as location_code"])
      .where("p.active", "=", true)
      .orderBy("l.code")
      .orderBy("p.code")
      .execute(),
  );
  return (
    <main>
      <h1>Inventura</h1>
      <p className="muted">
        Zadejte skutečně spočítané množství. Rozdíl proti evidenci se zapíše jako pohyb „Inventura“.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Lokace</th>
              <th>Díl</th>
              <th className="num">Evidence</th>
              <th>Spočítáno</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.part_id}-${r.location_id}`}>
                <td>{r.location_code}</td>
                <td>
                  {r.name}
                  <div className="small muted">{r.code}</div>
                </td>
                <td className="num">{qty(r.qty, r.unit)}</td>
                <td>
                  <ActionForm action={adjust} submitLabel="Zapsat">
                    <input type="hidden" name="partId" value={r.part_id} />
                    <input type="hidden" name="locationId" value={r.location_id} />
                    <input
                      name="counted"
                      inputMode="decimal"
                      required
                      aria-label={`Spočítáno ${r.code} v ${r.location_code}`}
                      style={{ width: "7rem" }}
                    />
                  </ActionForm>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
