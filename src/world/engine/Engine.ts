import type { Cartesian3, Cesium3DTileset, Entity, ImageryLayer, PostProcessStage, Viewer } from "cesium";
import { loadCesium, type Cs } from "./cesium";
import { Pool } from "./pool";
import { City, type CityLimits, type Hit } from "./city";
import { RoadNet } from "./roads";
import { groundProvider, satellite, settlement, terrainProvider } from "./providers";
import { ATMOS_FS } from "./shaders";
import { heightAt, heightNow, setTerrainOverride } from "@/world/lib/terrain";
import { regionTerrain } from "@/world/lib/region";
import { setCityConfig, type CityConfig, type RegionMeta } from "@/world/lib/city";
import { DEG, geodesic, offset, solarPosition } from "@/world/lib/geo";
import { S, useStore, type State } from "@/world/lib/store";
import type { AerialImage, CamState, Quality, Target } from "@/world/lib/types";
import { Walk } from "./walk";
import { Drive } from "./drive";
import { Cinema } from "./cinema";
import { Measure } from "./measure";
import { ChangeMap } from "./change";
import { LandmarkLayer } from "./landmarks";
import { recordsAt } from "@/world/lib/history";
import type { GroundStyle } from "@/world/workers/ground";

export interface Controller {
  stop(): void;
  frame(dt: number): boolean;
}
type Q = Exclude<Quality, "auto">;
const PRESET: Record<Q, { res: number; msaa: number; sse: number; shadow: number; ssao: boolean; limits: CityLimits }> = {
  low: {
    res: 0.75,
    msaa: 1,
    sse: 3.4,
    shadow: 0,
    ssao: false,
    limits: { radius: 950, treeRadius: 500, detailRadius: 0, density: 0.5, maxAlt: 2500 },
  },
  medium: {
    res: 1,
    msaa: 2,
    sse: 2.4,
    shadow: 1024,
    ssao: false,
    limits: { radius: 1650, treeRadius: 1100, detailRadius: 260, density: 0.75, maxAlt: 3500 },
  },
  high: {
    res: 1,
    msaa: 4,
    sse: 1.8,
    shadow: 2048,
    ssao: true,
    limits: { radius: 2300, treeRadius: 1700, detailRadius: 480, density: 1, maxAlt: 5000 },
  },
  ultra: {
    res: 1.25,
    msaa: 4,
    sse: 1.4,
    shadow: 4096,
    ssao: true,
    limits: { radius: 3300, treeRadius: 2500, detailRadius: 800, density: 1, maxAlt: 7000 },
  },
};
const ORDER: Q[] = ["low", "medium", "high", "ultra"];

export class Engine {
  C!: Cs;
  viewer!: Viewer;
  pool!: Pool;
  city!: City;
  roads!: RoadNet;
  walk!: Walk;
  drive!: Drive;
  cinema!: Cinema;
  measure!: Measure;
  change!: ChangeMap;
  landmarks!: LandmarkLayer;
  cfg: CityConfig = { regions: [], release: null, origin: "" };
  keys = new Set<string>();
  stick = { x: 0, y: 0 };
  ctl: Controller | null = null;
  private sat?: ImageryLayer;
  private satR?: ImageryLayer;
  private ground?: ImageryLayer;
  private aerial?: ImageryLayer;
  private wsf?: ImageryLayer;
  private google?: Cesium3DTileset;
  private recon?: Cesium3DTileset;
  private reconBusy = false;
  private atmos?: PostProcessStage;
  private unsub: () => void = () => {};
  private last = performance.now();
  private hudAt = 0;
  private frames = 0;
  private fpsAt = performance.now();
  private slow = 0;
  private fast = 0;
  private dead = false;
  private selection?: Entity;
  private marks: Entity[] = [];
  private records: Entity[] = [];
  private terrainErr = 0;
  peer: Engine | null = null;
  private aerialAt = "";
  private ibl!: import("cesium").ImageBasedLighting;

  constructor(
    private el: HTMLElement,
    readonly secondary = false,
  ) {}

