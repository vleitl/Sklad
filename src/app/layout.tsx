import type { Metadata, Viewport } from "next";
import { ServiceWorkerRegistration } from "@/components/ServiceWorkerRegistration";
import "@fontsource-variable/lexend";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sklad dílů",
  description: "Evidence konsignačního skladu dílů",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Sklad", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#003e52",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="cs">
      <body>
        {children}
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
