import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { czk, qty } from "@/lib/format";
import { getStock } from "@/lib/reports";

export const metadata = { title: "Stav skladu – Sklad dílů" };

export default async function StockPage({ searchParams }: PageProps<"/stav">) {
  const session = await requireUser(["admin", "nakup", "zakaznik"]);
  const onlyBelow = (await searchParams).pod === "1";
  const rows = await getStock(session.uid, onlyBelow);
  const total = rows.reduce((sum, r) => sum + Math.max(r.qty, 0) * (r.price ?? 0), 0);

  return (
    <main>
      <h1>Stav skladu</h1>
      <p className="row no-print">
        <Link className="button" href="/stav" aria-current={!onlyBelow ? "page" : undefined}>
          Všechny položky
        </Link>
        <Link className="button" href="/stav?pod=1" aria-current={onlyBelow ? "page" : undefined}>
          Jen pod minimem
        </Link>
        <a className="button" href="/api/export?typ=stav">
          Stáhnout CSV
        </a>
      </p>
      <p>
        Hodnota zásob v aktuálních cenách: <strong>{czk(total)}</strong>
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Díl</th>
              <th>Lokace</th>
              <th className="num">Stav</th>
              <th className="num">Minimum</th>
              <th className="num">Cena/j.</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.partId}-${r.locationCode}`}>
                <td>
                  {r.name}
                  <div className="small muted">{r.code}</div>
                </td>
                <td>
                  {r.locationCode} <span className="small muted">{r.locationName}</span>
                </td>
                <td className="num">{qty(r.qty, r.unit)}</td>
                <td className="num">{qty(r.minQty, r.unit)}</td>
                <td className="num">{czk(r.price)}</td>
                <td>{r.alertSince && <span className="badge danger">Pod minimem</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
