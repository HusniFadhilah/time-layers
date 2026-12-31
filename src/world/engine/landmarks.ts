import type { ImageBasedLighting, Model, Scene } from "cesium";
import type { Cs } from "./cesium";
import { FEATURES } from "@/lib/data";
import { presenceAt, type Presence } from "@/lib/temporal";
import { LANDMARKS, type Landmark } from "@/world/lib/landmarks";
import { geodesic } from "@/world/lib/geo";
import { heightAt } from "@/world/lib/terrain";

const RANGE = 2500,
  MAX_ALT = 3500;

/** What the dated record says about a landmark in a year. Without a record the answer is "undocumented". */
export function landmarkPresence(m: Landmark, year: number): Presence {
  const f = FEATURES.find((x) => x.id === m.record);
  return f ? presenceAt(f, year) : "undocumented";
}

/**
 * For each landmark: should the streamed block under it be hidden?
 * Today, only when the model is actually on screen. In a historical year, also when the record says nothing stood there.
 */
export function coverage(loaded: boolean[], show: boolean, year: number): [number, number, number] {
  return LANDMARKS.map((m, i) => {
    const p = year ? landmarkPresence(m, year) : "present";
    if (p === "absent") return 1;
    return show && loaded[i] && p !== "undocumented" ? 1 : 0;
  }) as [number, number, number];
}

/** Loads a study model when the camera comes near it. */
export class LandmarkLayer {
  private models: (Model | undefined)[] = LANDMARKS.map(() => undefined);
  private busy = new Set<number>();
  private failed = new Set<number>();
  private show = false;
  private year = 0;
  private dead = false;
  onChange: (cover: [number, number, number]) => void = () => {};
  onError: (name: string) => void = () => {};
  constructor(
    private C: Cs,
    private scene: Scene,
    private ibl: ImageBasedLighting,
  ) {}

  update(lon: number, lat: number, agl: number) {
    if (!this.show || agl > MAX_ALT) return;
    LANDMARKS.forEach((m, i) => {
      if (this.models[i] || this.busy.has(i) || this.failed.has(i) || geodesic([lon, lat], [m.lon, m.lat]) > RANGE) return;
      void this.load(m, i);
    });
  }
  set(show: boolean, year: number) {
    this.show = show;
    this.year = year;
    this.apply();
  }
  /** Still streaming: the scene has to keep rendering. */
  get pending() {
    return this.busy.size > 0;
  }
  get ready() {
    return LANDMARKS.filter((_, i) => this.models[i]?.ready).map((m) => m.key);
  }
  model(key: Landmark["key"]) {
    return this.models[LANDMARKS.findIndex((m) => m.key === key)];
  }
  private apply() {
    LANDMARKS.forEach((m, i) => {
      const model = this.models[i];
      if (!model) return;
      const p = this.year ? landmarkPresence(m, this.year) : "present";
      model.show = this.show && (p === "present" || p === "possible");
    });
    this.onChange(
      coverage(
        this.models.map((m) => !!m?.ready),
        this.show,
        this.year,
      ),
    );
    this.scene.requestRender();
  }
  private fail(m: Landmark, i: number) {
    this.busy.delete(i);
    this.failed.add(i);
    const model = this.models[i];
    this.models[i] = undefined;
    if (model) this.scene.primitives.remove(model);
    this.onError(m.name);
    this.apply();
  }
  private async load(m: Landmark, i: number) {
    this.busy.add(i);
    const C = this.C;
    try {
      // The lowest corner, so that no wall floats above sloping ground.
      const hs = await Promise.all(
        m.rings.flatMap((r) => r.flatMap((v, k) => (k % 2 ? [] : [heightAt(v, r[k + 1]).catch(() => 0)]))),
      );
      const model = await C.Model.fromGltfAsync({
        url: `/reality/${m.key}.glb`,
        modelMatrix: C.Transforms.eastNorthUpToFixedFrame(C.Cartesian3.fromDegrees(m.lon, m.lat, Math.min(...hs))),
        // glTF is Y-up with +X east; no extra forward turn, the file already matches east-north-up.
        upAxis: C.Axis.Y,
        forwardAxis: C.Axis.X,
        imageBasedLighting: this.ibl,
        environmentMapOptions: { enabled: false },
        shadows: C.ShadowMode.ENABLED,
        id: { kind: "landmark", key: m.key },
      } as never);
      if (this.dead) return model.destroy();
      model.show = false;
      this.models[i] = this.scene.primitives.add(model);
      model.errorEvent.addEventListener(() => this.fail(m, i));
      model.readyEvent.addEventListener(() => {
        this.busy.delete(i);
        this.apply();
      });
      // Resources load during updates, which only run for shown models.
      this.apply();
    } catch {
      this.fail(m, i);
    }
  }
  destroy() {
    this.dead = true;
  }
}