  async init() {
    const C = (this.C = await loadCesium());
    if (this.dead) return;
    C.CreditDisplay.cesiumCredit = new C.Credit('<a href="https://cesium.com/platform/cesiumjs/" target="_blank">CesiumJS</a>', true);
    this.cfg = await loadConfig();
    setCityConfig(this.cfg);
    setTerrainOverride(regionTerrain(this.cfg));
    if (this.dead) return;
    const v = (this.viewer = new C.Viewer(this.el, {
      animation: false,
      timeline: false,
      baseLayerPicker: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      fullscreenButton: false,
      infoBox: false,
      selectionIndicator: false,
      creditContainer: document.getElementById(this.secondary ? "credits-2" : "credits") ?? undefined,
      baseLayer: false,
      terrainProvider: terrainProvider(C, () => this.terrainErr++),
      shadows: true,
      terrainShadows: C.ShadowMode.RECEIVE_ONLY,
      msaaSamples: 2,
      requestRenderMode: true,
      maximumRenderTimeChange: Infinity,
      contextOptions: { webgl: { powerPreference: "high-performance", alpha: false } },
    }));
    const s = v.scene;
    s.globe.enableLighting = true;
    s.globe.depthTestAgainstTerrain = true;
    s.globe.dynamicAtmosphereLighting = true;
    s.globe.dynamicAtmosphereLightingFromSun = true;
    s.globe.lightingFadeOutDistance = 0;
    s.globe.lightingFadeInDistance = 1;
    s.globe.lambertDiffuseMultiplier = 0.86;
    s.globe.baseColor = C.Color.fromCssColorString("#1b2a3a");
    s.globe.showGroundAtmosphere = true;
    s.globe.preloadSiblings = false;
    s.globe.tileCacheSize = 220;
    s.highDynamicRange = true;
    s.fog.enabled = true;
    s.postProcessStages.tonemapper = C.Tonemapper.ACES;
    s.postProcessStages.fxaa.enabled = true;
    s.screenSpaceCameraController.minimumZoomDistance = 3;
    s.screenSpaceCameraController.enableCollisionDetection = true;
    s.pickTranslucentDepth = false;
    v.cesiumWidget.screenSpaceEventHandler.removeInputAction(C.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    v.shadowMap.softShadows = true;
    tuneShadows(v.shadowMap);
    v.shadowMap.darkness = 0.38;
    v.shadowMap.maximumDistance = 900;
    v.clock.shouldAnimate = false;
    s.renderError.addEventListener((_: unknown, e: Error) => S().set({ error: `Rendering stopped: ${e?.message ?? e}` }));
    this.pool = new Pool(Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1)), this.cfg);
    this.ibl = new C.ImageBasedLighting({
      imageBasedLightingFactor: new C.Cartesian2(1, 0.6),
      sphericalHarmonicCoefficients: Array.from({ length: 9 }, () => new C.Cartesian3()),
    });
    this.city = new City(C, s, this.pool, this.ibl, PRESET.medium.limits);
    this.city.onChange = () => this.coverage();
    this.landmarks = new LandmarkLayer(C, s, this.ibl);
    this.landmarks.onChange = (cover) => this.city.cover(cover);
    this.landmarks.onError = (name) => S().say(`The model of ${name} could not be loaded.`);
    this.roads = new RoadNet(this.pool);
    this.walk = new Walk(this);
    this.drive = new Drive(this);
    this.cinema = new Cinema(this);
    this.measure = new Measure(this);
    this.change = new ChangeMap(this);
    this.atmos = s.postProcessStages.add(
      new C.PostProcessStage({
        fragmentShader: ATMOS_FS,
        uniforms: { u_ext: 0, u_fog: new C.Color(0.7, 0.75, 0.8), u_cloud: 0, u_rain: 0, u_t: 0, u_agl: 1e6 },
      }),
    ) as PostProcessStage;
    this.atmos.enabled = false;
    this.sat = v.imageryLayers.addImageryProvider(satellite(C, S().imagery));
    this.setGround("real");
    if (!this.secondary) {
      S().set({ region: this.cfg.regions[0] ?? null, year: 0 });
      this.input();
    }
    v.camera.setView({ destination: C.Cartesian3.fromDegrees(112, -4, 1.75e7) });
    this.unsub = useStore.subscribe((a, b) => this.react(a, b));
    this.applyAll(S());
    s.postRender.addEventListener(() => this.tick());
    v.camera.changed.addEventListener(() => this.focus());
    v.camera.percentageChanged = 0.02;
    const wake = () => {
      if (this.dead) return;
      requestAnimationFrame(wake);
      this.pump();
    };
    requestAnimationFrame(wake);
    if (!this.secondary) {
      if (!S().started) this.stage();
      S().set({ ready: true });
    }
  }
  destroy() {
    this.dead = true;
    this.unsub();
    this.ctl?.stop();
    this.landmarks?.destroy();
    window.removeEventListener("keydown", this.kd);
    window.removeEventListener("keyup", this.ku);
    window.removeEventListener("blur", this.kb);
    this.pool?.destroy();
    if (this.viewer && !this.viewer.isDestroyed()) this.viewer.destroy();
  }
  render() {
    this.viewer?.scene.requestRender();
  }

  // ---- state reactions ------------------------------------------------------------------------------------------
  private applyAll(s: State) {
    this.setQuality(s.quality === "auto" ? this.guess() : s.quality);
    this.applyTime(s.date || Date.now());
    this.applyEnv(s);
    this.applyView(s);
    this.applyImagery(s);
    if (!this.secondary) this.drawRecords(s.history);
  }
  private guess(): Q {
    const m = matchMedia("(pointer: coarse)").matches,
      c = navigator.hardwareConcurrency || 4;
    return m ? (c >= 8 ? "medium" : "low") : c >= 8 ? "high" : "medium";
  }
  private react(a: State, b: State) {
    if (this.dead || !this.viewer) return;
    if (a.quality !== b.quality) this.setQuality(a.quality === "auto" ? this.guess() : a.quality);
    if (a.date !== b.date) this.applyTime(a.date);
    if (a.env !== b.env) {
      this.applyEnv(a);
      this.applyTime(a.date);
    }
    if (a.view !== b.view || a.layers !== b.layers || a.provider !== b.provider || a.compare !== b.compare || a.year !== b.year || a.history !== b.history)
      this.applyView(a);
    if (a.imagery !== b.imagery || a.compare !== b.compare || a.layers !== b.layers || a.provider !== b.provider) this.applyImagery(a);
    if (this.secondary) return;
    if (a.history !== b.history || a.provider !== b.provider) this.drawRecords(a.history);
    if (a.mode !== b.mode) this.setMode(a.mode, b.mode);
    if (a.provider !== b.provider) void this.setProvider(a.provider);
    if (a.notes !== b.notes || a.layers.notes !== b.layers.notes) this.drawNotes(a);
    if (a.tool !== b.tool) this.measure.select(a.tool);
    if (a.inspect !== b.inspect && !a.inspect) this.select(null);
    if (
      a.compare !== b.compare &&
      (a.compare.change !== b.compare.change ||
        a.compare.left !== b.compare.left ||
        a.compare.right !== b.compare.right ||
        a.compare.on !== b.compare.on)
    )
      this.change.toggle(a.compare.on && a.compare.change && a.compare.kind === "imagery");
  }
  setQuality(q: Q) {
    const p = PRESET[q],
      v = this.viewer,
      s = v.scene,
      half = this.secondary;
    v.resolutionScale =
      Math.min(p.res, 2) *
      (window.devicePixelRatio > 1 ? Math.min(1, (q === "low" ? 1 : q === "medium" ? 1.5 : 2) / window.devicePixelRatio) : 1);
    v.useBrowserRecommendedResolution = false;
    s.msaaSamples = p.msaa;
    s.globe.maximumScreenSpaceError = p.sse;
    v.shadows = p.shadow > 0;
    if (p.shadow) {
      v.shadowMap.size = p.shadow;
      this.shadowReach();
    }
    const ao = s.postProcessStages.ambientOcclusion;
    ao.enabled = p.ssao && !half;
    if (ao.enabled) {
      ao.uniforms.intensity = 2.2;
      ao.uniforms.lengthCap = 0.6;
      ao.uniforms.stepCount = 16;
      ao.uniforms.directionCount = 6;
    }
    this.city.limits = half ? { ...p.limits, radius: p.limits.radius * 0.6, treeRadius: p.limits.treeRadius * 0.5 } : p.limits;
    if (!half) S().set({ effective: q });
    this.focus(true);
    this.render();
  }
  /** Shadow cascades follow the viewing height so that they are visible from the air and sharp on the ground. */
  private shadowReach() {
    const g = Math.max(2, this.hud().agl),
      b = { low: 0, medium: 500, high: 700, ultra: 1000 }[S().effective];
    this.viewer.shadowMap.maximumDistance = Math.min(9000, Math.max(b, g * 4.2));
  }
  private applyTime(ms: number) {
    const C = this.C,
      c = this.look(),
      sun = solarPosition(new Date(ms), c[0], c[1]).elevation;
    this.viewer.clock.currentTime = C.JulianDate.fromDate(new Date(ms));
    const day = smooth(-6, 12, sun),
      night = 1 - smooth(-7, 3, sun),
      e = S().env,
      cl = e.simulated ? { clear: 0.12, cloudy: 0.85, fog: 0.6, rain: 1, haze: 0.35 }[e.weather] : (e.live?.cloud ?? 0) / 100;
    this.city.uniform("u_night", night);
    this.city.uniform("u_wet", (e.simulated ? e.weather === "rain" : (e.live?.rain ?? 0) > 0.1) ? 1 : 0);
    const warm = smooth(28, 2, sun) * smooth(-7, 1, sun),
      sky = [0.34 - 0.12 * night + 0.3 * warm + 0.12 * cl, 0.42 + 0.06 * warm + 0.05 * cl, 0.56 - 0.12 * warm - 0.05 * cl],
      gnd = [0.22, 0.2, 0.17],
      k = 0.13 + day * (1.5 + 0.3 * cl);
    // Models keep a reference to this array, so it is updated in place.
    const sh = this.ibl.sphericalHarmonicCoefficients,
      put = (n: number, f: (j: number) => number) => {
        sh[n].x = f(0);
        sh[n].y = f(1);
        sh[n].z = f(2);
      };
    put(0, (j) => ((sky[j] + gnd[j]) / 2) * k * 1.25);
    put(2, (j) => (sky[j] - gnd[j]) * k * 0.55);
    const L = 1 - 0.86 * smooth(0.45, 1, cl),
      light = this.viewer.scene.light as import("cesium").SunLight;
    const up = smooth(-1.5, 5, sun);
    light.intensity = 0.2 + 3.1 * L * up; // a trace of light keeps the night readable
    light.color = new C.Color(0.62 + 0.38 * up, 0.78 + 0.22 * up - 0.27 * warm, 1 - 0.5 * warm);
    this.viewer.scene.globe.vertexShadowDarkness = 1 - 0.62 * day;
    this.viewer.shadowMap.darkness = 0.36 + 0.55 * smooth(0.4, 0.95, cl);
    this.viewer.shadowMap.enabled = this.viewer.shadows && sun > -1 && cl < 0.95;
    this.viewer.scene.postProcessStages.exposure = 1.0 + night * 0.65;
    const a = this.viewer.scene.skyAtmosphere;
    if (a) a.brightnessShift = -0.25 * cl;
    if (this.atmos) {
      const f = 0.03 + 0.97 * day,
        w = warm * (1 - cl * 0.7);
      this.atmos.uniforms.u_fog = new C.Color((0.6 + 0.2 * w) * f, (0.66 - 0.06 * w) * f, (0.72 - 0.2 * w) * f);
    }
    this.render();
  }
  private applyEnv(s: State) {
    const e = s.env,
      u = this.atmos?.uniforms;
    if (!u || !this.atmos) return;
    const w = e.weather,
      vis = e.simulated
        ? {
            clear: e.visibility,
            cloudy: Math.min(e.visibility, 25),
            haze: Math.min(e.visibility, 6),
            fog: Math.min(e.visibility, 1.2),
            rain: Math.min(e.visibility, 4),
          }[w]
        : (e.live?.vis ?? 24000) / 1000;
    u.u_ext = 3 / (vis * 1000);
    u.u_cloud = e.simulated ? { clear: 0, cloudy: 0.85, fog: 1, rain: 1, haze: 0.4 }[w] : (e.live?.cloud ?? 0) / 100;
    u.u_rain = (e.simulated ? w === "rain" : (e.live?.rain ?? 0) > 0.1) ? 1 : 0;
    this.atmos.enabled = s.provider === "open" || w !== "clear";
    this.city.treeShader.setUniform("u_wind", w === "rain" ? 2.4 : 1);
    this.render();
  }
  private style: GroundStyle = "real";
  private setGround(st: GroundStyle) {
    const L = this.viewer.imageryLayers;
    if (this.ground) L.remove(this.ground);
    this.style = st;
    this.ground = L.addImageryProvider(groundProvider(this.C, this.pool, st, () => S().layers.ground || st === "network"));
    this.ground.brightness = 1.02;
    this.ground.contrast = 1;
    this.ground.saturation = 0.72;
    if (this.aerial) L.raiseToTop(this.aerial);
  }
  private applyView(s: State) {
    const C = this.C,
      g = this.viewer.scene.globe,
      open = s.provider === "open",
      vw = { real: 0, geometry: 1, confidence: 2, age: 3, terrain: 0, roads: 1, elevation: 0 }[s.view];
    this.city.uniform("u_view", vw);
    const twoD = s.compare.on && s.compare.kind === "imagery",
      build = open && s.layers.buildings && !s.layers.recon && !["terrain", "roads", "elevation"].includes(s.view),
      yr = s.region?.years;
    this.city.visible(build, open && s.layers.trees && !s.history && ["real", "confidence"].includes(s.view) && !(twoD && s.compare.change));
    this.city.uniform("u_hist", s.history ? 1 : 0);
    // Study models keep their own materials, so they only join the realistic view.
    if (!this.secondary) this.landmarks.set(open && s.layers.models && s.layers.buildings && !s.layers.recon && s.view === "real", s.history);
    if (!this.secondary) {
      // Models switched back on while standing still would otherwise wait for the next camera move.
      const c = this.cam(),
        p = this.look();
      this.landmarks.update(p[0], p[1], c.height - (heightNow(c.lon, c.lat) ?? 0));
    }
    const clampY = (y: number) => (yr ? Math.max(yr[0], Math.min(yr[yr.length - 1], y)) : 0);
    this.city.uniform("u_yearL", twoD ? clampY(s.compare.left) : s.year);
    this.city.uniform("u_yearR", twoD ? clampY(s.compare.right) : s.year);
    const st: GroundStyle = s.view === "roads" ? "network" : "real";
    if (st !== this.style) this.setGround(st);
    if (this.ground)
      this.ground.show =
        open && (s.view === "roads" || (s.layers.ground && !twoD && ["real", "geometry", "age", "confidence"].includes(s.view)));
    g.show = open;
    if (s.view === "elevation" || s.view === "terrain") {
      const contour = new C.Material({
        fabric: {
          type: "ElevationColorContour",
          materials: { ramp: { type: "ElevationRamp" }, line: { type: "ElevationContour" } },
          components: { diffuse: "line.alpha==0.0?ramp.diffuse:line.diffuse", alpha: "max(ramp.alpha,line.alpha)" },
        },
        translucent: false,
      } as never);
      const [low, top] = (this.relief = this.reliefRange()),
        span = top - low,
        sub = contour.materials as Record<string, { uniforms: Record<string, unknown> }>;
      sub.ramp.uniforms.image = ramp(s.view === "terrain");
      sub.ramp.uniforms.minimumHeight = low;
      sub.ramp.uniforms.maximumHeight = top;
      sub.line.uniforms.spacing = span > 1500 ? 100 : span > 500 ? 50 : span > 150 ? 20 : span > 40 ? 5 : 2;
      sub.line.uniforms.width = 1.2;
      sub.line.uniforms.color = C.Color.fromCssColorString(s.view === "terrain" ? "#3b4654" : "#0a1322");
      g.material = contour;
    } else g.material = undefined as never;
    this.render();
  }
  private relief: [number, number] = [0, 100];
  /** Lowest and highest terrain around the view, so that the colour ramp fits flat cities and mountains alike. */
  private reliefRange(): [number, number] {
    const p = this.look(),
      r = Math.max(2500, Math.min(60000, this.hud().agl * 3));
    let a = Infinity,
      b = -Infinity;
    for (let i = -7; i <= 7; i++)
      for (let j = -7; j <= 7; j++) {
        const h = heightNow(...offset(p, (i * r) / 7, (j * r) / 7));
        if (h !== undefined) {
          a = Math.min(a, h);
          b = Math.max(b, h);
        }
      }
    return b > a ? [Math.floor(a), Math.ceil(Math.max(b, a + 12))] : [0, 100];
  }
  private imgKey = "";
  private applyImagery(s: State) {
    const C = this.C,
      L = this.viewer.imageryLayers,
      cmp = s.compare.on && s.compare.kind === "imagery" && !this.secondary,
      a = cmp ? s.compare.left : s.imagery,
      b = cmp ? s.compare.right : 0,
      k = `${a}/${b}`;
    if (k !== this.imgKey) {
      this.imgKey = k;
      if (this.sat) L.remove(this.sat);
      if (this.satR) L.remove(this.satR);
      this.satR = undefined;
      this.sat = L.addImageryProvider(satellite(C, a), 0);
      if (b) {
        this.satR = L.addImageryProvider(satellite(C, b), 1);
        this.sat.splitDirection = C.SplitDirection.LEFT;
        this.satR.splitDirection = C.SplitDirection.RIGHT;
      }
    }
    const open = s.provider === "open",
      grade = (l?: ImageryLayer) => {
        if (!l) return;
        l.show = open && s.layers.satellite;
        l.brightness = 1.22;
        l.contrast = 1;
        l.saturation = 0.84;
        l.gamma = 1.0;
      };
    grade(this.sat);
    grade(this.satR);
    this.viewer.scene.splitPosition = s.compare.split;
    this.city.uniform("u_splitPx", s.compare.split * this.viewer.scene.drawingBufferWidth);
    if (s.layers.settlement && !this.wsf) {
      this.wsf = L.addImageryProvider(settlement(C));
      this.wsf.alpha = 0.7;
      let told = false;
      this.wsf.imageryProvider.errorEvent.addEventListener(() => {
        if (!told) {
          told = true;
          S().say("The DLR settlement service is not answering for some tiles. Try again shortly.");
        }
      });
    } else if (!s.layers.settlement && this.wsf) {
      L.remove(this.wsf);
      this.wsf = undefined;
    }
    if (s.layers.recon !== !!this.recon && !this.secondary) {
      if (this.recon) {
        this.viewer.scene.primitives.remove(this.recon);
        this.recon = undefined;
      } else if (!this.reconBusy) {
        this.reconBusy = true;
        void C.Cesium3DTileset.fromUrl("/world/data/semarang/reconstruction/tileset.json", { maximumScreenSpaceError: 8 })
          .then((t) => {
            if (S().layers.recon) this.recon = this.viewer.scene.primitives.add(t);
            else t.destroy();
          })
          .catch(() => {
            S().say("The reconstruction could not be loaded.");
            S().patch("layers", { recon: false });
          })
          .finally(() => {
            this.reconBusy = false;
            this.render();
          });
      }
    }
    if (this.aerialAt !== (s.layers.aerial ?? "")) {
      this.aerialAt = s.layers.aerial ?? "";
      if (this.aerial) L.remove(this.aerial);
      this.aerial = undefined;
      const im = s.aerials.find((x) => x.id === s.layers.aerial);
      if (im) this.showAerial(im);
    }
    this.render();
  }
  private showAerial(im: AerialImage) {
    const C = this.C,
      b = im.bbox;
    this.aerial = this.viewer.imageryLayers.addImageryProvider(
      new C.UrlTemplateImageryProvider({
        url: im.tiles,
        rectangle: C.Rectangle.fromDegrees(...b),
        maximumLevel: 21,
        credit: new C.Credit(`${im.title}, ${im.provider} via OpenAerialMap, ${im.license}`, false),
      }),
    );
  }

  // ---- photorealistic tiles -------------------------------------------------------------------------------------
  private async setProvider(p: State["provider"]) {
    const C = this.C,
      v = this.viewer,
      st = S();
    if (this.google) {
      v.scene.primitives.remove(this.google);
      this.google = undefined;
    }
    this.city.clear();
    this.focus(true);
    if (p === "open") {
      st.patch("coverage", { photoreal: "off" });
      return;
    }
    const lim = Number(process.env.NEXT_PUBLIC_GOOGLE_DAILY_SESSION_LIMIT || 20);
    if (!st.googleKey) {
      st.set({ provider: "open" });
      st.say("Photorealistic mode needs a Google Map Tiles API key. Add one in Settings.");
      return;
    }
    if (st.usage.sessions >= lim) {
      st.set({ provider: "open" });
      st.say(`Daily limit of ${lim} photorealistic sessions reached. Staying in open-data mode.`);
      return;
    }
    st.patch("coverage", { photoreal: "loading" });
    st.patch("usage", { sessions: st.usage.sessions + 1 });
    try {
      const t = await C.createGooglePhotorealistic3DTileset(
        { key: st.googleKey, onlyUsingWithGoogleGeocoder: true } as never,
        {
          maximumScreenSpaceError: { low: 28, medium: 20, high: 14, ultra: 10 }[S().effective],
          cacheBytes: 384 * 1048576,
          showCreditsOnScreen: true,
        } as never,
      );
      if (S().provider !== "google") {
        t.destroy();
        return;
      }
      this.google = v.scene.primitives.add(t) as Cesium3DTileset;
      let n = 0,
        fine = Infinity;
      t.tileLoad.addEventListener((tile: { geometricError: number }) => {
        n++;
        fine = Math.min(fine, tile.geometricError || Infinity);
        if (n % 20 === 0) S().patch("usage", { requests: S().usage.requests + 20 });
      });
      t.tileFailed.addEventListener(() => {
        if (!n) {
          S().patch("coverage", { photoreal: "failed" });
          S().set({ provider: "open" });
          S().say("Google refused the 3D tiles request. Check the key, billing and referrer limits. Back in open-data mode.");
        }
      });
      t.initialTilesLoaded.addEventListener(() => S().patch("coverage", { photoreal: "loading" }));
      t.allTilesLoaded.addEventListener(() => {
        const agl = this.hud().agl;
        if (agl < 4000) S().patch("coverage", { photoreal: fine < 12 ? "detailed" : "coarse" });
      });
    } catch (e) {
      S().patch("coverage", { photoreal: "failed" });
      S().set({ provider: "open" });
      S().say(`Photorealistic tiles are unavailable (${(e as Error).message?.slice(0, 80) || "request failed"}). Showing open data.`);
    }
  }
  get photoreal() {
    return !!this.google;
  }

  // ---- camera ---------------------------------------------------------------------------------------------------
  cam(): CamState {
    const c = this.viewer.camera,
      p = c.positionCartographic;
    return { lon: p.longitude / DEG, lat: p.latitude / DEG, height: p.height, heading: c.heading / DEG, pitch: c.pitch / DEG };
  }
  groundAt(lon: number, lat: number): number {
    const C = this.C,
      c = C.Cartographic.fromDegrees(lon, lat);
    if (this.google) {
      const h = this.viewer.scene.sampleHeightSupported ? this.viewer.scene.sampleHeight(c) : undefined;
      return h ?? 0;
    }
    return this.viewer.scene.globe.getHeight(c) ?? heightNow(lon, lat) ?? 0;
  }
  /** Ground point at the middle of the view, or below the camera when looking at the sky. */
  look(): [number, number] {
    const c = this.cam(),
      g = Math.max(2, c.height - (heightNow(c.lon, c.lat) ?? 0));
    if (c.height > 3e5 || c.pitch > -4) return [c.lon, c.lat];
    const d = Math.min(g / Math.tan(-c.pitch * DEG), Math.max(g * 2.5, 500));
    return offset([c.lon, c.lat], Math.sin(c.heading * DEG) * d, Math.cos(c.heading * DEG) * d);
  }
  private focusT = 0;
  focus(force = false) {
    const n = performance.now();
    if (!force && n - this.focusT < 260) return;
    this.focusT = n;
    this.shadowReach();
    const c = this.cam(),
      p = this.look(),
      agl = c.height - (heightNow(c.lon, c.lat) ?? 0),
      k = agl < 60 ? 0.35 : 0.6,
      q: [number, number] = [c.lon + (p[0] - c.lon) * k, c.lat + (p[1] - c.lat) * k];
    if (S().provider === "open") {
      this.city.update(q[0], q[1], agl, force);
      if (!this.secondary) this.landmarks.update(q[0], q[1], agl);
    }
  }
  halt() {
    this.viewer.camera.cancelFlight();
    this.ctl?.stop();
    this.ctl = null;
  }

  async flyTo(t: Target, opts: { duration?: number; range?: number; pitch?: number; heading?: number } = {}): Promise<void> {
    const C = this.C,
      v = this.viewer;
    this.halt();
    const id = ++this.flight;
    if (["street", "vehicle"].includes(S().mode)) S().set({ mode: "drone" });
    if (t.view) return this.flyCam(t.view, opts.duration);
    const h = this.google ? 60 : await heightAt(t.lon, t.lat).catch(() => 0);
    if (id !== this.flight) return;
    /* a newer flight took over */ let range = opts.range ?? 900;
    if (!opts.range && t.bbox)
      range = Math.max(
        420,
        Math.min(4e6, Math.max(geodesic([t.bbox[0], t.lat], [t.bbox[2], t.lat]), geodesic([t.lon, t.bbox[1]], [t.lon, t.bbox[3]])) * 1.15),
      );
    if (range > 2.5e4) range *= 1.2;
    else if (range > 3000 && range < 25000) range = Math.min(range, 5200);
    const pitch = opts.pitch ?? (range > 2.5e4 ? -65 : -33),
      o = new C.HeadingPitchRange((opts.heading ?? 12) * DEG, pitch * DEG, range),
      d = geodesic([this.cam().lon, this.cam().lat], [t.lon, t.lat]);
    return new Promise((ok) =>
      v.camera.flyToBoundingSphere(new C.BoundingSphere(C.Cartesian3.fromDegrees(t.lon, t.lat, h), 1), {
        offset: o,
        duration: opts.duration ?? (d > 1e6 ? 4.2 : d > 2e4 ? 3 : 1.8),
        complete: () => {
          this.focus(true);
          ok();
        },
        cancel: () => ok(),
      }),
    );
  }
  /** Places the globe beside the opening text. */
  private stage() {
    const c = this.viewer.camera;
    if (this.el.clientWidth > 760) c.lookLeft(0.21);
    else {
      c.moveBackward(1.1e7);
      c.lookDown(0.13);
    }
    this.render();
  }
  private flight = 0;
  flyCam(c: CamState, duration = 2.4): Promise<void> {
    const C = this.C;
    this.halt();
    this.flight++;
    return new Promise((ok) =>
      this.viewer.camera.flyTo({
        destination: C.Cartesian3.fromDegrees(c.lon, c.lat, c.height),
        orientation: { heading: c.heading * DEG, pitch: c.pitch * DEG, roll: 0 },
        duration,
        complete: () => {
          this.focus(true);
          ok();
        },
        cancel: () => ok(),
      }),
    );
  }
  setCam(c: CamState) {
    const C = this.C;
    this.viewer.camera.setView({
      destination: C.Cartesian3.fromDegrees(c.lon, c.lat, c.height),
      orientation: { heading: c.heading * DEG, pitch: c.pitch * DEG, roll: 0 },
    });
  }
  north() {
    const c = this.cam(),
      p = this.look(),
      r = geodesic([c.lon, c.lat], p);
    if (this.ctl) return;
    if (c.height > 5e5 || r < 1) {
      void this.flyCam({ ...c, heading: 0 }, 0.8);
      return;
    }
    void this.flyCam({ ...c, lon: p[0], lat: p[1] - r / 110574, heading: 0 }, 0.8);
  }
  zoom(k: number) {
    const c = this.viewer.camera,
      a = Math.max(8, this.hud().agl);
    if (k > 0) c.zoomIn(a * 0.4);
    else c.zoomOut(a * 0.55);
    this.render();
    this.focus(true);
  }
  tilt(d: number) {
    const c = this.cam(),
      p = this.look(),
      C = this.C,
      h = heightNow(p[0], p[1]) ?? 0,
      t = C.Cartesian3.fromDegrees(p[0], p[1], h),
      r = C.Cartesian3.distance(t, this.viewer.camera.positionWC);
    this.viewer.camera.lookAt(t, new C.HeadingPitchRange(c.heading * DEG, Math.max(-89, Math.min(-6, c.pitch + d)) * DEG, r));
    this.viewer.camera.lookAtTransform(C.Matrix4.IDENTITY);
    this.render();
  }
  overview() {
    this.halt();
    const c = this.look();
    this.viewer.camera.flyTo({ destination: this.C.Cartesian3.fromDegrees(c[0], c[1], 1.75e7), duration: 3 });
  }

  // ---- modes ----------------------------------------------------------------------------------------------------
  private setMode(m: State["mode"], from: State["mode"]) {
    if (["street", "vehicle", "cinematic"].includes(from)) this.halt();
    const ssc = this.viewer.scene.screenSpaceCameraController;
    ssc.enableInputs = !["street", "vehicle"].includes(m);
    const st = S(),
      agl = this.hud().agl;
    if (m === "globe" && agl < 1.5e6) this.overview();
    if (m === "drone" || m === "landmark") {
      if (agl > 30000) {
        const p = this.look();
        void this.flyTo({ name: "", lon: p[0], lat: p[1], source: "" }, { range: 1600 });
      } else if (agl < 40) {
        const c = this.cam();
        void this.flyTo({ name: "", lon: c.lon, lat: c.lat, source: "" }, { range: 420, heading: c.heading });
      }
    }
    if (m === "street" || m === "vehicle") st.set({ inspect: null });
    if (m === "street") {
      if (agl > 30000) {
        st.say("Fly to a place first, then step down to street level.");
        st.set({ mode: from });
        return;
      }
      void this.walk.start();
    }
    if (m === "vehicle") {
      if (agl > 30000) {
        st.say("Fly to a place first, then get on the road.");
        st.set({ mode: from });
        return;
      }
      void this.drive.start();
    }
    if (m === "cinematic") st.set({ panel: "cinema" });
  }
  private kd = (e: KeyboardEvent) => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (["w", "a", "s", "d", "q", "e", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"].includes(k)) {
      this.keys.add(k);
      if (k.startsWith("arrow")) e.preventDefault();
      this.render();
    }
    if (k === "escape") {
      if (S().tool) this.measure.escape();
      else if (this.cinema.playing) this.cinema.stop();
      else if (S().mode === "street" && !document.pointerLockElement) S().set({ mode: "drone" });
    }
  };
  private ku = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase());
  };
  private kb = () => this.keys.clear();
  private input() {
    const C = this.C,
      h = this.viewer.screenSpaceEventHandler;
    window.addEventListener("keydown", this.kd);
    window.addEventListener("keyup", this.ku);
    window.addEventListener("blur", this.kb);
    h.setInputAction((e: { position: import("cesium").Cartesian2 }) => {
      if (this.walk.active && this.walk.click()) return;
      const p = this.pick(e.position);
      if (S().tool) {
        this.measure.click(p);
        return;
      }
      if (this.drive.active) return;
      if (p) void import("./inspect").then((m) => m.inspect(this, p, this.viewer.scene.pick(e.position)?.id));
      else S().set({ inspect: null });
    }, C.ScreenSpaceEventType.LEFT_CLICK);
    h.setInputAction((e: { endPosition: import("cesium").Cartesian2 }) => {
      if (S().tool) this.measure.move(this.pick(e.endPosition));
    }, C.ScreenSpaceEventType.MOUSE_MOVE);
    h.setInputAction(() => this.measure.finish(), C.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
  }
  pick(p: import("cesium").Cartesian2): Cartesian3 | null {
    const s = this.viewer.scene;
    let q: Cartesian3 | undefined;
    if (s.pickPositionSupported) q = s.pickPosition(p);
    if (!q || !Number.isFinite(q.x)) {
      const r = this.viewer.camera.getPickRay(p);
      q = r ? s.globe.pick(r, s) : undefined;
    }
    return q ?? null;
  }
  carto(p: Cartesian3) {
    const c = this.C.Cartographic.fromCartesian(p);
    return { lon: c.longitude / DEG, lat: c.latitude / DEG, height: c.height };
  }

  /** Drone keys: WASD to move, Q/E for altitude. Speed scales with height. */
  private fly(dt: number): boolean {
    const k = this.keys,
      f = (k.has("w") || k.has("arrowup") ? 1 : 0) - (k.has("s") || k.has("arrowdown") ? 1 : 0) - this.stick.y,
      r = (k.has("d") ? 1 : 0) - (k.has("a") ? 1 : 0) + this.stick.x,
      u = (k.has("e") ? 1 : 0) - (k.has("q") ? 1 : 0),
      t = (k.has("arrowright") ? 1 : 0) - (k.has("arrowleft") ? 1 : 0);
    if (!f && !r && !u && !t) return false;
    const c = this.cam(),
      g = this.groundAt(c.lon, c.lat),
      agl = Math.max(3, c.height - g),
      v = Math.min(9000, Math.max(9, agl * 0.75)) * (k.has("shift") ? 3 : 1) * dt,
      h = c.heading * DEG,
      n = offset([c.lon, c.lat], (Math.sin(h) * f + Math.cos(h) * r) * v, (Math.cos(h) * f - Math.sin(h) * r) * v),
      ng = this.groundAt(...n);
    this.setCam({
      ...c,
      lon: n[0],
      lat: n[1],
      height: Math.max(ng + 3, c.height + (ng - g) * (agl < 200 ? 0.6 : 0) + u * v * 0.6),
      heading: c.heading + t * 55 * dt,
    });
    return true;
  }
  private pump() {
    const now = performance.now(),
      dt = Math.min(0.08, (now - this.last) / 1000);
    this.last = now;
    if (this.secondary) return;
    if (this.peer && now - this.peerAt > 300) {
      this.peerAt = now;
      this.syncPeer();
    }
    let live = false;
    if (this.ctl) live = this.ctl.frame(dt);
    else if (["drone", "landmark", "globe"].includes(S().mode)) live = this.fly(dt);
    if (S().playing) {
      S().set({ date: S().date + dt * 1000 * 1800 });
      live = true;
    }
    if (this.atmos?.enabled && this.atmos.uniforms.u_rain) live = true;
    if (this.landmarks.pending) live = true;
    if (live) this.render();
    if (this.focusDue()) {
      this.focus(true);
      if (["elevation", "terrain"].includes(S().view)) {
        const r = this.reliefRange(),
          q = this.relief,
          d = q[1] - q[0];
        if (Math.abs(r[0] - q[0]) + Math.abs(r[1] - q[1]) > d * 0.25) this.applyView(S());
      }
    }
  }
  private lastFocus = "";
  private focusChk = 0;
  private focusDue() {
    const n = performance.now();
    if (n - this.focusChk < 400) return false;
    this.focusChk = n;
    const c = this.cam(),
      k = `${c.lon.toFixed(4)}/${c.lat.toFixed(4)}/${c.height.toFixed(0)}`;
    if (k === this.lastFocus) return false;
    this.lastFocus = k;
    if (Math.abs(c.lon - this.sunLon) > 0.6) {
      this.sunLon = c.lon;
      this.applyTime(S().date);
    }
    return true;
  }
  private sunLon = 999;
  private peerAt = 0;

  hud() {
    const c = this.cam(),
      g = (this.ctl ? this.groundAt(c.lon, c.lat) : heightNow(c.lon, c.lat)) ?? 0;
    return { lon: c.lon, lat: c.lat, alt: c.height, ground: g, agl: c.height - g, heading: c.heading, pitch: c.pitch };
  }
  private tick() {
    const now = performance.now();
    this.frames++;
    if (this.atmos) {
      this.atmos.uniforms.u_t = now / 1000;
      this.atmos.uniforms.u_agl = this.cam().height;
    }
    if (this.secondary) return;
    if (this.peer) this.syncPeer();
    let fps = S().hud.fps;
    if (now - this.fpsAt > 1000) {
      const f = (this.frames * 1000) / (now - this.fpsAt),
        moving = !!this.ctl || this.keys.size > 0;
      if (moving || this.frames > 8) fps = Math.round(f);
      if (S().quality === "auto" && moving) this.adapt(f);
      this.frames = 0;
      this.fpsAt = now;
    }
    if (now - this.hudAt > 160) {
      this.hudAt = now;
      const speed = this.ctl === this.walk ? this.walk.v : this.ctl === this.drive ? this.drive.v : 0,
        street = this.ctl === this.drive ? this.drive.street : this.ctl === this.walk ? this.walk.street : "";
      S().set({ hud: { ...this.hud(), fps, speed, street } });
    }
  }
  /** Automatic quality: step down quickly when slow, up slowly when there is headroom. */
  private adapt(f: number) {
    const i = ORDER.indexOf(S().effective);
    if (f < 24) {
      this.fast = 0;
      if (++this.slow >= 3 && i > 0) {
        this.slow = 0;
        this.setQuality(ORDER[i - 1]);
      }
    } else if (f > 55) {
      this.slow = 0;
      if (++this.fast >= 12 && i < 2) {
        this.fast = 0;
        this.setQuality(ORDER[i + 1]);
      }
    } else {
      this.slow = 0;
      this.fast = 0;
    }
  }
  private syncPeer() {
    const p = this.peer!,
      a = this.look(),
      c = this.cam(),
      t = p.anchor;
    if (!t || !p.viewer) return;
    const base = this.home ?? (this.home = a),
      dx = (c.lon - base[0]) * Math.cos(base[1] * DEG),
      dy = c.lat - base[1];
    p.setCam({
      lon: t.lon + dx / Math.cos(t.lat * DEG),
      lat: t.lat + dy,
      height: (heightNow(t.lon, t.lat) ?? 0) + (c.height - (heightNow(base[0], base[1]) ?? 0)),
      heading: c.heading,
      pitch: c.pitch,
    });
    p.focus();
    p.render();
  }
  /** Place shown by the second view, and the point the first view started from. */
  anchor: Target | null = null;
  home: [number, number] | null = null;

  setStick(x: number, y: number) {
    this.stick = { x, y };
    this.render();
  }
  compareWith(t: Target) {
    this.anchor = t;
    this.home = this.look();
  }

  private covT = 0;
  private coverage() {
    if (this.secondary) return;
    clearTimeout(this.covT);
    this.covT = window.setTimeout(() => {
      const s = this.city.stats,
        bad = this.city.failures > 0 && s.n === 0;
      S().patch("coverage", {
        status: !s.total ? "idle" : bad ? "failed" : s.ready < s.total ? "checking" : "ready",
        buildings: s.n,
        origin: s.origin,
        release: s.release,
        heightKnown: s.known,
        heightEstimated: s.est,
        trees: s.basis,
        note: bad ? `Vector tiles could not be loaded: ${this.city.lastError}` : "",
      });
    }, 200);
  }

  // ---- overlays -------------------------------------------------------------------------------------------------
  select(h: Hit | null) {
    const C = this.C,
      e = this.viewer.entities;
    if (this.selection) e.remove(this.selection);
    this.selection = undefined;
    if (h)
      this.selection = e.add({
        polygon: {
          hierarchy: C.Cartesian3.fromDegreesArray([...h.ring]),
          height: h.base - 1,
          extrudedHeight: h.base + h.h + 0.4,
          material: C.Color.fromCssColorString("#79CFFF").withAlpha(0.26),
          outline: true,
          outlineColor: C.Color.fromCssColorString("#cdeeff"),
        },
      });
    this.render();
  }
  /** Markers for the dated records that existed, or may have existed, in a historical year. */
  private drawRecords(year: number) {
    const C = this.C,
      e = this.viewer.entities;
    this.records.forEach((m) => e.remove(m));
    this.records = [];
    // The markers belong to the open-data map; they are not drawn over another provider’s tiles.
    if (year && S().provider === "open")
      for (const r of recordsAt(year)) {
        const sure = r.presence === "present",
          colour = C.Color.fromCssColorString(r.lost ? "#ff7a59" : "#ffd27a").withAlpha(sure ? 1 : 0.55);
        this.records.push(
          e.add({
            position: C.Cartesian3.fromDegrees(r.lon, r.lat),
            point: {
              pixelSize: sure ? 12 : 9,
              color: colour,
              outlineColor: C.Color.fromCssColorString("#080C14"),
              outlineWidth: 2,
              heightReference: C.HeightReference.CLAMP_TO_GROUND,
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
            },
            label: {
              text: sure ? r.name : `${r.name} ?`,
              font: "600 13px system-ui, sans-serif",
              fillColor: C.Color.WHITE,
              outlineColor: C.Color.fromCssColorString("#080C14"),
              outlineWidth: 4,
              style: C.LabelStyle.FILL_AND_OUTLINE,
              pixelOffset: new C.Cartesian2(0, -18),
              heightReference: C.HeightReference.CLAMP_TO_GROUND,
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
              distanceDisplayCondition: new C.DistanceDisplayCondition(0, 6000),
            },
          }),
        );
        if (r.ring)
          this.records.push(
            e.add({
              polyline: { positions: C.Cartesian3.fromDegreesArray(r.ring), width: 3, material: colour, clampToGround: true },
            }),
          );
      }
    this.render();
  }

  private drawNotes(s: State) {
    const C = this.C,
      e = this.viewer.entities;
    this.marks.forEach((m) => e.remove(m));
    this.marks = [];
    if (s.layers.notes)
      for (const n of s.notes)
        this.marks.push(
          e.add({
            position: C.Cartesian3.fromDegrees(n.lon, n.lat, n.height + 0.3),
            point: {
              pixelSize: 11,
              color: C.Color.fromCssColorString("#ffb454"),
              outlineColor: C.Color.fromCssColorString("#080C14"),
              outlineWidth: 2,
              disableDepthTestDistance: 400,
            },
            label: {
              text: n.text.length > 42 ? n.text.slice(0, 40) + "…" : n.text,
              font: "600 13px Inter, sans-serif",
              fillColor: C.Color.WHITE,
              showBackground: true,
              backgroundColor: C.Color.fromCssColorString("#080C14").withAlpha(0.82),
              backgroundPadding: new C.Cartesian2(9, 6),
              pixelOffset: new C.Cartesian2(0, -24),
              distanceDisplayCondition: new C.DistanceDisplayCondition(0, 6000),
              disableDepthTestDistance: 400,
            },
          }),
        );
    this.render();
  }
  labels(items: { name: string; lon: number; lat: number; major?: boolean }[]) {
    const C = this.C,
      id = "labels",
      ds = this.viewer.dataSources.getByName(id)[0] ?? new C.CustomDataSource(id);
    if (!this.viewer.dataSources.contains(ds)) void this.viewer.dataSources.add(ds);
    ds.entities.removeAll();
    ds.show = S().layers.labels;
    for (const i of items) {
      const h = (heightNow(i.lon, i.lat) ?? 0) + 34;
      ds.entities.add({
        position: C.Cartesian3.fromDegrees(i.lon, i.lat, h),
        label: {
          text: i.name,
          font: `${i.major ? 650 : 550} ${i.major ? 14 : 12}px Inter, sans-serif`,
          style: C.LabelStyle.FILL_AND_OUTLINE,
          fillColor: C.Color.fromCssColorString("#F5F8FF"),
          outlineColor: C.Color.fromCssColorString("#080C14").withAlpha(0.85),
          outlineWidth: 4,
          scaleByDistance: new C.NearFarScalar(400, 1, 6000, 0.72),
          translucencyByDistance: new C.NearFarScalar(3500, 1, i.major ? 14000 : 5200, 0),
          disableDepthTestDistance: 1e6,
        },
      });
    }
    this.render();
  }
  showLabels(v: boolean) {
    const d = this.viewer.dataSources.getByName("labels")[0];
    if (d) d.show = v;
    this.render();
  }

  async screenshot(): Promise<Blob> {
    const v = this.viewer;
    v.render();
    const src = v.scene.canvas,
      c = document.createElement("canvas");
    c.width = src.width;
    c.height = src.height;
    const g = c.getContext("2d")!;
    g.drawImage(src, 0, 0);
    const k = Math.max(1, c.width / 1400),
      cr = [...new Set(this.credits())].join("  ·  "),
      s = S(),
      env = s.env.simulated ? "Simulated light and weather" : "Model weather from Open-Meteo",
      h = this.hud(),
      l1 = `REALWORLD 3D   ${h.lat.toFixed(5)}, ${h.lon.toFixed(5)}   ${env}`;
    g.font = `${11 * k}px Inter, sans-serif`;
    const lines = wrap(g, cr, c.width - 32 * k),
      H = (lines.length + 1) * 16 * k + 18 * k;
    g.fillStyle = "rgba(8,12,20,.72)";
    g.fillRect(0, c.height - H, c.width, H);
    g.fillStyle = "#F5F8FF";
    g.font = `600 ${12 * k}px Inter, sans-serif`;
    g.fillText(l1, 16 * k, c.height - H + 20 * k);
    g.font = `${11 * k}px Inter, sans-serif`;
    g.fillStyle = "#b9c6da";
    lines.forEach((t, i) => g.fillText(t, 16 * k, c.height - H + (37 + i * 16) * k));
    return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("Screenshot failed"))), "image/png"));
  }
  credits(): string[] {
    const strip = (h: string) => h.replace(/<[^>]+>/g, "");
    const o: string[] = [];
    if (this.google) {
      o.push("Google");
      document.querySelectorAll("#credits a, #credits span").forEach((e) => {
        const t = e.textContent?.trim();
        if (t && t.length > 2) o.push(t);
      });
      return o;
    }
    const L = this.viewer.imageryLayers;
    for (let i = 0; i < L.length; i++) {
      const l = L.get(i);
      if (l.show && l.imageryProvider?.credit) o.push(strip(l.imageryProvider.credit.html));
    }
    o.push(strip(this.viewer.terrainProvider.credit.html));
    if (S().region && S().coverage.origin === "snapshot")
      o.push("Building heights: Google Open Buildings 2.5D Temporal, CC BY 4.0", "Trees: Meta/WRI Canopy Height, CC BY 4.0");
    return o;
  }
}

