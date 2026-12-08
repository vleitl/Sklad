import { ActionForm } from "@/components/ActionForm";
import { requireUser } from "@/lib/auth";
import { listMachines } from "@/lib/reports";
import { createMachine, updateMachine } from "../actions";

export const metadata = { title: "Stroje – Sklad dílů" };

export default async function MachinesPage() {
  const session = await requireUser(["admin"]);
  const machines = await listMachines(session.uid);
  return (
    <main>
      <h1>Stroje zákazníka</h1>
      <section className="card">
        <h2 style={{ marginTop: 0 }}>Nový stroj</h2>
        <ActionForm action={createMachine} submitLabel="Přidat stroj" resetOnSuccess>
          <div className="field">
            <label htmlFor="code">Označení</label>
            <input id="code" name="code" required maxLength={40} />
          </div>
          <div className="field" style={{ flexGrow: 3 }}>
            <label htmlFor="name">Název</label>
            <input id="name" name="name" required />
          </div>
        </ActionForm>
      </section>
      <p className="small muted">Vyřazený stroj zmizí z výběru při výdeji, jeho historie zůstává.</p>
      {machines.map((m) => (
        <ActionForm key={m.id} action={updateMachine} submitLabel="Uložit" className="card row">
          <input type="hidden" name="id" value={m.id} />
          <strong style={{ alignSelf: "center", minWidth: "5rem" }}>{m.code}</strong>
          <div className="field" style={{ flexGrow: 3 }}>
            <input name="name" defaultValue={m.name} required aria-label={`Název ${m.code}`} />
          </div>
          <label className="row" style={{ alignItems: "center" }}>
            <input type="checkbox" name="active" defaultChecked={m.active} /> Aktivní
          </label>
        </ActionForm>
      ))}
    </main>
  );
}
