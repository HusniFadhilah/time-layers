/** Runs the four scenarios off the main thread so sliders stay responsive. */
import { runScenario, type Grid, type Points, type ScenarioParams, type ScenarioResult } from "./scenario";

export interface WorkerRequest { n: number; grid: Grid; points: Points; params: ScenarioParams[] }
export interface WorkerResponse { n: number; results: Record<string, ScenarioResult> }

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { n, grid, points, params } = e.data;
  self.postMessage({ n, results: Object.fromEntries(params.map((p) => [p.id, runScenario(grid, points, p)])) } satisfies WorkerResponse);
};