/** The default bias leaves acne on tall, thin walls at city scale. */
function tuneShadows(m: unknown) {
  const b = (m as { _primitiveBias?: Record<string, number | boolean> })._primitiveBias;
  if (b) {
    b.depthBias = 1.2e-4;
    b.normalOffsetScale = 1.6;
    b.polygonOffsetFactor = 2.2;
    b.polygonOffsetUnits = 8;
  }
  const t = (m as { _terrainBias?: Record<string, number | boolean> })._terrainBias;
  if (t) {
    t.depthBias = 9e-4;
    t.normalShadingSmooth = 0.6;
  }
}
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function wrap(g: CanvasRenderingContext2D, t: string, w: number) {
  const o: string[] = [];
  let l = "";
  for (const p of t.split(" ")) {
    if (g.measureText(l + p).width > w && l) {
      o.push(l);
      l = "";
    }
    l += p + " ";
  }
  o.push(l);
  return o;
}
function ramp(gray: boolean) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 1;
  const g = c.getContext("2d")!,
    r = g.createLinearGradient(0, 0, 256, 0);
  (gray
    ? [
        [0, "#5d6875"],
        [0.4, "#8a949f"],
        [1, "#e3e8ee"],
      ]
    : [
        [0, "#0f3554"],
        [0.02, "#1c6f86"],
        [0.12, "#3f9a7f"],
        [0.3, "#9dbb6b"],
        [0.55, "#e0c36a"],
        [0.8, "#c97f4e"],
        [1, "#f3ece4"],
      ]
  ).forEach(([p, k]) => r.addColorStop(p as number, k as string));
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 1);
  return c;
}

let cfgP: Promise<CityConfig> | null = null;
export const loadConfig = () =>
  (cfgP ??= (async () => {
    const origin = location.origin,
      get = async <T>(u: string): Promise<T | null> => {
        try {
          const r = await fetch(u);
          return r.ok ? ((await r.json()) as T) : null;
        } catch {
          return null;
        }
      };
    const [idx, cat] = await Promise.all([
      get<{ regions: string[] }>("/world/data/index.json"),
      get<{ latest?: string; links?: { title?: string; latest?: boolean; href: string }[] }>("https://stac.overturemaps.org/catalog.json"),
    ]);
    const regions = (await Promise.all((idx?.regions ?? []).map((r) => get<RegionMeta>(`/world/data/${r}/region.json`)))).filter(
      (r): r is RegionMeta => !!r,
    );
    return { regions, release: cat?.latest ?? null, origin };
  })());
