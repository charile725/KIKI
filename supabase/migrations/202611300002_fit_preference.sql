begin;
alter table public.kiki_profiles drop constraint if exists kiki_profiles_fit_preference_check;
update public.kiki_profiles set fit_preference = '緊身' where fit_preference = '貼身';
-- Accept legacy clients during rollout, normalizing all new writes at the database boundary.
create or replace function public.kiki_normalize_fit_preference()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.fit_preference = '貼身' then new.fit_preference := '緊身'; end if;
  return new;
end;
$$;
drop trigger if exists kiki_normalize_fit_preference on public.kiki_profiles;
create trigger kiki_normalize_fit_preference before insert or update of fit_preference
on public.kiki_profiles for each row execute function public.kiki_normalize_fit_preference();
alter table public.kiki_profiles add constraint kiki_profiles_fit_preference_check
  check (fit_preference in ('緊身', '合身', '微寬鬆', 'Oversized'));
commit;
