"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { UserRole } from "@/db/types";
import { NAV } from "@/lib/roles";

export function Nav({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const items = NAV.filter((item) => item.roles.includes(role));
  if (items.length < 2) return null;
  return (
    <nav style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={pathname === item.href || pathname.startsWith(item.href + "/") ? "page" : undefined}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
