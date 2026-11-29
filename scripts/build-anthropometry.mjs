import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

// Public release of ANSUR II, hosted by Penn State's OPEN Design Lab.
const sources = ["MALE", "FEMALE"].map(sex => `https://tools.openlab.psu.edu/publicData/ANSUR_II_${sex}_Public.csv`);
function csv(text) {
  const rows = []; let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && char === ',') { row.push(cell); cell = ""; }
    else if (!quoted && char === '\n') { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += char;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, "")); rows.push(row); }
  return rows;
}
const samples = [], provenance = [];
for (const url of sources) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Unable to download ANSUR II: ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const [header, ...rows] = csv(new TextDecoder("windows-1252").decode(bytes));
  const keys = ["stature", "weightkg", "biacromialbreadth", "chestcircumference", "sleeveoutseam", "waistbacklength"];
  const indexes = keys.map(key => header.indexOf(key));
  if (indexes.some(index => index < 0)) throw new Error("ANSUR II column missing");
  let count = 0;
  for (const row of rows) {
    const sample = indexes.map(index => Number(row[index]) / 10);
    if (sample.every(value => Number.isFinite(value) && value > 0)) { samples.push(sample); count++; }
  }
  provenance.push({ url, sha256: createHash("sha256").update(bytes).digest("hex"), count });
}
if (samples.length !== 6068) throw new Error(`Unexpected sample count: ${samples.length}`);
await mkdir("shared/data", { recursive: true });
await writeFile("shared/data/ansur2.json", JSON.stringify(samples) + "\n");
await mkdir("data/anthropometry", { recursive: true });
await writeFile("data/anthropometry/provenance.json", JSON.stringify({
  title: "2012 Anthropometric Survey of U.S. Army Personnel, NATICK/TR-15/007",
  columns: ["height_cm", "weight_kg", "shoulder_cm", "chest_cm", "arm_shoulder_to_wrist_cm", "back_neck_to_waist_cm"],
  conversion: "All original values divided by 10: millimetres to centimetres, hectograms to kilograms. Heightin and Weightlbs are not used.",
  population: "4082 adult male and 1986 adult female U.S. military personnel; not a representative Taiwan civilian sample.",
  sources: provenance,
}, null, 2) + "\n");
console.log(JSON.stringify({ samples: samples.length, referenceGroup: samples.filter(row => Math.abs(row[0] - 165) <= 4 && Math.abs(row[1] - 58) <= 5).length }));
