import { requireUser } from "@/lib/auth";
import { dateTime, qty } from "@/lib/format";
import { suggestedOrder } from "@/lib/order";
import { getStock } from "@/lib/reports";

export const metadata = { title: "Upozornění – Sklad dílů" };

/** Díly pod minimem = podklad pro objednávku. Navržené množství doplní stav na dvojnásobek minima. */
export default async function AlertsPage() {
  const session = await requireUser(["admin", "nakup"]);
  const rows = await getStock(session.uid, true);

  return (
    <main>
      <h1>Upozornění: díly pod minimem</h1>
      {rows.length === 0 ? (
        <p className="msg ok">Všechny díly jsou nad minimálním stavem.</p>
      ) : (
        <>
          <p className="msg warn" data-testid="alert-count">
            Pod minimem: {rows.length} položek. Níže je podklad pro objednávku.
          </p>
          <p className="row no-print">
            <a className="button" href="/api/export?typ=objednavka">
              Stáhnout podklad pro objednávku (CSV)
            </a>
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Díl</th>
                  <th>Lokace</th>
                  <th className="num">Stav</th>
                  <th className="num">Minimum</th>
                  <th className="num">Navrženo objednat</th>
                  <th>Pod minimem od</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.partId}-${r.locationCode}`}>
                    <td>
                      {r.name}
                      <div className="small muted">{r.code}</div>
                    </td>
                    <td>{r.locationCode}</td>
                    <td className="num">{qty(r.qty, r.unit)}</td>
                    <td className="num">{qty(r.minQty, r.unit)}</td>
                    <td className="num">
                      <strong>{qty(suggestedOrder(r.qty, r.minQty), r.unit)}</strong>
                    </td>
                    <td className="small">{r.alertSince ? dateTime(r.alertSince) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}

