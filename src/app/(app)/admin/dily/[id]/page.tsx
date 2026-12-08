import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { getLocations } from "@/lib/admin-data";
import { requireUser } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { czkPrecise, dateTime, qty } from "@/lib/format";
import { addBarcode, removeBarcode, setMinimum, setPrice, updatePart } from "../../actions";

export const metadata = { title: "Úprava dílu – Sklad dílů" };

export default async function PartDetailPage({ params }: PageProps<"/admin/dily/[id]">) {
  const session = await requireUser(["admin"]);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const data = await asUser(session.uid, async (tx) => {
    const part = await tx.selectFrom("parts").selectAll().where("id", "=", id).executeTakeFirst();
    if (!part) return null;
    const [barcodes, prices, stock] = await Promise.all([
      tx.selectFrom("part_barcodes").select("barcode").where("part_id", "=", id).orderBy("barcode").execute(),
      tx.selectFrom("part_prices").select(["price", "valid_from"]).where("part_id", "=", id).orderBy("valid_from", "desc").execute(),
      tx
        .selectFrom("stock as s")
        .innerJoin("locations as l", "l.id", "s.location_id")
        .select(["s.location_id", "s.qty", "s.min_qty", "l.code", "l.name"])
        .where("s.part_id", "=", id)
        .orderBy("l.code")
        .execute(),
    ]);
    return { part, barcodes, prices, stock };
  });
  if (!data) notFound();
  const locations = await getLocations(session.uid);
  const { part } = data;

  return (
    <main>
      <h1>
        {part.code} – {part.name}
      </h1>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Základní údaje</h2>
        <ActionForm action={updatePart} submitLabel="Uložit">
          <input type="hidden" name="id" value={part.id} />
          <div className="field" style={{ flexGrow: 3 }}>
            <label htmlFor="name">Název</label>
            <input id="name" name="name" defaultValue={part.name} required />
          </div>
          <div className="field">
            <label htmlFor="unit">Jednotka</label>
            <select id="unit" name="unit" defaultValue={part.unit}>
              {["ks", "l", "m", "kg", "bal"].map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <label className="row" style={{ alignItems: "center" }}>
            <input type="checkbox" name="active" defaultChecked={part.active} /> Aktivní
          </label>
        </ActionForm>
      </section>

      <div className="grid">
        <section className="card">
          <h2 style={{ marginTop: 0 }}>Cena</h2>
          <ActionForm action={setPrice} submitLabel="Nastavit novou cenu" resetOnSuccess>
            <input type="hidden" name="partId" value={part.id} />
            <div className="field">
              <label htmlFor="price">Nová cena (Kč)</label>
              <input id="price" name="price" inputMode="decimal" required />
            </div>
          </ActionForm>
          <table className="small">
            <tbody>
              {data.prices.map((p) => (
                <tr key={p.valid_from.toISOString()}>
                  <td>od {dateTime(p.valid_from)}</td>
                  <td className="num">{czkPrecise(p.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="card">
          <h2 style={{ marginTop: 0 }}>Další čárové kódy</h2>
          <ActionForm action={addBarcode} submitLabel="Přidat kód" resetOnSuccess>
            <input type="hidden" name="partId" value={part.id} />
            <div className="field">
              <label htmlFor="barcode">Kód (např. EAN dodavatele)</label>
              <input id="barcode" name="barcode" required maxLength={40} />
            </div>
          </ActionForm>
          {data.barcodes.map((b) => (
            <ActionForm key={b.barcode} action={removeBarcode} submitLabel="Odebrat" danger>
              <input type="hidden" name="barcode" value={b.barcode} />
              <span style={{ alignSelf: "center" }}>{b.barcode}</span>
            </ActionForm>
          ))}
        </section>
      </div>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Lokace a minimální stav</h2>
        <table>
          <thead>
            <tr>
              <th>Lokace</th>
              <th className="num">Stav</th>
              <th>Minimum</th>
            </tr>
          </thead>
          <tbody>
            {data.stock.map((s) => (
              <tr key={s.location_id}>
                <td>
                  {s.code} – {s.name}
                </td>
                <td className="num">{qty(s.qty, part.unit)}</td>
                <td>
                  <ActionForm action={setMinimum} submitLabel="Uložit">
                    <input type="hidden" name="partId" value={part.id} />
                    <input type="hidden" name="locationId" value={s.location_id} />
                    <input
                      name="minQty"
                      defaultValue={s.min_qty}
                      inputMode="decimal"
                      aria-label={`Minimum v ${s.code}`}
                      style={{ width: "7rem" }}
                    />
                  </ActionForm>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3 className="small">Přidat díl do další lokace</h3>
        <ActionForm action={setMinimum} submitLabel="Přidat" resetOnSuccess>
          <input type="hidden" name="partId" value={part.id} />
          <div className="field">
            <label htmlFor="newLocation">Lokace</label>
            <select id="newLocation" name="locationId">
              {locations
                .filter((l) => l.active && !data.stock.some((s) => s.location_id === l.id))
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.code} – {l.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="newMin">Minimum</label>
            <input id="newMin" name="minQty" defaultValue="0" inputMode="decimal" />
          </div>
        </ActionForm>
      </section>
    </main>
  );
}
