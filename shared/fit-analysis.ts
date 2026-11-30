import type { Body, Fit, Product } from "./types";
import { normalizeFit } from "./types";
import { estimateBody, type MeasurementKey } from "./body-estimation";

export type FitScore = -2 | -1 | 0 | 1 | 2;
export interface FitMetric {
  key: string;
  label: string;
  score: FitScore | null;
  position: number;
  description: string;
  levels: readonly string[];
  estimated: boolean;
  reason: string;
}
const tightness = ["偏緊", "稍緊", "剛剛好", "稍鬆", "偏鬆"] as const;
const breadth = ["偏窄", "稍窄", "剛好", "稍寬", "偏寬"] as const;
const length = ["偏短", "稍短", "剛好", "稍長", "偏長"] as const;
const ease: Record<Fit, number> = { 緊身: 4, 合身: 10, 微寬鬆: 16, Oversized: 24 };
const shoulderEase: Record<Fit, number> = { 緊身: 0, 合身: 1, 微寬鬆: 3, Oversized: 6 };
const lengthEase: Record<Fit, number> = { 緊身: -1, 合身: 0, 微寬鬆: 2, Oversized: 4 };
const r = (value: number) => Math.round(value * 10) / 10;
const n = (value: number) => value > 0 ? `+${r(value)}` : `${r(value)}`;

export function analyzeFit(product: Product, sizeLabel: string, savedPreference: Fit | "貼身" = "合身", body: Body | null = null) {
  const preference = normalizeFit(savedPreference);
  const size = product.sizes.find(item => item.label === sizeLabel);
  const human = estimateBody(body);
  const actual = human.measurements;
  const supported = ["上衣", "外套", "針織"].includes(product.category);
  const chestTarget = actual.chest + ease[preference] + (product.fit_ease_adjustment || 0);
  const shoulderTarget = actual.shoulder + shoulderEase[preference] + (product.shoulder_style === "drop" ? 4 : 0);
  const short = product.sleeve_type === "short";
  const sleeveTarget = short ? actual.arm * 0.36 : actual.arm;
  const lengthAddition = product.length_style === "cropped" ? 12 : product.length_style === "long" ? 26 : 20;
  const lengthTarget = actual.torso + lengthAddition + lengthEase[preference];
  const drop = size?.shoulder ? (size.shoulder - actual.shoulder) / 2 : 0;
  const chestDifference = size && supported ? size.chest - chestTarget : null;
  const shoulderDifference = size?.shoulder && supported ? size.shoulder - shoulderTarget : null;
  // A dropped shoulder shifts the sleeve's starting point. Compare the resulting wrist reach.
  const sleeveDifference = size?.sleeve && supported ? size.sleeve + drop - sleeveTarget : null;
  const lengthDifference = size && supported ? size.length - lengthTarget : null;
  const chestRaw = chestDifference === null ? null : chestDifference / 6;
  const shoulderRaw = shoulderDifference === null ? null : shoulderDifference / 2.5;
  const shapeRaw = chestRaw === null ? null : chestRaw * 0.75 + (shoulderRaw ?? chestRaw) * 0.25;
  const source = (keys: MeasurementKey[]) => keys.map(key => human.sources[key] === "provided" ? "實際填寫" : "依身高體重估算").filter((value, index, all) => all.indexOf(value) === index).join("＋");
  function metric(key: string, label: string, raw: number | null, levels: readonly string[], keys: MeasurementKey[], reason: string): FitMetric {
    const score = raw === null ? null : Math.max(-2, Math.min(2, Math.round(raw))) as FitScore;
    return { key, label, score, position: score === null ? 50 : (score + 2) * 25,
      description: score === null ? "尚無尺寸資料" : levels[score + 2], levels,
      estimated: keys.some(item => human.sources[item] === "estimated"),
      reason: `${reason}${raw === null ? "" : `；身形來源：${source(keys)}。`}` };
  }
  const metrics = [
    metric("silhouette", "版型", shapeRaw, tightness, ["chest", "shoulder"], size ? `${size.label} 號依胸圍鬆量與肩寬綜合比較（75%／25%）；商品標示${product.fit}，比較偏好為${preference}` : "請先選擇尺碼"),
    metric("shoulder", "肩寬", shoulderRaw, breadth, ["shoulder"], size?.shoulder ? `商品肩寬 ${size.shoulder} cm，身體肩寬 ${actual.shoulder} cm；含${product.shoulder_style === "drop" ? "落肩設計與" : ""}偏好空間後基準 ${r(shoulderTarget)} cm，差 ${n(shoulderDifference!)} cm` : "商品尺寸表尚未提供肩寬"),
    metric("chest", "合身度", chestRaw, tightness, ["chest"], size ? `商品胸圍 ${size.chest} cm，身體胸圍 ${actual.chest} cm；${preference}預留量 ${ease[preference]} cm${product.fit_ease_adjustment ? `，本款設計修正 ${product.fit_ease_adjustment} cm` : ""}，相對基準差 ${n(chestDifference || 0)} cm` : "請先選擇尺碼"),
    metric("sleeve", "袖長", sleeveDifference === null ? null : sleeveDifference / (short ? 2 : 2.5), length, ["arm", "shoulder"], size?.sleeve ? `商品袖長 ${size.sleeve} cm，加上肩線位移 ${n(drop)} cm；身體臂長 ${actual.arm} cm，${short ? "短袖基準取臂長 36%" : "長袖以肩點至手腕為基準"}，相對差 ${n(sleeveDifference!)} cm` : "商品尺寸表尚未提供袖長"),
    metric("length", "衣長", lengthDifference === null ? null : lengthDifference / 3, length, ["torso"], size ? `商品衣長 ${size.length} cm，身體背長 ${actual.torso} cm；${product.length_style === "cropped" ? "短版" : product.length_style === "long" ? "長版" : "一般上身"}基準加 ${lengthAddition} cm，偏好修正 ${n(lengthEase[preference])} cm，相對差 ${n(lengthDifference || 0)} cm` : "請先選擇尺碼"),
  ];
  const comparable = metrics.filter(item => item.score !== null);
  const chest = metrics[2];
  const candidates = !size || chest.score === null || chest.score === 0 ? [] : product.sizes.filter(item => item.stock > 0 && (chest.score! < 0 ? item.chest > size.chest : item.chest < size.chest)).sort((a, b) => Math.abs(a.chest - chestTarget) - Math.abs(b.chest - chestTarget));
  const adjustment = chest.score === null || chest.score === 0 ? "" : candidates.length ? `胸圍空間${chest.score < 0 ? "較小" : "較大"}，可比較 ${candidates[0].label} 號的尺寸。` : `目前沒有更${chest.score < 0 ? "大" : "小"}且有庫存的尺寸可供比較。`;
  const notice = !size ? "請先選擇尺碼。" : `${size.label} 號，以「${preference}」為基準：${comparable.map(item => `${item.label}${item.description}（${n(item.score!)}）`).join("；")}。${adjustment}`;
  return { metrics, notice, human, targets: { chest: r(chestTarget), shoulder: r(shoulderTarget), sleeve: r(sleeveTarget), length: r(lengthTarget) } };
}
