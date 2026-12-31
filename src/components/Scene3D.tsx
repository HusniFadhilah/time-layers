"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type * as THREE_NS from "three";
import type { CityId, HistoricFeature } from "@/lib/types";
import { CITIES, cityFeatures } from "@/lib/data";
import { centroid } from "@/lib/geo";
import { presenceAt, isShown, nameAt } from "@/lib/temporal";
import { loadGrid, loadJson, lonLatToCell, decodeBase64, type GridFile } from "@/lib/landcover";
import { useTr } from "./ui";

export type Class3D = "documented" | "reconstruction" | "procedural";
export function class3D(f: HistoricFeature): Class3D {
  if (f.reconstruction?.heightM) return "reconstruction";
  if (f.geometry.type !== "Point") return "documented";
  return "procedural";
}
export const CLASS3D = {
  documented: { color: 0x38bdf8, hex: "#38bdf8", en: "Documented footprint, assumed height", id: "Tapak terdokumentasi, tinggi asumsi" },
  reconstruction: { color: 0xc9a66b, hex: "#c9a66b", en: "Evidence-based reconstruction", id: "Rekonstruksi berbasis bukti" },
  procedural: { color: 0xe59f5a, hex: "#e59f5a", en: "Approximate procedural volume", id: "Volume prosedural perkiraan" },
};
const DEFAULT_H: Record<string, number> = { monument: 15, station: 10, fort: 8, gate: 9, square: 0.6, worship: 14, palace: 9, district: 0.8, building: 12 };
const SIZE: Record<string, number> = { monument: 5, station: 45, fort: 70, gate: 10, square: 80, worship: 14, palace: 60, building: 25, district: 100 };

