import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lote Suchen · Antioquia",
  description: "Encuentra terrenos en Antioquia, revisa restricciones ambientales y proyecta la obra en 3D.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
