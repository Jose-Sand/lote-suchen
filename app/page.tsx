"use client";
import dynamic from "next/dynamic";

const MapaLotes = dynamic(() => import("@/components/MapaLotes"), { ssr: false });

export default function Inicio() {
  return <MapaLotes />;
}
