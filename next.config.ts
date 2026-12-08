import type { NextConfig } from "next";

// Cache Components jsou vypnuté záměrně: aplikace je celá dynamická (každá stránka
// závisí na přihlášeném uživateli), takže by jen přidávaly složitost.
const nextConfig: NextConfig = {
  poweredByHeader: false,
};

export default nextConfig;
