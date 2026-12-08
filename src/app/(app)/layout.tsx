import { requireUser } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/roles";
import { Nav } from "@/components/Nav";

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await requireUser();
  return (
    <>
      <header className="topbar">
        <span className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element -- statické SVG logo, optimalizace obrázku není potřeba */}
          <img src="/brand/gerresheimer-logo-white.svg" alt="Gerresheimer" width={190} height={22} />
          <span>Sklad dílů</span>
        </span>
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
