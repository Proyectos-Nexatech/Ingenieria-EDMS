import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { PwaProvider } from "@/components/pwa/PwaManager";
import { EdmsProvider } from "@/lib/data/store";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: "#1d4ed8",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  title: "SPI-Core EDMS | Gestión Documental e Ingeniería Data-Centric EPC",
  description:
    "Aplicativo web responsive PWA para gestión documental multi-disciplina por fases EPC e ingeniería de instrumentación basada en datos (ISA-5.1, ISA-20, ISA-5.4, IEC 61511).",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "SPI-Core EDMS",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body>
        <PwaProvider>
          <EdmsProvider>
            <AppShell>{children}</AppShell>
          </EdmsProvider>
        </PwaProvider>
      </body>
    </html>
  );
}
