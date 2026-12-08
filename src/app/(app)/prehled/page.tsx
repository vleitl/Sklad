import Link from "next/link";
import { FilterBar } from "@/components/FilterBar";
import { MonthlyChart } from "@/components/MonthlyChart";
import { requireUser } from "@/lib/auth";
import { czk, monthShort, num, qty } from "@/lib/format";
import { filtersToQuery, getDashboard, listMachines, parseFilters } from "@/lib/reports";

export const metadata = { title: "Přehled spotřeby – Sklad dílů" };

export default async function DashboardPage({ searchParams }: PageProps<"/prehled">) {
  const session = await requireUser(["admin", "nakup", "zakaznik"]);
  const filters = parseFilters(await searchParams);
  const [data, machines] = await Promise.all([getDashboard(session.uid, filters), listMachines(session.uid)]);
  const maxMachine = Math.max(...data.byMachine.map((m) => m.cost), 1);
  const query = filtersToQuery(filters);

  return (
    <main>
      <h1>Přehled spotřeby</h1>
      <FilterBar action="/prehled" filters={filters} machines={machines} />

      <div className="grid" style={{ marginBottom: "1rem" }}>
        <div className="card kpi">
          <div className="value" data-testid="kpi-cost">{czk(data.totals.cost)}</div>
          <div className="label">Náklady na spotřebu</div>
        </div>
        <div className="card kpi">
          <div className="value">{num(data.totals.issues)}</div>
          <div className="label">Počet výdejů</div>
        </div>
        <div className="card kpi">
          <div className="value">{num(data.totals.parts)}</div>
          <div className="label">Různých dílů</div>
        </div>
        <div className="card kpi">
          <div className="value">{num(data.totals.openAlerts)}</div>
          <div className="label">Položek pod minimem (aktuálně)</div>
        </div>
      </div>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Náklady po měsících</h2>
        <MonthlyChart data={data.monthly} />
        <details>
          <summary className="small">Zobrazit jako tabulku</summary>
          <table>
            <thead>
              <tr>
                <th>Měsíc</th>
                <th className="num">Výdejů</th>
                <th className="num">Náklady</th>
              </tr>
            </thead>
            <tbody>
              {data.monthly.map((m) => (
                <tr key={m.month}>
                  <td>{monthShort(m.month)}</td>
                  <td className="num">{num(m.issues)}</td>
                  <td className="num">{czk(m.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>

      <section>
        <h2>Náklady po strojích</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Stroj</th>
                <th className="num">Výdejů</th>
                <th className="num">Náklady</th>
                <th style={{ width: "30%" }}>
                  <span className="sr-only">Podíl</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.byMachine.map((m) => (
                <tr key={m.machineId ?? "bez"}>
                  <td>{m.code ? `${m.code} – ${m.name}` : <span className="muted">Bez stroje</span>}</td>
                  <td className="num">{num(m.issues)}</td>
                  <td className="num">{czk(m.cost)}</td>
                  <td>
                    <div className="bar" style={{ width: `${(Math.max(m.cost, 0) / maxMachine) * 100}%` }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>Nejčastěji měněné díly</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Díl</th>
                <th className="num">Výdejů</th>
                <th className="num">Množství</th>
                <th className="num">Náklady</th>
              </tr>
            </thead>
            <tbody>
              {data.topParts.map((p) => (
                <tr key={p.partId}>
                  <td>
                    {p.name}
                    <div className="small muted">{p.code}</div>
                  </td>
                  <td className="num">{num(p.issues)}</td>
                  <td className="num">{qty(p.qty, p.unit)}</td>
                  <td className="num">{czk(p.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="no-print">
        <a className="button" href={`/api/export?typ=spotreba&${query}`}>
          Stáhnout spotřebu (CSV pro Excel)
        </a>{" "}
        <Link className="button" href={`/pohyby?${query}`}>
          Zobrazit jednotlivé pohyby
        </Link>
      </p>
    </main>
  );
}
