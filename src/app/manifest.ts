import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Sklad dílů",
    short_name: "Sklad",
    description: "Výdej a evidence dílů konsignačního skladu",
    start_url: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f4f5f7",
    theme_color: "#17324d",
    lang: "cs",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
