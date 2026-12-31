import type { Metadata, Viewport } from "next";
import "./world.css";
import App from "@/world/components/App";

export const metadata: Metadata = {
  title: "3D World Explorer — TIME LAYERS",
  description: "Explore real places in 3D, built from open geospatial data. Every object shows where its geometry comes from.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, viewportFit: "cover", themeColor: "#080c14" };

export default function World() {
  return (
    <div id="main" className="rw rw-app">
      <App />
    </div>
  );
}
