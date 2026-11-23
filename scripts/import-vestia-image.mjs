import sharp from "sharp";
import { copyFile, mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";

const [source, id] = process.argv.slice(2);
if (!source || !/^(?:model|[TSB]\d{2}|T\d{2}_S\d{2}_(?:00|B\d{2}))$/.test(id || ""))
  throw new Error("Usage: node scripts/import-vestia-image.mjs <source-image> <asset-id>");
const root = resolve("vestia");
await mkdir(join(root, "qa/generated"), { recursive: true });
await copyFile(resolve(source), join(root, "qa/generated", `${id}.png`));
await sharp(resolve(source))
  .resize(id.includes("_") || id === "model"
    ? { width: 576, height: 1024, fit: "contain", background: "#fff" }
    : { width: 600, height: 600, fit: "contain", background: "#fff" })
  .jpeg({ quality: 94, chromaSubsampling: "4:4:4" })
  .toFile(join(root, "img", `${id}.jpg`));
console.log(`Saved ${id}.jpg`);
