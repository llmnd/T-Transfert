import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "T Transfert",
    short_name: "T Transfert",
    description: "L’argent, en mouvement.",
    start_url: "/fr",
    display: "standalone",
    background_color: "#f3f5fa",
    theme_color: "#242d61",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
