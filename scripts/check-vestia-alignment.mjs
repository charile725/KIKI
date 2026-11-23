import sharp from "sharp";
import { readdir, mkdir, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

const root = resolve("vestia");
const width = 576, height = 1024;
const reference = await sharp(join(root, "img/model.jpg")).resize(width, height).removeAlpha().raw().toBuffer();
const names = process.argv.slice(2).length ? process.argv.slice(2).map((name) => basename(name)) : (await readdir(join(root, "img"))).filter((name) => /^T\d+_S\d+_(?:B\d+|00)\.jpg$/.test(name));
function anchor(data, box) {
  let left = width, right = 0, top = height, bottom = 0, count = 0;
  for (let y = box[1]; y < box[3]; y++) for (let x = box[0]; x < box[2]; x++) {
    const i = (y * width + x) * 3;
    if ((data[i] + data[i + 1] + data[i + 2]) / 3 < 92) {
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y); count++;
    }
  }
  if (!count) throw new Error("Missing identity/pose anchor");
  return { x: (left + right) / 2, y: (top + bottom) / 2, left, right, top, bottom };
}
const boxes = { head: [190, 12, 386, 185], shoes: [160, 890, 420, 1018] };
const referenceAnchors = Object.fromEntries(Object.entries(boxes).map(([key, box]) => [key, anchor(reference, box)]));
await mkdir(join(root, "qa"), { recursive: true });
const results = [];
for (const name of names) {
  const candidate = await sharp(join(root, "img", name)).resize(width, height).removeAlpha().raw().toBuffer();
  const anchors = Object.fromEntries(Object.entries(boxes).map(([key, box]) => [key, anchor(candidate, box)]));
  const offsets = Object.fromEntries(Object.entries(anchors).map(([key, value]) => [key, {
    dx: value.x - referenceAnchors[key].x, dy: value.y - referenceAnchors[key].y,
    widthDelta: value.right - value.left - (referenceAnchors[key].right - referenceAnchors[key].left),
    heightDelta: value.bottom - value.top - (referenceAnchors[key].bottom - referenceAnchors[key].top),
  }]));
  const passed = Object.values(offsets).every((offset) => Math.abs(offset.dx) <= 3 && Math.abs(offset.dy) <= 3 && Math.abs(offset.widthDelta) <= 5 && Math.abs(offset.heightDelta) <= 5);
  const overlay = Buffer.alloc(reference.length);
  for (let i = 0; i < overlay.length; i++) overlay[i] = Math.round((reference[i] + candidate[i]) / 2);
  await sharp(overlay, { raw: { width, height, channels: 3 } }).png().toFile(join(root, "qa", name.replace(".jpg", "-overlay.png")));
  results.push({ file: name, passed, offsets });
}
await writeFile(join(root, "qa/alignment-report.json"), JSON.stringify({ resolution: [width, height], thresholdPixels: 3, method: "Dark-pixel bounding anchors for head/hair and shoes; 50% overlays retained for visual review. Checks frame geometry, not biometric identity or garment accuracy.", referenceAnchors, results }, null, 2));
console.log(JSON.stringify(results, null, 2));
if (results.some((result) => !result.passed)) process.exitCode = 1;
