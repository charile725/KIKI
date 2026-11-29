import { readFile, writeFile } from "node:fs/promises";
import { catalog } from "../shared/catalog.ts";

// Authored design specifications for the eight demo garments, not manufacturer measurements.
const specifications = {
  "cloud-blazer": { shoulder: [46, 48, 50], sleeve: [53, 54, 55], shoulder_style: "drop", length_style: "long", sleeve_type: "long" },
  "essential-tee": { shoulder: [44, 46, 48], sleeve: [20, 22, 24], shoulder_style: "drop", length_style: "regular", sleeve_type: "short" },
  "sage-shirt": { shoulder: [50, 54, 58], sleeve: [50, 51, 52], shoulder_style: "drop", length_style: "long", sleeve_type: "long" },
  "knit-cardigan": { shoulder: [36, 38, 40], sleeve: [56, 57, 58], shoulder_style: "set-in", length_style: "cropped", sleeve_type: "long" },
  "midnight-jacket": { shoulder: [47, 49, 51], sleeve: [51, 52, 53], shoulder_style: "drop", length_style: "cropped", sleeve_type: "long" },
  "stripe-knit": { shoulder: [44, 46, 48], sleeve: [52, 53, 54], shoulder_style: "drop", length_style: "regular", sleeve_type: "long" },
  "sculpt-top": { shoulder: [34, 36, 38], sleeve: [55, 56, 57], shoulder_style: "set-in", length_style: "cropped", sleeve_type: "long", fit_ease_adjustment: -12 },
  "weekend-hoodie": { shoulder: [52, 56, 60], sleeve: [50, 51, 52], shoulder_style: "drop", length_style: "regular", sleeve_type: "long" },
};
for (const product of catalog) {
  const specification = specifications[product.id];
  product.image = `/products/${product.id}.webp`;
  for (const key of ["shoulder_style", "length_style", "sleeve_type", "fit_ease_adjustment"]) if (specification[key] !== undefined) product[key] = specification[key];
  product.sizes = product.sizes.map((size, index) => ({ ...size, shoulder: specification.shoulder[index], sleeve: specification.sleeve[index] }));
}
await writeFile("shared/catalog.ts", 'import type { Product } from "./types.js";\n// Authored demo design specifications; not measured inventory.\nexport const catalog: Product[] = ' + JSON.stringify(catalog, null, 2) + ';\n');
const quote = value => "'" + String(value).replaceAll("'", "''") + "'";
const rows = catalog.map(product => `(${[product.id, product.image, product.shoulder_style, product.length_style, product.sleeve_type].map(quote).join(",")},${product.fit_ease_adjustment || 0},${quote(JSON.stringify(product.sizes.map(({ label, shoulder, sleeve }) => ({ label, shoulder, sleeve }))))}::jsonb)`);
await writeFile("supabase/migrations/202611300001_fit_specs.sql", `-- Demo garment design specifications; preserve existing prices, stock and circumference/length entries.\nbegin;
alter table public.kiki_products add column if not exists shoulder_style text;
alter table public.kiki_products add column if not exists length_style text;
alter table public.kiki_products add column if not exists sleeve_type text;
alter table public.kiki_products add column if not exists fit_ease_adjustment numeric default 0;
alter table public.kiki_avatars add column if not exists arm numeric check (arm between 30 and 100);
alter table public.kiki_avatars add column if not exists torso numeric check (torso between 25 and 80);
with specifications(id,image,shoulder_style,length_style,sleeve_type,fit_ease_adjustment,dimensions) as (values\n${rows.join(",\n")})
update public.kiki_products product set image=spec.image,shoulder_style=spec.shoulder_style,length_style=spec.length_style,sleeve_type=spec.sleeve_type,fit_ease_adjustment=spec.fit_ease_adjustment,
sizes=(select jsonb_agg(case when desired.dimension is null then original.item else original.item || jsonb_build_object('shoulder',desired.dimension->'shoulder','sleeve',desired.dimension->'sleeve') end order by original.ordinal)
from (select distinct on (entry.value->>'label') entry.value as item,entry.ordinal as ordinal from jsonb_array_elements(product.sizes) with ordinality as entry(value,ordinal) order by entry.value->>'label',entry.ordinal) original
left join lateral (select dimension.value as dimension from jsonb_array_elements(spec.dimensions) as dimension(value) where dimension.value->>'label'=original.item->>'label' limit 1) desired on true)
from specifications spec where product.id=spec.id;
notify pgrst, 'reload schema';
commit;\n`);
const existing = await readFile("data/anthropometry/provenance.json", "utf8");
console.log(JSON.stringify({ products: catalog.length, sizes: catalog.reduce((sum, p) => sum + p.sizes.length, 0), statisticalProvenancePresent: !!existing }));
