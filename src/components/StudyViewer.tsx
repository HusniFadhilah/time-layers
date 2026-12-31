"use client";
import { useEffect, useRef, useState } from "react";
import type * as THREE_NS from "three";
import { useTr } from "./ui";

/** Orbit viewer for one building study. Camera is given in Blender axes (x east, y north, z up). */
export default function StudyViewer({ src, context, pos, target }: { src: string; context?: string; pos: number[]; target: number[] }) {
  const { tr } = useTr();
  const el = useRef<HTMLDivElement>(null);
  const live = useRef<{ context?: string; pos: number[]; target: number[] }>({ context, pos, target });
  live.current = { context, pos, target };
  const [state, setState] = useState<"loading" | "ready" | "nowebgl" | "error">("loading");

  useEffect(() => {
    let dead = false, raf = 0, cleanup = () => {};
    setState("loading");
    (async () => {
      const THREE = await import("three");
      const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
      const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
      const { MeshoptDecoder } = await import("three/examples/jsm/libs/meshopt_decoder.module.js");
      let renderer: THREE_NS.WebGLRenderer;
      try { renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); }
      catch { setState("nowebgl"); return; }
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.loadAsync(src).catch((e) => { renderer.dispose(); throw e; });
      if (dead || !el.current) { renderer.dispose(); return; }

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x8ea6c4);
      scene.add(gltf.scene, new THREE.HemisphereLight(0xdfe9ff, 0x6b604f, 1.6));
      const sun = new THREE.DirectionalLight(0xfff0d8, 2.2);
      sun.position.set(pos[0], Math.max(60, pos[2] * 2), -pos[1]); // light from the camera's side
      scene.add(sun);
      const ground = new THREE.Mesh(new THREE.CircleGeometry(400, 64), new THREE.MeshStandardMaterial({ color: 0x8f887a }));
      ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; scene.add(ground);
      const prepare = (root: THREE_NS.Object3D) => root.traverse((o) => {
        const m = o as THREE_NS.Mesh;
        if (!m.isMesh) return;
        const mat = m.material as THREE_NS.MeshStandardMaterial;
        mat.side = THREE.DoubleSide; mat.flatShading = true;
        if (mat.map) mat.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
      });
      prepare(gltf.scene);
      // the surroundings are a second, larger file: fetched only when asked for, without blocking the building
      let around: THREE_NS.Object3D | undefined, fetching = false;
      const surroundings = () => {
        const url = live.current.context;
        if (url && !around && !fetching) {
          fetching = true;
          loader.loadAsync(url).then((c) => {
            if (dead) return;
            around = c.scene; prepare(around); scene.add(around);
          }).catch((e) => console.error(e));
        }
        if (around) around.visible = !!url;
        ground.visible = !(around && url); // the surroundings carry their own ground
        el.current?.parentElement?.setAttribute("data-context", !url ? "off" : around ? "ready" : "loading");
      };

      const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 3000);
      const controls = new OrbitControls(camera, renderer.domElement);
      let seen: number[] | undefined;
      const aim = () => {
        const { pos, target } = live.current;
        if (pos === seen) return;
        seen = pos;
        // a little closer than the Cycles camera: the viewer is small, especially on phones
        const at = pos.map((v, i) => target[i] + (v - target[i]) * 0.65);
        camera.position.set(at[0], at[2], -at[1]);
        controls.target.set(target[0], target[2], -target[1]);
      };
      controls.maxPolarAngle = Math.PI / 1.98; controls.minDistance = 6; controls.maxDistance = 900;
      controls.listenToKeyEvents(renderer.domElement);
      renderer.domElement.tabIndex = 0;
      renderer.domElement.setAttribute("aria-label", "3D building model. Arrow keys pan; drag to rotate; scroll or pinch to zoom.");
      el.current.appendChild(renderer.domElement);
      const resize = () => {
        const W = el.current!.clientWidth, H = el.current!.clientHeight;
        renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(W, H); camera.aspect = W / H;
        camera.fov = W < H ? 66 : 42; camera.updateProjectionMatrix();
      };
      const ro = new ResizeObserver(resize); ro.observe(el.current);
      const frame = () => { aim(); surroundings(); controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(frame); };
      resize(); frame(); setState("ready");
      cleanup = () => {
        cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
        scene.traverse((o) => { const m = o as THREE_NS.Mesh; if (m.isMesh) { m.geometry.dispose(); const mt = m.material as THREE_NS.MeshStandardMaterial; mt.map?.dispose(); mt.dispose(); } });
        renderer.dispose(); renderer.domElement.remove();
      };
    })().catch((err) => { console.error(err); if (!dead) setState("error"); });
    return () => { dead = true; cleanup(); };
  }, [src]); // eslint-disable-line react-hooks/exhaustive-deps -- camera and surroundings are read live

  return (
    <div className="relative overflow-hidden rounded-xl border border-gold/25" data-testid="study-viewer" data-status={state}>
      <div ref={el} className="h-[55vh] min-h-72 w-full touch-none" />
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
