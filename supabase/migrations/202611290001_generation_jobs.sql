begin;
alter table public.kiki_avatars add column if not exists source_path text;
create table if not exists public.kiki_generation_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('model','tryon')),
  fingerprint text not null check (length(fingerprint) = 64),
  request_id uuid not null,
  status text not null default 'processing' check (status in ('processing','completed','failed','uncertain')),
  result jsonb,
  error text,
  safe_to_retry boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id,kind,fingerprint)
);
alter table public.kiki_generation_jobs enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='kiki_generation_jobs' and policyname='kiki_read_own_generations') then
    create policy kiki_read_own_generations on public.kiki_generation_jobs for select to authenticated using ((select auth.uid())=user_id);
  end if;
end $$;
revoke all on public.kiki_generation_jobs from anon,authenticated;
grant select on public.kiki_generation_jobs to authenticated;
grant all on public.kiki_generation_jobs to service_role;
create unique index if not exists kiki_one_active_generation on public.kiki_generation_jobs(user_id) where status='processing';
notify pgrst, 'reload schema';
commit;
