import samples from "./data/ansur2.json";
import type { Body } from "./types";

export const anthropometrySources = [
  { title: "ANSUR II 原始資料與量測報告（Penn State OPEN Design Lab）", url: "https://www.openlab.psu.edu/datasets/ansur2/" },
  { title: "美國陸軍：2012 人體尺寸調查公開說明", url: "https://www.army.mil/article/188601/for_good_measure_natick_releases_raw_data_from_army_wide_anthropometric_survey" },
  { title: "ANSUR II Methods and Summary Statistics, NATICK/TR-15/007", url: "https://tools.openlab.psu.edu/publicData/ANSURII-TR15-007.pdf" },
];
export const measurementKeys = ["shoulder", "chest", "arm", "torso"] as const;
export type MeasurementKey = typeof measurementKeys[number];
const valid = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;
const round = (value: number) => Math.round(value * 10) / 10;
const cache = new Map<string, ReturnType<typeof cohortFor>>();

function cohortFor(height: number, weight: number) {
  const sorted = samples.map((row, index) => ({ row, index, distance: ((row[0] - height) / 4) ** 2 + ((row[1] - weight) / 5) ** 2 }))
    .sort((a, b) => a.distance - b.distance || a.index - b.index);
  const local = sorted.filter(({ row }) => Math.abs(row[0] - height) <= 4 && Math.abs(row[1] - weight) <= 5);
  const cohort = local.length >= 20 ? local : sorted.slice(0, 40);
  const weights = cohort.map(item => 1 / (1 + item.distance));
  const total = weights.reduce((sum, value) => sum + value, 0);
  const mean = (column: number) => round(cohort.reduce((sum, item, index) => sum + item.row[column] * weights[index], 0) / total);
  return {
    values: { shoulder: mean(2), chest: mean(3), arm: mean(4), torso: mean(5) },
    count: cohort.length,
    heightRange: [Math.min(...cohort.map(item => item.row[0])), Math.max(...cohort.map(item => item.row[0]))],
    weightRange: [Math.min(...cohort.map(item => item.row[1])), Math.max(...cohort.map(item => item.row[1]))],
    nearestFallback: local.length < 20,
    outOfRange: sorted[0].distance > 4,
  };
}

export function estimateBody(body: Body | null) {
  const reference = !body || !valid(body.height) || !valid(body.weight);
  const height = reference ? 165 : body.height;
  const weight = reference ? 58 : body.weight;
  const key = `${height}:${weight}`;
  let cohort = cache.get(key);
  if (!cohort) {
    cohort = cohortFor(height, weight);
    if (cache.size >= 64) cache.delete(cache.keys().next().value!);
    cache.set(key, cohort);
  }
  const measurements = {} as Record<MeasurementKey, number>;
  const sources = {} as Record<MeasurementKey, "provided" | "estimated">;
  for (const metric of measurementKeys) {
    measurements[metric] = valid(body?.[metric]) ? body[metric]! : cohort.values[metric];
    sources[metric] = valid(body?.[metric]) ? "provided" : "estimated";
  }
  return { measurements, sources, cohort, height, weight, reference, hasEstimates: measurementKeys.some(metric => sources[metric] === "estimated") };
}
