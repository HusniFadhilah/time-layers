"use client";
import { useEffect, useRef, useState } from "react";
import type * as THREE_NS from "three";
import { visibility, pointInRing, buildingAt, CHURCH_ID, type PilotBuilding, type AssetNode } from "@/lib/reality";
import { useTr } from "./ui";

export type Shot = "aerial" | "landmark" | "street" | "top";
// Blender coordinates (x east, y north, z up); converted to glTF axes below. Same positions as the Cycles cameras.
const SHOTS: Record<Shot, [[number, number, number], [number, number, number]]> = {
  aerial: [[175, -235, 190], [-5, 5, 0]], landmark: [[47, -54, 25], [-1, -1, 9]], street: [[30, -29, 2], [-3, -1, 9]], top: [[0, -1, 330], [0, 0, 0]],
};

export default function RealityViewer({ year, ghost, hidden, lod, shot, buildings, onPick }: {
  year: number; ghost: boolean; hidden: ReadonlySet<string>; lod: 0 | 1; shot: { name: Shot; n: number }; buildings: PilotBuilding[];
  onPick: (b: PilotBuilding | null) => void;
}) {
  const { tr } = useTr();
  const el = useRef<HTMLDivElement>(null);
  const live = useRef({ year, ghost, hidden, shot, onPick, buildings });
  live.current = { year, ghost, hidden, shot, onPick, buildings };
  const [state, setState] = useState<"loading" | "ready" | "nowebgl" | "error">("loading");

  useEffect(() => {
    let dead = false, raf = 0, cleanup = () => {};
    setState("loading");
    (async () => {
      const THREE = await import("three");
      const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
      const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
      let renderer: THREE_NS.WebGLRenderer;
      try { renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); }
      catch { setState("nowebgl"); return; }
      const gltf = await new GLTFLoader().loadAsync(`/reality/kota_lama_lod${lod}.glb`).catch((e) => { renderer.dispose(); throw e; });
      if (dead || !el.current) { renderer.dispose(); return; }

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x8ea6c4);
      scene.add(gltf.scene);
      scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x6b604f, 1.6));
      const sun = new THREE.DirectionalLight(0xfff0d8, 2.2); sun.position.set(62, 62, 48); scene.add(sun);
      const camera = new THREE.PerspectiveCamera(42, 1, 1, 6000);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.maxPolarAngle = Math.PI / 1.98; controls.maxDistance = 1500; controls.minDistance = 8; controls.listenToKeyEvents(renderer.domElement);

      const meshes: { m: THREE_NS.Mesh; node: AssetNode; solid: THREE_NS.Material; ghost: THREE_NS.Material }[] = [];
      gltf.scene.traverse((o) => {
        const m = o as THREE_NS.Mesh;
        if (!m.isMesh) return;
        const node = { ...(o.parent?.userData ?? {}), ...o.userData } as AssetNode;
        const solid = m.material as THREE_NS.MeshStandardMaterial;
        solid.side = THREE.DoubleSide; solid.flatShading = true;
        const g = solid.clone(); g.transparent = true; g.opacity = 0.16; g.depthWrite = false; g.color.set(0xdfe6f2); g.map = null;
        meshes.push({ m, node, solid, ghost: g });
      });

      renderer.domElement.tabIndex = 0;
      renderer.domElement.setAttribute("aria-label", "3D model. Arrow keys pan; drag to rotate; scroll or pinch to zoom.");
      el.current.appendChild(renderer.domElement);
      const resize = () => {
        const W = el.current!.clientWidth, H = el.current!.clientHeight;
        renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(W, H); camera.aspect = W / H;
        camera.fov = W < H ? 62 : 42; camera.updateProjectionMatrix();
      };
      const ro = new ResizeObserver(resize); ro.observe(el.current);

      const ray = new THREE.Raycaster(); let down = [0, 0];
      renderer.domElement.addEventListener("pointerdown", (ev) => (down = [ev.clientX, ev.clientY]));
      renderer.domElement.addEventListener("pointerup", (ev) => {
        if (Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 5) return;
        const r = renderer.domElement.getBoundingClientRect();
        ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
        const hit = ray.intersectObjects(meshes.filter((x) => x.m.visible && x.m.material === x.solid).map((x) => x.m), false)[0];
        const L = live.current;
        if (!hit) return L.onPick(null);
        const node = meshes.find((x) => x.m === hit.object)!.node;
        const p = hit.point.clone().addScaledVector(ray.ray.direction, 0.25);
        const church = L.buildings.find((b) => b.id === CHURCH_ID)!;
        if (node.group === "church" || pointInRing(p.x, -p.z, church.r)) return L.onPick(church);
        L.onPick(node.group === "building" ? buildingAt(p.x, -p.z, L.buildings) : null);
      });

      let lastShot = -1;
      const frame = () => {
        const L = live.current;
        for (const x of meshes) {
          const v = visibility(x.node, L.year, L.ghost, L.hidden);
          x.m.visible = v !== "hidden"; x.m.material = v === "ghost" ? x.ghost : x.solid;
        }
        if (L.shot.n !== lastShot) {
          lastShot = L.shot.n;
          const [[px, py, pz], [tx, ty, tz]] = SHOTS[L.shot.name];
          camera.position.set(px, pz, -py); controls.target.set(tx, tz, -ty);
        }
        controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(frame);
      };
      resize(); frame(); setState("ready");
      cleanup = () => {
        cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
        for (const x of meshes) { x.m.geometry.dispose(); x.solid.dispose(); x.ghost.dispose(); }
        renderer.dispose(); renderer.domElement.remove();
      };
    })().catch((err) => { console.error(err); if (!dead) setState("error"); });
    return () => { dead = true; cleanup(); };
  }, [lod]);

  return (
    <div className="relative overflow-hidden rounded-xl border border-gold/25" data-testid="reality-viewer" data-status={state}>
      <div ref={el} className="h-[62vh] min-h-80 w-full touch-none" />
      {state !== "ready" && (
        <p role="status" className="absolute inset-0 flex items-center justify-center bg-ink/90 p-6 text-center text-sm">
          {state === "loading" ? tr("Loading the 3D model…", "Memuat model 3D…") : state === "nowebgl"
            ? tr("This browser has no WebGL2. The rendered images below show the same model.", "Peramban ini tanpa WebGL2. Gambar render di bawah menampilkan model yang sama.")
            : tr("The model could not be loaded. The rendered images below still work.", "Model tidak dapat dimuat. Gambar render di bawah tetap bisa dilihat.")}
        </p>
      )}
    </div>
  );
}
