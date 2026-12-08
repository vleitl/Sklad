import { requireUser } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/roles";
import { Nav } from "@/components/Nav";

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await requireUser();
  return (
    <>
      <header className="topbar">
        <span className="brand">Sklad</span>
        <Nav role={session.role} />
        <span className="user">
          {session.name} · {ROLE_LABELS[session.role]}
        </span>
        <form action="/logout" method="post">
          <button type="submit">Odhlásit</button>
        </form>
      </header>
      {children}
    </>
  );
}
