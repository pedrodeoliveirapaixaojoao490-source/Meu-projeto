import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { BRAND } from "@/game/brand";
import "./globals.css";

const londrina = localFont({
  src: [
    { path: "./fonts/londrina-solid-latin-400-normal.woff2", weight: "400" },
    { path: "./fonts/londrina-solid-latin-900-normal.woff2", weight: "900" },
  ],
  variable: "--font-londrina",
});
const archivo = localFont({ src: "./fonts/archivo.woff2", weight: "100 900", variable: "--font-archivo", declarations: [{ prop: "font-stretch", value: "62% 125%" }] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: `${BRAND.name}: ${BRAND.tagline}`,
  description: BRAND.description,
  applicationName: BRAND.name,
  appleWebApp: { capable: true, title: BRAND.name, statusBarStyle: "black-translucent" },
  openGraph: { title: `${BRAND.name}: ${BRAND.tagline}`, description: BRAND.description, images: ["/images/capa.jpg"], locale: "pt_BR", type: "website" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#1c1511",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className={`${londrina.variable} ${archivo.variable}`}>
      <body>{children}</body>
    </html>
  );
}
