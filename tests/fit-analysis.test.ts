import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeFit } from "../shared/fit-analysis";
import { catalog } from "../shared/catalog";
import { profileSchema } from "../shared/validation";
import { demoRecommend } from "../server/recommend";
import type { Profile } from "../shared/types";

const blazer = catalog[0];
const body = { height: 168, weight: 60, chest: 92 };
const chestScore = (size: string) => analyzeFit(blazer, size, "微寬鬆", body).metrics[2].score;

test("舊貼身偏好與緊身計算一致，與合身有不同鬆量，推薦仍匹配商品貼身版型", () => {
  const legacy = analyzeFit(blazer, "S", "貼身", body);
  const current = analyzeFit(blazer, "S", "緊身", body);
  assert.deepEqual(legacy, current);
  assert.equal(current.targets.chest, body.chest + 4);
  assert.equal(analyzeFit(blazer, "S", "合身", body).targets.chest, body.chest + 10);
  const profile = profileSchema.parse({ display_name: "測試", fit_preference: "貼身", personalize: true, external_ai_consent: false });
  assert.equal(profile.fit_preference, "緊身");
  const recommendation = demoRecommend("推薦上衣", catalog, { ...profile, user_id: "test" }, null);
  const match = recommendation.recommendations.find(item => item.product_id === "sculpt-top");
  assert.ok(match);
  assert.match(match.reason, /符合你偏好的緊身/);
  assert.equal(catalog.find(item => item.id === "sculpt-top")!.fit, "貼身");
  assert.deepEqual(recommendation, demoRecommend("推薦上衣", catalog, { ...profile, fit_preference: "貼身" } as unknown as Profile, null));
});

test("胸圍分析隨尺寸變更，正負方向符合鬆緊且限制在五個刻度", () => {
  assert.equal(chestScore("S"), -1);
  assert.equal(chestScore("M"), 0);
  assert.equal(chestScore("L"), 1);
  assert.equal(analyzeFit(blazer, "S", "Oversized", { ...body, chest: 150 }).metrics[2].score, -2);
  assert.equal(analyzeFit(blazer, "L", "貼身", { ...body, chest: 60 }).metrics[2].score, 2);
});

test("身形未填時標示族群估算，缺少商品規格與未知尺寸不評分", () => {
  const result = analyzeFit(blazer, "S");
  assert.equal(result.metrics[0].score, 1);
  assert.ok(result.metrics.every(metric => metric.estimated));
  assert.ok(result.metrics.every(metric => metric.score !== null));
  const missingSpecs = { ...blazer, sizes: blazer.sizes.map(size => ({ ...size, shoulder: undefined, sleeve: undefined })) };
  assert.equal(analyzeFit(missingSpecs, "S").metrics[1].score, null);
  assert.equal(analyzeFit(missingSpecs, "S").metrics[3].score, null);
  assert.equal(analyzeFit(blazer, "unknown", "合身", body).metrics[2].score, null);
  assert.equal(analyzeFit(blazer, "S", "合身", { ...body, chest: NaN }).metrics[2].estimated, true);
  assert.equal(analyzeFit({ ...blazer, category: "褲裝" }, "S", "合身", body).metrics[2].score, null);
});

test("圓點與 −2 到 +2 的五個等距刻度對齊，大小尺寸與極端值都不越界", () => {
  const scores = new Set<number>();
  for (const chest of [60, 86, 92, 98, 104, 110, 116, 130, 150]) {
    for (const size of blazer.sizes) {
      for (const metric of analyzeFit(blazer, size.label, "合身", { ...body, chest }).metrics) {
        if (metric.score === null) continue;
        scores.add(metric.score);
        assert.equal(metric.position, (metric.score + 2) * 25);
        assert.ok(metric.position >= 0 && metric.position <= 100);
      }
    }
  }
  assert.deepEqual([...scores].sort((a, b) => a - b), [-2, -1, 0, 1, 2]);
});

test("提醒僅推薦有庫存且胸圍方向合適的尺寸，無選項時不建議不存在的尺寸", () => {
  assert.match(analyzeFit(blazer, "S", "微寬鬆", body).notice, /可比較 M 號/);
  assert.match(analyzeFit(blazer, "L", "微寬鬆", body).notice, /可比較 M 號/);
  const noLarger = { ...blazer, sizes: blazer.sizes.map((size) => ({ ...size, stock: size.label === "S" ? 1 : 0 })) };
  assert.match(analyzeFit(noLarger, "S", "微寬鬆", body).notice, /沒有更大且有庫存/);
});
