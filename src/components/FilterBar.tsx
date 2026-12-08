import type { Filters } from "@/lib/reports";

type Props = {
  action: string;
  filters: Filters;
  machines: { id: string; code: string; name: string }[];
  extra?: React.ReactNode;
};

/** Filtry nad přehledy v jednom řádku (odesílají se v adrese, takže jdou sdílet odkazem). */
export function FilterBar({ action, filters, machines, extra }: Props) {
  return (
    <form action={action} method="get" className="card row no-print" aria-label="Filtry">
      <div className="field">
        <label htmlFor="od">Od</label>
        <input id="od" name="od" type="date" defaultValue={filters.from} />
      </div>
      <div className="field">
        <label htmlFor="do">Do</label>
        <input id="do" name="do" type="date" defaultValue={filters.to} />
      </div>
      <div className="field">
        <label htmlFor="stroj">Stroj</label>
        <select id="stroj" name="stroj" defaultValue={filters.machineId ?? ""}>
          <option value="">Všechny stroje</option>
          {machines.map((m) => (
            <option key={m.id} value={m.id}>
              {m.code} – {m.name}
            </option>
          ))}
        </select>
      </div>
      {extra}
      <button type="submit" className="primary">
        Použít
      </button>
    </form>
  );
}
