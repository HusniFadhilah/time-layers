import type { Metadata, Viewport } from "next";
import "@fontsource/playfair-display/600.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/jetbrains-mono/400.css";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";
import { Shell } from "@/components/ui";

export const metadata: Metadata = { title: "TIME LAYERS — Every Place Has a Thousand Stories.", description: "Explore the past, present and possible futures of places, with sources and evidence classes." };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0c111b" };

export default function Root({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body><Shell>{children}</Shell></body></html>);
}
