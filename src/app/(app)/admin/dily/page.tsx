import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { getLocations } from "@/lib/admin-data";
import { requireUser } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { czk, qty } from "@/lib/format";
import { sql } from "kysely";
import { createPart } from "../actions";

export const metadata = { title: "Díly – Sklad dílů" };

export default async function PartsPage() {
  const session = await requireUser(["admin"]);
  const [parts, locations] = await Promise.all([
    asUser(session.uid, (tx) =>
      tx
        .selectFrom("parts as p")
        .select([
          "p.id",
          "p.code",
          "p.name",
          "p.unit",
          "p.active",
          sql<number>`(select coalesce(sum(qty), 0) from sklad.stock s where s.part_id = p.id)`.as("total"),
          sql<number | null>`sklad.current_price(p.id, (select id from sklad.branches order by created_at limit 1))`.as("price"),
        ])
        .orderBy("p.code")
        .execute(),
    ),
    getLocations(session.uid),
  ]);

  return (
    <main>
      <h1>Díly</h1>
      <section className="card">
        <h2 style={{ marginTop: 0 }}>Nový díl</h2>
        <ActionForm action={createPart} submitLabel="Založit díl" resetOnSuccess>
          <div className="field">
            <label htmlFor="code">Kód (nebo EAN)</label>
            <input id="code" name="code" required maxLength={40} />
          </div>
          <div className="field" style={{ flexGrow: 3 }}>
            <label htmlFor="name">Název</label>
            <input id="name" name="name" required />
          </div>
          <div className="field">
            <label htmlFor="unit">Jednotka</label>
            <select id="unit" name="unit" defaultValue="ks">
              <option value="ks">ks</option>
              <option value="l">l</option>
              <option value="m">m</option>
              <option value="kg">kg</option>
              <option value="bal">bal</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="price">Cena za jednotku (Kč)</label>
            <input id="price" name="price" inputMode="decimal" required />
          </div>
          <div className="field">
            <label htmlFor="locationId">Lokace</label>
            <select id="locationId" name="locationId">
              {locations
                .filter((l) => l.active)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.code} – {l.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="minQty">Minimální stav</label>
            <input id="minQty" name="minQty" inputMode="decimal" defaultValue="0" required />
          </div>
        </ActionForm>
      </section>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Kód</th>
              <th>Název</th>
              <th className="num">Stav celkem</th>
              <th className="num">Cena/j.</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {parts.map((p) => (
              <tr key={p.id}>
                <td>{p.code}</td>
                <td>
                  {p.name} {!p.active && <span className="badge">vyřazen</span>}
                </td>
                <td className="num">{qty(p.total, p.unit)}</td>
                <td className="num">{czk(p.price)}</td>
                <td>
                  <Link href={`/admin/dily/${p.id}`}>Upravit</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
