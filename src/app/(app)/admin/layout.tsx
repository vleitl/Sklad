import Link from "next/link";
import { requireUser } from "@/lib/auth";

const SECTIONS = [
  { href: "/admin/prijem", label: "Příjem" },
  { href: "/admin/inventura", label: "Inventura" },
  { href: "/admin/dily", label: "Díly" },
  { href: "/admin/stroje", label: "Stroje" },
  { href: "/admin/lokace", label: "Lokace" },
  { href: "/admin/uzivatele", label: "Uživatelé" },
  { href: "/admin/stitky", label: "Štítky" },
];

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await requireUser(["admin"]);
  return (
    <>
      <nav className="row no-print" style={{ padding: "0.75rem 1rem 0", maxWidth: 1100, margin: "0 auto" }} aria-label="Správa">
        {SECTIONS.map((s) => (
          <Link key={s.href} href={s.href} className="button">
            {s.label}
          </Link>
        ))}
      </nav>
      {children}
    </>
  );
}
