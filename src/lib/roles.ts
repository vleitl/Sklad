import type { UserRole } from "@/db/types";

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Administrátor",
  skladnik: "Skladník",
  nakup: "Nákup",
  zakaznik: "Zákazník",
};

/** Úvodní stránka po přihlášení. */
export function homeFor(role: UserRole): string {
  switch (role) {
    case "skladnik":
      return "/vydej";
    case "nakup":
      return "/upozorneni";
    case "zakaznik":
      return "/prehled";
    case "admin":
      return "/prehled";
  }
}

/** Kdo smí na kterou část aplikace. Používá proxy i stránky. */
export const ACCESS: { prefix: string; roles: readonly UserRole[] }[] = [
  { prefix: "/vydej", roles: ["skladnik", "admin"] },
  { prefix: "/api/vydej", roles: ["skladnik", "admin"] },
  { prefix: "/api/katalog", roles: ["skladnik", "admin"] },
  { prefix: "/upozorneni", roles: ["admin", "nakup"] },
  { prefix: "/prehled", roles: ["admin", "nakup", "zakaznik"] },
  { prefix: "/pohyby", roles: ["admin", "nakup", "zakaznik"] },
  { prefix: "/api/export", roles: ["admin", "nakup", "zakaznik"] },
  { prefix: "/stav", roles: ["admin", "nakup", "zakaznik"] },
  { prefix: "/admin", roles: ["admin"] },
];

export function canAccess(role: UserRole, pathname: string): boolean {
  const rule = ACCESS.find((r) => pathname === r.prefix || pathname.startsWith(r.prefix + "/"));
  return rule ? rule.roles.includes(role) : true;
}

export const NAV: { href: string; label: string; roles: readonly UserRole[] }[] = [
  { href: "/vydej", label: "Výdej", roles: ["skladnik", "admin"] },
  { href: "/prehled", label: "Přehled", roles: ["admin", "nakup", "zakaznik"] },
  { href: "/stav", label: "Stav skladu", roles: ["admin", "nakup", "zakaznik"] },
  { href: "/pohyby", label: "Pohyby", roles: ["admin", "nakup", "zakaznik"] },
  { href: "/upozorneni", label: "Upozornění", roles: ["admin", "nakup"] },
  { href: "/admin", label: "Správa", roles: ["admin"] },
];
