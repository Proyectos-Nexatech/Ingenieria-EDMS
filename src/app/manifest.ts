import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SPI-Core EDMS — Gestión Documental e Ingeniería EPC",
    short_name: "SPI-Core EDMS",
    description:
      "Plataforma Data-Centric EPC para MDR multi-disciplina, Instrument Index ISA-5.1, Datasheets ISA-20, Lazos ISA-5.4, Matriz C&E y Loop Check offline en campo.",
    start_url: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#0f172a",
    theme_color: "#1d4ed8",
    lang: "es",
    categories: ["productivity", "business", "utilities"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
