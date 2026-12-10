import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { EdmsProvider } from "@/lib/data/store";
import "./globals.css";

export const metadata: Metadata = {
  title: "SPI-Core EDMS | Gestión Documental e Ingeniería Data-Centric EPC",
  description:
    "Aplicativo web responsive para gestión documental multi-disciplina por fases EPC e ingeniería de instrumentación basada en datos (ISA-5.1, ISA-20, ISA-5.4, IEC 61511).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body>
        <EdmsProvider>
          <AppShell>{children}</AppShell>
        </EdmsProvider>
      </body>
    </html>
  );
}
