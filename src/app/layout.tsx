import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "T Transfert — L’argent, en mouvement",
  description: "Maquette interactive et centre de documentation T Transfert.",
  applicationName: "T Transfert",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "T Transfert",
  },
  icons: {
    icon: "/icon.svg?v=20261203",
  },
};

export const viewport: Viewport = {
  themeColor: "#141a25",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