export default function Scene3D({ city, year, selectedId, onSelect, ghostOpacity = 0.45, showModern = true, lostOnly = false }: {
  city: CityId; year: number; selectedId: string | null; onSelect: (id: string) => void; ghostOpacity?: number; showModern?: boolean; lostOnly?: boolean;
}) {
  const { tr } = useTr();
  const el = useRef<HTMLDivElement>(null);
  const live = useRef({ year, selectedId, ghostOpacity, showModern, lostOnly, onSelect });
  live.current = { year, selectedId, ghostOpacity, showModern, lostOnly, onSelect };
  const [mode, setMode] = useState<"3d" | "2d">("3d");
  const [state, setState] = useState<"loading" | "ready" | "nowebgl">("loading");
  const [exag, setExag] = useState(3);
  const features = useMemo(() => cityFeatures(city), [city]);

  useEffect(() => {
    if (mode !== "3d") return;
    let dead = false, raf = 0, cleanup = () => {};
    setState("loading");
    (async () => {
      const THREE = await import("three");
      const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
      const { mergeGeometries } = await import("three/examples/jsm/utils/BufferGeometryUtils.js");
      const [grid, modern] = await Promise.all([
        loadGrid(city).catch(() => null),
        loadJson<GeoJSON.FeatureCollection>(`/data/${city}/modern.geojson`).catch(() => null),
      ]);
      if (dead || !el.current) return;
      let renderer: THREE_NS.WebGLRenderer;
      try { renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); }
      catch { setState("nowebgl"); setMode("2d"); return; }

      const [w, s, e, n] = CITIES[city].core;
      const pts = features.filter((f) => f.type !== "district").map((f) => centroid(f.geometry));
      const lons = [w, e, ...pts.map((p) => p[0])], lats = [s, n, ...pts.map((p) => p[1])];
      const box = [Math.min(...lons) - 0.002, Math.min(...lats) - 0.002, Math.max(...lons) + 0.002, Math.max(...lats) + 0.002];
      const lon0 = (w + e) / 2, lat0 = (s + n) / 2, kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110574;
      const xz = (lon: number, lat: number): [number, number] => [(lon - lon0) * kx, -(lat - lat0) * ky];
      const elev = (g: GridFile | null) => {
        if (!g?.elevation) return () => 0;
        const a = new Int16Array(decodeBase64(g.elevation).buffer);
        const at = (cx: number, cy: number) => a[Math.min(g.height - 1, Math.max(0, cy)) * g.width + Math.min(g.width - 1, Math.max(0, cx))] / 10;
        const smooth = (lon: number, lat: number) => {
          const [cx, cy] = lonLatToCell(g, lon, lat).map(Math.floor);
          let t = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) t += Math.max(-2, at(cx + dx, cy + dy));
          return t / 9;
        };
        const base = smooth(lon0, lat0);
        return (lon: number, lat: number) => (smooth(lon, lat) - base) * exag;
      };
      const h = elev(grid);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x0c111b);
      const camera = new THREE.PerspectiveCamera(45, 1, 5, 40000);
      camera.position.set(500, 750, 1100);
      scene.add(new THREE.HemisphereLight(0xfff4dd, 0x223044, 2.2));
      const sun = new THREE.DirectionalLight(0xffffff, 1.2); sun.position.set(600, 900, 300); scene.add(sun);

      // terrain
      const [x0, z0] = xz(box[0], box[3]), [x1, z1] = xz(box[2], box[1]);
      const terrain = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 120, 120);
      terrain.rotateX(-Math.PI / 2); terrain.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
      const pos = terrain.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setY(i, h(lon0 + pos.getX(i) / kx, lat0 - pos.getZ(i) / ky) - 1);
      terrain.computeVertexNormals();
      scene.add(new THREE.Mesh(terrain, new THREE.MeshLambertMaterial({ color: 0x1b2433 })));
      const gridHelper = new THREE.GridHelper(Math.max(x1 - x0, z1 - z0), 20, 0x33415c, 0x222c3f); gridHelper.position.set((x0 + x1) / 2, -30, (z0 + z1) / 2); scene.add(gridHelper);

      const extrude = (ring: number[][], height: number) => {
        const shape = new THREE.Shape(ring.map(([lon, lat]) => { const [x, z] = xz(lon, lat); return new THREE.Vector2(x, -z); }));
        const g = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
        g.rotateX(-Math.PI / 2); return g;
      };
      // present-day context buildings (OpenStreetMap footprints)
      const modernGroup = new THREE.Group(); scene.add(modernGroup);
      if (modern) {
        const geos: THREE_NS.BufferGeometry[] = [];
        for (const f of modern.features) {
          if (f.properties?.kind !== "building") continue;
          const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [];
          for (const rings of polys) {
            if (rings[0].length < 4) continue;
            const g = extrude(rings[0], Number(f.properties.h) || 5);
            g.translate(0, h(rings[0][0][0], rings[0][0][1]), 0); geos.push(g);
          }
        }
        if (geos.length) modernGroup.add(new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ color: 0x56627a, transparent: true, opacity: 0.55 })));
        geos.forEach((g) => g.dispose());
      }

      const items: { f: HistoricFeature; mat: THREE_NS.MeshLambertMaterial; edge: THREE_NS.LineBasicMaterial; group: THREE_NS.Group; label: THREE_NS.Sprite }[] = [];
      for (const f of features) {
        if (f.type === "district") continue;
        const [lon, lat] = centroid(f.geometry), [cx, cz] = xz(lon, lat), ground = h(lon, lat);
        const height = f.reconstruction?.heightM ?? DEFAULT_H[f.type] ?? 10, size = SIZE[f.type] ?? 25, c = CLASS3D[class3D(f)].color;
        const mat = new THREE.MeshLambertMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false });
        const edge = new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0 });
        const group = new THREE.Group(); group.userData.id = f.id;
        const add = (g: THREE_NS.BufferGeometry) => { const m = new THREE.Mesh(g, mat); m.userData.id = f.id; group.add(m, new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), edge)); };
        if (f.geometry.type === "Polygon") { const g = extrude(f.geometry.coordinates[0] as number[][], height); g.translate(0, ground, 0); add(g); }
        else if (f.id === "yk-tugu-golong-gilig") {
          const col = new THREE.CylinderGeometry(1.8, 2.2, height - 4, 20); col.translate(cx, ground + (height - 4) / 2, cz); add(col);
          const ball = new THREE.SphereGeometry(2.4, 18, 12); ball.translate(cx, ground + height - 2, cz); add(ball);
        } else if (f.type === "monument") { const g = new THREE.CylinderGeometry(1.5, 3.5, height, 4); g.translate(cx, ground + height / 2, cz); add(g); }
        else if (f.id === "sem-vijfhoek") { const g = new THREE.CylinderGeometry(size / 2, size / 2, height, 5); g.translate(cx, ground + height / 2, cz); add(g); }
        else { const g = new THREE.BoxGeometry(size, height, size * 0.5); g.translate(cx, ground + height / 2, cz); add(g); }
        const cv = document.createElement("canvas"); cv.width = 512; cv.height = 64;
        const x = cv.getContext("2d")!; x.font = "26px Inter, sans-serif"; x.textAlign = "center"; x.lineWidth = 5; x.strokeStyle = "#0c111b"; x.fillStyle = "#f3ebd9";
        x.strokeText(f.name, 256, 40); x.fillText(f.name, 256, 40);
        const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthTest: false, sizeAttenuation: false }));
        label.scale.set(0.46, 0.0575, 1); label.position.set(cx, ground + height + 75, cz); group.add(label);
        // a leader line makes small or distant volumes findable without exaggerating their size
        group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(cx, ground + height, cz), new THREE.Vector3(cx, ground + height + 62, cz)]), edge));
        scene.add(group); items.push({ f, mat, edge, group, label });
      }

      const controls = new OrbitControls(camera, renderer.domElement);
      // open on the lost structures near the centre, close enough to see them
      const near = items.filter((i) => i.f.status.includes("demolished")).map((i) => xz(...centroid(i.f.geometry))).filter(([x, z]) => Math.hypot(x, z) < 1500);
      if (near.length) {
        const tx = near.reduce((a, p) => a + p[0], 0) / near.length, tz = near.reduce((a, p) => a + p[1], 0) / near.length;
        controls.target.set(tx, 0, tz); camera.position.set(tx + 320, 480, tz + 680);
      }
      controls.maxPolarAngle = Math.PI / 2.1; controls.maxDistance = 9000; controls.listenToKeyEvents(renderer.domElement);
      renderer.domElement.tabIndex = 0;
      renderer.domElement.setAttribute("aria-label", "3D scene. Arrow keys pan; drag to rotate.");
      el.current.appendChild(renderer.domElement);
      const resize = () => { const W = el.current!.clientWidth, H = el.current!.clientHeight; renderer.setSize(W, H); renderer.setPixelRatio(Math.min(2, devicePixelRatio)); camera.aspect = W / H; camera.updateProjectionMatrix(); };
      const ro = new ResizeObserver(resize); ro.observe(el.current);
      const ray = new THREE.Raycaster(); let down = [0, 0];
      renderer.domElement.addEventListener("pointerdown", (ev) => (down = [ev.clientX, ev.clientY]));
      renderer.domElement.addEventListener("pointerup", (ev) => {
        if (Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 5) return;
        const r = renderer.domElement.getBoundingClientRect();
        ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
        const hit = ray.intersectObjects(items.filter((i) => i.group.visible).map((i) => i.group), true).find((x) => x.object.userData.id);
        if (hit) live.current.onSelect(hit.object.userData.id);
      });
      let focused: string | null = null;
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const frame = () => {
        const L = live.current;
        modernGroup.visible = L.showModern;
        for (const it of items) {
          const lost = it.f.status.includes("demolished");
          const shown = isShown(presenceAt(it.f, L.year)) && (!L.lostOnly || lost);
          const sel = it.f.id === L.selectedId;
          const target = shown ? (sel ? 0.95 : lost ? L.ghostOpacity : 0.85) : 0;
          it.mat.opacity += (target - it.mat.opacity) * (reduce ? 1 : 0.12);
          it.edge.opacity = it.mat.opacity > 0.02 ? Math.max(0.6, it.mat.opacity) : 0;
          it.group.visible = it.mat.opacity > 0.02;
          it.label.material.opacity = shown ? 1 : 0;
        }
        if (L.selectedId !== focused) {
          focused = L.selectedId;
          const it = items.find((i) => i.f.id === focused);
          if (it) { const [x, z] = xz(...centroid(it.f.geometry)); const off = camera.position.clone().sub(controls.target).setLength(450); controls.target.set(x, 0, z); camera.position.copy(controls.target).add(off); }
        }
        controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(frame);
      };
      resize(); frame(); setState("ready");
      cleanup = () => {
        cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
        scene.traverse((o) => { const m = o as THREE_NS.Mesh; m.geometry?.dispose(); (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []).forEach((mm) => mm.dispose()); });
        renderer.dispose(); renderer.domElement.remove();
      };
      if (dead) cleanup();
    })().catch((err) => { console.error(err); setState("nowebgl"); setMode("2d"); });
    return () => { dead = true; cleanup(); };
  }, [city, mode, exag, features]);

  const shown = features.filter((f) => f.type !== "district" && isShown(presenceAt(f, year)) && (!lostOnly || f.status.includes("demolished")));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn" aria-pressed={mode === "3d"} onClick={() => setMode("3d")}>3D</button>
        <button className="btn" aria-pressed={mode === "2d"} onClick={() => setMode("2d")}>{tr("2D plan", "Denah 2D")}</button>
        {mode === "3d" && <label className="note flex items-center gap-2">{tr("Terrain exaggeration", "Pembesaran relief")} ×{exag}<input className="!w-24" type="range" min={1} max={8} value={exag} onChange={(e) => setExag(+e.target.value)} /></label>}
      </div>
      {mode === "3d" ? (
        <div ref={el} className="relative h-[55vh] min-h-80 w-full overflow-hidden rounded-xl" data-testid="scene3d" data-state={state}>
          {state === "loading" && <p className="note absolute left-3 top-3" role="status">{tr("Building the 3D scene…", "Menyusun adegan 3D…")}</p>}
        </div>
      ) : <Plan city={city} items={shown} selectedId={selectedId} onSelect={onSelect} year={year} />}
      {state === "nowebgl" && <p className="note" role="alert">{tr("3D is unavailable on this device; showing the 2D plan.", "3D tidak tersedia di perangkat ini; menampilkan denah 2D.")}</p>}
      <p className="note">{(Object.keys(CLASS3D) as Class3D[]).map((k) => <span key={k} className="mr-3"><span style={{ color: CLASS3D[k].hex }}>■</span> {tr(CLASS3D[k].en, CLASS3D[k].id)}</span>)}<span>■ {tr("Grey: present-day OpenStreetMap footprints (approximate heights)", "Abu-abu: tapak OpenStreetMap masa kini (tinggi perkiraan)")}</span></p>
      <p className="note">{tr("No speculative 3D objects are drawn. Terrain comes from a c. 2000 surface model and is not the historical ground level.", "Tidak ada objek 3D spekulatif. Relief berasal dari model permukaan sekitar tahun 2000 dan bukan muka tanah historis.")}</p>
    </div>
  );
}

