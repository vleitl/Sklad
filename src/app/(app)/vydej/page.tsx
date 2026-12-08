import { requireUser } from "@/lib/auth";
import { IssueApp } from "./IssueApp";

export const metadata = { title: "Výdej – Sklad dílů" };

export default async function IssuePage() {
  const session = await requireUser(["skladnik", "admin"]);
  return (
    <main className="narrow">
      <h1>Výdej dílu</h1>
      <IssueApp userId={session.uid} />
    </main>
  );
}
