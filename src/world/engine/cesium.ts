import type * as CesiumNS from "cesium";
export type Cs = typeof CesiumNS;
declare global {
  interface Window {
    Cesium: Cs;
    CESIUM_BASE_URL: string;
  }
}
let p: Promise<Cs> | null = null;
/** Loads the prebuilt runtime once. */
export const loadCesium = () =>
  (p ??= new Promise<Cs>((ok, no) => {
    if (window.Cesium) return ok(window.Cesium);
    window.CESIUM_BASE_URL = "/cesium/";
    const s = document.createElement("script");
    s.src = "/cesium/Cesium.js";
    s.async = true;
    s.onload = () => ok(window.Cesium);
    s.onerror = () => {
      p = null;
      no(new Error("The 3D runtime could not be loaded"));
    };
    document.head.appendChild(s);
  }));
