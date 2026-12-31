/** Paints the draped ground: land cover, water, paving, roads and markings from mapped vectors. */
import { cityTile, roadWidth, treeTile, type Feat, type Pt } from "@/world/lib/city";
import { look, rng } from "@/world/lib/look";
import { DEG, R, yToLat } from "@/world/lib/geo";

export type GroundStyle = "real" | "network" | "plain";
const SIZE = 512;
let noise: OffscreenCanvas | null = null;
function noiseTile() {
  if (noise) return noise;
  const n = 256,
    c = new OffscreenCanvas(n, n),
    g = c.getContext("2d")!,
    im = g.createImageData(n, n),
    r = rng(42),
    acc = new Float32Array(n * n);
  for (const [cell, amp] of [
    [64, 0.5],
    [32, 0.35],
    [8, 0.35],
    [2, 0.5],
  ] as const) {
    const m = n / cell,
      v = Float32Array.from({ length: m * m }, r);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const fx = x / cell,
          fy = y / cell,
          x0 = fx | 0,
          y0 = fy | 0,
          u = fx - x0,
          w = fy - y0,
          x1 = (x0 + 1) % m,
          y1 = (y0 + 1) % m;
        acc[y * n + x] +=
          amp * ((v[y0 * m + x0] * (1 - u) + v[y0 * m + x1] * u) * (1 - w) + (v[y1 * m + x0] * (1 - u) + v[y1 * m + x1] * u) * w - 0.5);
      }
  }
  for (let i = 0; i < acc.length; i++) {
    const v = acc[i];
    im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v > 0 ? 255 : 0;
    im.data[i * 4 + 3] = Math.min(255, Math.abs(v) * 150);
  }
  g.putImageData(im, 0, 0);
  return (noise = c);
}

const COVER: Record<string, string> = {
  forest: "#4b6338",
  mangrove: "#46603c",
  shrub: "#74794c",
  grass: "#7f8a53",
  crop: "#8a9158",
  wetland: "#6b7d5c",
  moss: "#7c8257",
  barren: "#a89a80",
  urban: "#7d766a",
  snow: "#eef2f5",
};
const USE: Record<string, string> = {
  park: "#6c8248",
  grass: "#76894c",
  garden: "#6c8248",
  village_green: "#76894c",
  recreation_ground: "#7a8c50",
  meadow: "#808f57",
  cemetery: "#7c8a5c",
  pitch: "#5e8a4a",
  golf_course: "#6f9550",
  farmland: "#8b9159",
  orchard: "#66803f",
  plant_nursery: "#6b8447",
  forest: "#4b6338",
  playground: "#9b8b6b",
  track: "#a5583f",
  plaza: "#aaa399",
  pedestrian: "#aaa399",
  parking: "#77756f",
  industrial: "#8d8a84",
  railway: "#7f786c",
  brownfield: "#9a8b71",
  construction: "#a08d6f",
  landfill: "#8a7d66",
  airfield: "#8b8d7a",
  runway: "#5d5d5e",
  taxiway: "#66666a",
  apron: "#8c8c8a",
  stadium: "#5f8b4b",
  beach: "#d9c9a0",
  sand: "#d3c39a",
  military: "#8a8a72",
};
const RANK: Record<string, number> = {
  steps: 0,
  path: 0,
  footway: 0,
  cycleway: 0,
  track: 1,
  pedestrian: 1,
  service: 2,
  living_street: 3,
  unknown: 3,
  residential: 4,
  unclassified: 5,
  tertiary: 6,
  secondary: 7,
  primary: 8,
  trunk: 9,
  motorway: 10,
};
const NET: Record<string, string> = {
  motorway: "#ffffff",
  trunk: "#d9f0ff",
  primary: "#a8deff",
  secondary: "#79cfff",
  tertiary: "#4fa8f5",
  unclassified: "#3478f6",
  residential: "#2c5fbe",
};

