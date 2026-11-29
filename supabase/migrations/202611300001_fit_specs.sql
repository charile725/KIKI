-- Demo garment design specifications; preserve existing prices, stock and circumference/length entries.
begin;
alter table public.kiki_products add column if not exists shoulder_style text;
alter table public.kiki_products add column if not exists length_style text;
alter table public.kiki_products add column if not exists sleeve_type text;
alter table public.kiki_products add column if not exists fit_ease_adjustment numeric default 0;
alter table public.kiki_avatars add column if not exists arm numeric check (arm between 30 and 100);
alter table public.kiki_avatars add column if not exists torso numeric check (torso between 25 and 80);
with specifications(id,image,shoulder_style,length_style,sleeve_type,fit_ease_adjustment,dimensions) as (values
('cloud-blazer','/products/cloud-blazer.webp','drop','long','long',0,'[{"label":"S","shoulder":46,"sleeve":53},{"label":"M","shoulder":48,"sleeve":54},{"label":"L","shoulder":50,"sleeve":55}]'::jsonb),
('essential-tee','/products/essential-tee.webp','drop','regular','short',0,'[{"label":"S","shoulder":44,"sleeve":20},{"label":"M","shoulder":46,"sleeve":22},{"label":"L","shoulder":48,"sleeve":24}]'::jsonb),
('sage-shirt','/products/sage-shirt.webp','drop','long','long',0,'[{"label":"S","shoulder":50,"sleeve":50},{"label":"M","shoulder":54,"sleeve":51},{"label":"L","shoulder":58,"sleeve":52}]'::jsonb),
('knit-cardigan','/products/knit-cardigan.webp','set-in','cropped','long',0,'[{"label":"S","shoulder":36,"sleeve":56},{"label":"M","shoulder":38,"sleeve":57},{"label":"L","shoulder":40,"sleeve":58}]'::jsonb),
('midnight-jacket','/products/midnight-jacket.webp','drop','cropped','long',0,'[{"label":"S","shoulder":47,"sleeve":51},{"label":"M","shoulder":49,"sleeve":52},{"label":"L","shoulder":51,"sleeve":53}]'::jsonb),
('stripe-knit','/products/stripe-knit.webp','drop','regular','long',0,'[{"label":"S","shoulder":44,"sleeve":52},{"label":"M","shoulder":46,"sleeve":53},{"label":"L","shoulder":48,"sleeve":54}]'::jsonb),
('sculpt-top','/products/sculpt-top.webp','set-in','cropped','long',-12,'[{"label":"S","shoulder":34,"sleeve":55},{"label":"M","shoulder":36,"sleeve":56},{"label":"L","shoulder":38,"sleeve":57}]'::jsonb),
('weekend-hoodie','/products/weekend-hoodie.webp','drop','regular','long',0,'[{"label":"S","shoulder":52,"sleeve":50},{"label":"M","shoulder":56,"sleeve":51},{"label":"L","shoulder":60,"sleeve":52}]'::jsonb))
update public.kiki_products product set image=spec.image,shoulder_style=spec.shoulder_style,length_style=spec.length_style,sleeve_type=spec.sleeve_type,fit_ease_adjustment=spec.fit_ease_adjustment,
sizes=(select jsonb_agg(case when desired.dimension is null then original.item else original.item || jsonb_build_object('shoulder',desired.dimension->'shoulder','sleeve',desired.dimension->'sleeve') end order by original.ordinal)
from (select distinct on (entry.value->>'label') entry.value as item,entry.ordinal as ordinal from jsonb_array_elements(product.sizes) with ordinality as entry(value,ordinal) order by entry.value->>'label',entry.ordinal) original
left join lateral (select dimension.value as dimension from jsonb_array_elements(spec.dimensions) as dimension(value) where dimension.value->>'label'=original.item->>'label' limit 1) desired on true)
from specifications spec where product.id=spec.id;
notify pgrst, 'reload schema';
commit;
