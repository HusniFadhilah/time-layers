/** Minimal in-memory GLB writer (glTF 2.0). Geometry is written in local East-North-Up metres, Z up. */
export interface Mesh {
  positions: Float32Array;
  normals: Float32Array;
  colors: Uint8Array;
  fa?: Float32Array;
  fb?: Float32Array;
  indices: Uint32Array;
  roughness?: number;
  doubleSided?: boolean;
  instances?: { t: Float32Array; r: Float32Array; s: Float32Array };
}

export function writeGlb(meshes: Mesh[]): ArrayBuffer {
  const views: object[] = [],
    acc: object[] = [],
    chunks: Uint8Array[] = [];
  let off = 0;
  const view = (a: ArrayBufferView, target?: number) => {
    const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    views.push({ buffer: 0, byteOffset: off, byteLength: u.length, ...(target ? { target } : {}) });
    chunks.push(u);
    off += u.length;
    const pad = (4 - (off % 4)) % 4;
    if (pad) {
      chunks.push(new Uint8Array(pad));
      off += pad;
    }
    return views.length - 1;
  };
  const add = (
    a: Float32Array | Uint8Array | Uint32Array,
    type: string,
    componentType: number,
    n: number,
    x: object = {},
    target?: number,
  ) => acc.push({ bufferView: view(a, target), componentType, count: a.length / n, type, ...x }) - 1;
  const mm = (a: Float32Array) => {
    const min = [1e30, 1e30, 1e30],
      max = [-1e30, -1e30, -1e30];
    for (let i = 0; i < a.length; i++) {
      const k = i % 3;
      if (a[i] < min[k]) min[k] = a[i];
      if (a[i] > max[k]) max[k] = a[i];
    }
    return { min, max };
  };
  const gm: object[] = [],
    nodes: object[] = [],
    mats: object[] = [];
  let inst = false;
  meshes.forEach((m, i) => {
    const at: Record<string, number> = {
      POSITION: add(m.positions, "VEC3", 5126, 3, mm(m.positions), 34962),
      NORMAL: add(m.normals, "VEC3", 5126, 3, {}, 34962),
      COLOR_0: add(m.colors, "VEC4", 5121, 4, { normalized: true }, 34962),
    };
    if (m.fa) at._FA = add(m.fa, "VEC4", 5126, 4, {}, 34962);
    if (m.fb) at._FB = add(m.fb, "VEC4", 5126, 4, {}, 34962);
    mats.push({
      pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: m.roughness ?? 0.85 },
      doubleSided: !!m.doubleSided,
    });
    gm.push({ primitives: [{ attributes: at, indices: add(m.indices, "SCALAR", 5125, 1, {}, 34963), material: i }] });
    const node: Record<string, unknown> = { mesh: i };
    if (m.instances) {
      inst = true;
      node.extensions = {
        EXT_mesh_gpu_instancing: {
          attributes: {
            TRANSLATION: add(m.instances.t, "VEC3", 5126, 3, mm(m.instances.t)),
            ROTATION: add(m.instances.r, "VEC4", 5126, 4),
            SCALE: add(m.instances.s, "VEC3", 5126, 3),
          },
        },
      };
    }
    nodes.push(node);
  });
  const ext = inst ? { extensionsUsed: ["EXT_mesh_gpu_instancing"], extensionsRequired: ["EXT_mesh_gpu_instancing"] } : {};
  const json = {
    asset: { version: "2.0", generator: "REALWORLD 3D" },
    ...ext,
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes: gm,
    materials: mats,
    accessors: acc,
    bufferViews: views,
    buffers: [{ byteLength: off }],
  };
  let s = JSON.stringify(json);
  while (s.length % 4) s += " ";
  const j = new TextEncoder().encode(s),
    total = 28 + j.length + off,
    out = new ArrayBuffer(total),
    dv = new DataView(out),
    u8 = new Uint8Array(out);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, j.length, true);
  dv.setUint32(16, 0x4e4f534a, true);
  u8.set(j, 20);
  let p = 20 + j.length;
  dv.setUint32(p, off, true);
  dv.setUint32(p + 4, 0x004e4942, true);
  p += 8;
  for (const c of chunks) {
    u8.set(c, p);
    p += c.length;
  }
  return out;
}