export async function paintGround(z: number, x: number, y: number, style: GroundStyle): Promise<ImageBitmap | null> {
  if (z < 14) return null;
  const k = 2 ** (z - 14),
    tx = Math.floor(x / k),
    ty = Math.floor(y / k),
    t = await cityTile(tx, ty),
    lat = yToLat(ty + 0.5, 14);
  const c = new OffscreenCanvas(SIZE, SIZE),
    g = c.getContext("2d")!,
    S = SIZE * k,
    OX = (x - tx * k) * SIZE,
    OY = (y - ty * k) * SIZE;
  const mpp = (2 * Math.PI * R * Math.cos(lat * DEG)) / (2 ** z * SIZE),
    M = (m: number) => m / mpp,
    L = t.layers;
  const pad = M(20) + 4,
    vis = (r: Pt[]) => {
      let a = 1e9,
        b = 1e9,
        e = -1e9,
        d = -1e9;
      for (const [u, v] of r) {
        const X = u * S - OX,
          Y = v * S - OY;
        if (X < a) a = X;
        if (X > e) e = X;
        if (Y < b) b = Y;
        if (Y > d) d = Y;
      }
      return e > -pad && a < SIZE + pad && d > -pad && b < SIZE + pad;
    };
  const path = (rs: Pt[][], close: boolean) => {
    g.beginPath();
    let any = false;
    for (const r of rs) {
      if (!vis(r)) continue;
      any = true;
      r.forEach(([u, v], i) => (i ? g.lineTo(u * S - OX, v * S - OY) : g.moveTo(u * S - OX, v * S - OY)));
      if (close) g.closePath();
    }
    return any;
  };
  const fill = (f: Feat, col: string, a = 1) => {
    for (const p of f.polys ?? [])
      if (vis(p[0]) && path(p, true)) {
        g.globalAlpha = a;
        g.fillStyle = col;
        g.fill("evenodd");
      }
    g.globalAlpha = 1;
  };
  g.lineJoin = "round";
  g.lineCap = "round";
  const near = Math.max(0, Math.min(1, (z - 14.5) / 2.5)),
    roads = (L.segment ?? [])
      .filter((s) => s.p.st !== "water" && !s.p.tn && s.p.c !== "subway" && s.g.some(vis))
      .sort((a, b) => (RANK[String(a.p.c)] ?? 3) - (RANK[String(b.p.c)] ?? 3));

  if (style === "network") {
    g.fillStyle = "#0b111d";
    g.fillRect(0, 0, SIZE, SIZE);
    for (const f of L.water ?? []) if (f.t === 3) fill(f, "#122036");
    for (const f of L.building ?? []) fill(f, "#162033");
    for (const f of roads) {
      if (!path(f.g, false)) continue;
      g.strokeStyle = NET[String(f.p.c)] ?? (f.p.st === "rail" ? "#f0b36a" : "#29466f");
      g.lineWidth = Math.max(0.8, M(roadWidth(f.p) * 0.6));
      if (f.p.st === "rail") g.setLineDash([M(4) + 2, M(3) + 2]);
      g.stroke();
      g.setLineDash([]);
    }
    return createImageBitmap(c, { imageOrientation: "flipY" }); // WebGL textures start at the bottom row
  }

  // Close to the ground the 10 m satellite mosaic is only a blur: fade in a surface derived from mapped land cover.
  if (near > 0) {
    g.globalAlpha = 0.82 * near;
    g.fillStyle = "#77715f";
    g.fillRect(0, 0, SIZE, SIZE);
    g.globalAlpha = 1;
  }
  for (const f of L.land_cover ?? []) {
    const col = COVER[String(f.p.s)];
    if (col) fill(f, col, 0.9 * near);
  }
  for (const f of L.land ?? [])
    if (f.t === 3) {
      const col = USE[String(f.p.c)] ?? COVER[String(f.p.s)];
      if (col) fill(f, col, 0.25 + 0.65 * near);
    }
  for (const f of L.land_use ?? [])
    if (f.t === 3) {
      const col = USE[String(f.p.c)] ?? USE[String(f.p.s)];
      if (col) fill(f, col, 0.35 + 0.6 * near);
    }
  if (z >= 17) {
    // fine grain, continuous across tiles because the pattern repeats every 256 px
    g.fillStyle = g.createPattern(noiseTile(), "repeat")!;
    g.globalAlpha = 0.34;
    g.fillRect(0, 0, SIZE, SIZE);
    g.globalAlpha = 1;
  }
  if (z >= 18)
    for (const f of L.land_use ?? [])
      if (f.t === 3 && f.p.c === "pitch" && path(f.polys?.[0] ?? [], true)) {
        g.strokeStyle = "rgba(240,240,232,.75)";
        g.lineWidth = Math.max(1, M(0.12));
        g.stroke();
      }

  for (const f of L.water ?? []) {
    if (f.p.s === "ocean") continue; // the globe draws the sea
    if (f.t === 3) {
      const pool = f.p.c === "swimming_pool";
      fill(f, pool ? "#5fb0c4" : "#56685a", pool ? 0.95 : 0.55 + 0.4 * near);
      if (z >= 17 && !pool && path(f.polys?.[0] ?? [], true)) {
        g.strokeStyle = "rgba(70,66,54,.5)";
        g.lineWidth = M(0.8);
        g.stroke();
      }
    } else if (f.t === 2 && path(f.g, false)) {
      const w = ({ river: 9, canal: 6, stream: 2.4, drain: 1.6, ditch: 1.2 } as Record<string, number>)[String(f.p.c)] ?? 2;
      g.strokeStyle = "rgba(70,64,52,.55)";
      g.lineWidth = M(w + 1.6);
      g.stroke();
      g.strokeStyle = "#5b6b5c";
      g.lineWidth = Math.max(0.6, M(w));
      g.stroke();
    }
  }

  // Soft contact shadow that anchors buildings to the ground
  if (z >= 17) {
    g.save();
    g.filter = `blur(${Math.min(9, M(0.9)).toFixed(1)}px)`;
    for (const f of L.building ?? []) fill(f, "rgba(28,26,24,1)", 0.5);
    g.restore();
    g.filter = "none";
  }

  const paved = (f: Feat) => {
    const s = String(f.p.sf ?? ""),
      n = RANK[String(f.p.c)] ?? 3;
    if (s === "dirt" || s === "gravel" || f.p.c === "track") return ["#9a8a70", "#8d7f68"];
    if (s === "paving_stones" || f.p.c === "pedestrian" || n < 1) return ["#7f7a72", "#736e67"];
    if (s === "paved" && n < 5) return ["#6f6c67", "#625f5b"];
    return n >= 6 ? ["#4d4d4f", "#424244"] : ["#5c5b5a", "#514f4e"];
  };
  const ra = z >= 17 ? 1 : z === 16 ? 0.9 : z === 15 ? 0.7 : 0.5;
  for (const pass of [0, 1])
    for (const f of roads) {
      const n = RANK[String(f.p.c)] ?? 3,
        w = roadWidth(f.p),
        rail = f.p.st === "rail";
      if (z < 16 && n < 3 && !rail) continue;
      if (!path(f.g, false)) continue;
      g.lineCap = n < 2 ? "butt" : "round";
      const walk = n >= 6 && z >= 16 ? 1.7 : n >= 3 && z >= 17 ? 0.35 : 0;
      if (pass === 0) {
        if (!walk && !rail) continue;
        g.globalAlpha = ra;
        g.strokeStyle = rail ? "#857b6d" : n >= 6 ? "#928d83" : "#857f76";
        g.lineWidth = M(rail ? 4.2 : w + walk * 2);
        g.stroke();
        if (n >= 6 && z >= 18) {
          g.strokeStyle = "#b3aea4";
          g.lineWidth = M(w + 0.36);
          g.stroke();
        }
      } else {
        g.globalAlpha = ra;
        if (rail) {
          if (z >= 18) {
            g.strokeStyle = "#5f5346";
            g.lineCap = "butt";
            g.lineWidth = M(2.3);
            g.setLineDash([M(0.24), M(0.42)]);
            g.stroke();
            g.setLineDash([]);
          }
          g.strokeStyle = "#8f8a86";
          g.lineWidth = Math.max(0.8, M(1.2));
          g.stroke();
          if (z >= 18) {
            g.strokeStyle = "#6f6456";
            g.lineWidth = M(1.02);
            g.stroke();
          }
        } else {
          g.strokeStyle = paved(f)[1];
          g.lineWidth = Math.max(z < 16 ? 1 : 0.6, M(w));
          g.stroke();
          if (z >= 18 && n >= 3) {
            g.strokeStyle = paved(f)[0];
            g.lineWidth = M(w * 0.62);
            g.globalAlpha = 0.5;
            g.stroke();
          }
        }
      }
      g.globalAlpha = 1;
    }
  if (z >= 17) {
    // lane lines: indicative markings on main roads only
    g.lineCap = "butt";
    g.fillStyle = g.createPattern(noiseTile(), "repeat")!;
    for (const f of roads) {
      const n = RANK[String(f.p.c)] ?? 3,
        w = roadWidth(f.p);
      if (n < 6 || f.p.sc === "link" || !path(f.g, false)) continue;
      g.strokeStyle = "rgba(236,234,224,.82)";
      g.lineWidth = Math.max(0.7, M(0.13));
      g.setLineDash([M(3), M(f.p.ow ? 5 : 3)]);
      g.stroke();
      g.setLineDash([]);
      if (n >= 7 && z >= 18) {
        g.globalAlpha = 0.7;
        for (const side of [-1, 1])
          for (const r of f.g)
            if (vis(r)) {
              g.beginPath();
              offsetLine(
                r.map(([u, v]) => [u * S - OX, v * S - OY]),
                side * M(w / 2 - 0.35),
              ).forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
              g.stroke();
            }
        g.globalAlpha = 1;
      }
    }
  }
  if (z >= 18)
    for (const f of L.infrastructure ?? [])
      if (f.t === 1 && f.p.c === "crossing") for (const [u, v] of f.g[0]) if (vis([[u, v]])) zebra(u * S - OX, v * S - OY);

  if (z <= 16) {
    // distant view: painted roofs and tree crowns stand in for the 3D models
    if (z >= 15) {
      g.save();
      g.translate(M(-1.8), M(1.8));
      for (const f of L.building ?? []) fill(f, "#23211f", 0.32);
      g.restore();
    }
    for (const f of L.building ?? []) {
      if (!vis(f.g[0])) continue;
      const A = Math.abs(shoelace(f.g[0])) * (S * mpp) ** 2,
        k2 = look(f.p, A, lat);
      fill(f, `rgb(${k2.roof.map((v) => v | 0).join(",")})`, z === 14 ? 0.55 : 0.9);
    }
    const tr = await treeTile(tx, ty);
    if (tr) {
      const cols = ["#3f5528", "#4a6230", "#38502a"];
      g.globalAlpha = z === 14 ? 0.5 : 0.85;
      for (let i = 0; i < tr.length; i += 4) {
        const X = (tr[i] / 65535) * S - OX,
          Y = (tr[i + 1] / 65535) * S - OY;
        if (X < -6 || Y < -6 || X > SIZE + 6 || Y > SIZE + 6) continue;
        g.fillStyle = cols[(i >> 2) % 3];
        g.beginPath();
        g.arc(X, Y, Math.max(0.6, M(tr[i + 3] / 100)), 0, 7);
        g.fill();
      }
      g.globalAlpha = 1;
    }
  }
  return createImageBitmap(c, { imageOrientation: "flipY" });

  function zebra(X: number, Y: number) {
    let bd = M(9),
      ang = 0,
      w = 0,
      qx = 0,
      qy = 0;
    for (const f of roads) {
      if ((RANK[String(f.p.c)] ?? 0) < 4) continue;
      for (const r of f.g)
        for (let i = 1; i < r.length; i++) {
          const ax = r[i - 1][0] * S - OX,
            ay = r[i - 1][1] * S - OY,
            dx = r[i][0] * S - OX - ax,
            dy = r[i][1] * S - OY - ay,
            l2 = dx * dx + dy * dy || 1,
            s = Math.max(0, Math.min(1, ((X - ax) * dx + (Y - ay) * dy) / l2)),
            d = Math.hypot(ax + dx * s - X, ay + dy * s - Y);
          if (d < bd) {
            bd = d;
            ang = Math.atan2(dy, dx);
            w = roadWidth(f.p);
            qx = ax + dx * s;
            qy = ay + dy * s;
          }
        }
    }
    if (!w) return;
    g.save();
    g.translate(qx, qy);
    g.rotate(ang);
    g.fillStyle = "rgba(232,230,222,.82)";
    for (let a = -w / 2 + 0.4; a < w / 2 - 0.3; a += 1) g.fillRect(M(-1.5), M(a), M(3), M(0.5));
    g.restore();
  }
}
const shoelace = (r: Pt[]) => {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i],
      b = r[(i + 1) % r.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
};
const offsetLine = (r: number[][], d: number) =>
  r.map((p, i) => {
    const a = r[Math.max(0, i - 1)],
      b = r[Math.min(r.length - 1, i + 1)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - ((b[1] - a[1]) / l) * d, p[1] + ((b[0] - a[0]) / l) * d];
  });