function Plan({ city, items, selectedId, onSelect, year }: { city: CityId; items: HistoricFeature[]; selectedId: string | null; onSelect: (id: string) => void; year: number }) {
  const all = cityFeatures(city).filter((f) => f.type !== "district").map((f) => centroid(f.geometry));
  const w = Math.min(...all.map((p) => p[0])), e = Math.max(...all.map((p) => p[0])), s = Math.min(...all.map((p) => p[1])), n = Math.max(...all.map((p) => p[1]));
  const k = 560 / Math.max(e - w, n - s);
  return (
    <svg viewBox={`-60 -30 ${(e - w) * k + 180} ${(n - s) * k + 60}`} className="max-h-[60vh] w-full rounded-xl bg-char" role="group" aria-label="2D plan">
      {items.map((f) => { const [lon, lat] = centroid(f.geometry); const x = (lon - w) * k, y = (n - lat) * k; return (
        <g key={f.id} tabIndex={0} role="button" className="cursor-pointer" onClick={() => onSelect(f.id)} onKeyDown={(ev) => ev.key === "Enter" && onSelect(f.id)}>
          <rect x={x - 6} y={y - 6} width={12} height={12} fill={f.status.includes("demolished") ? "none" : CLASS3D[class3D(f)].hex} stroke={f.id === selectedId ? "#fff" : CLASS3D[class3D(f)].hex} strokeWidth={2} />
          <text x={x + 9} y={y + 4} fontSize={11} fill="#f3ebd9">{nameAt(f, year)}</text>
        </g>); })}
    </svg>
  );
}
