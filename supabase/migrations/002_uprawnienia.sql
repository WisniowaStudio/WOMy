-- 002: funkcje sprawdzające rolę zalogowanej osoby oraz RLS na każdej tabeli.
-- Zasada: domyślnie wszystko zabronione; anon (niezalogowani) nie ma dostępu do żadnej tabeli.
-- Plik można wkleić ponownie bez błędu.

-- Drużyna zalogowanej osoby (albo null).
create or replace function public.my_team()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select m.team_id from public.members m where m.user_id = auth.uid()
$$;

-- Rola zalogowanej osoby: 'coach', 'stat' (zawodnik-statystyk), 'player' albo null.
create or replace function public.my_role()
returns text
language sql stable security definer
set search_path = public
as $$
  select case
           when m.role = 'coach' then 'coach'
           when a.is_stat then 'stat'
           else 'player'
         end
  from public.members m
  left join public.accounts a on a.team_id = m.team_id and a.player_id = m.player_id
  where m.user_id = auth.uid()
$$;

-- Id zawodnika (dokument players/{id}) zalogowanej osoby; dla trenera null.
create or replace function public.my_player()
returns text
language sql stable security definer
set search_path = public
as $$
  select m.player_id from public.members m where m.user_id = auth.uid() and m.role = 'player'
$$;

revoke all on function public.my_team() from public, anon, authenticated;
revoke all on function public.my_role() from public, anon, authenticated;
revoke all on function public.my_player() from public, anon, authenticated;
grant execute on function public.my_team() to authenticated;
grant execute on function public.my_role() to authenticated;
grant execute on function public.my_player() to authenticated;
revoke all on function public.jsonb_deep_merge(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.jsonb_deep_merge(jsonb, jsonb) to authenticated;

-- RLS włączone wszędzie
alter table public.teams          enable row level security;
alter table public.team_secrets   enable row level security;
alter table public.accounts       enable row level security;
alter table public.members        enable row level security;
alter table public.login_attempts enable row level security;
alter table public.coaches        enable row level security;
alter table public.docs           enable row level security;

-- Uprawnienia do tabel: tylko to, co potrzebne; resztę robią funkcje z pliku 003.
revoke all on table public.teams, public.team_secrets, public.accounts, public.members,
                    public.login_attempts, public.coaches, public.docs from public, anon, authenticated;
grant select on table public.teams, public.accounts, public.members to authenticated;
grant select, insert, update, delete on table public.docs to authenticated;
-- team_secrets, login_attempts i coaches (hash kodu odzyskiwania): brak jakichkolwiek uprawnień
-- i polityk, dostęp tylko przez funkcje SECURITY DEFINER.

-- teams: członek widzi swoją drużynę
drop policy if exists teams_select on public.teams;
create policy teams_select on public.teams
  for select to authenticated
  using (id = (select public.my_team()));

-- members: każdy widzi siebie, trener widzi wszystkich członków swojej drużyny
drop policy if exists members_select on public.members;
create policy members_select on public.members
  for select to authenticated
  using (team_id = (select public.my_team())
         and (user_id = (select auth.uid()) or (select public.my_role()) = 'coach'));

-- accounts: tylko trener swojej drużyny (zawodnicy nie widzą loginów ani kluczy kont)
drop policy if exists accounts_select on public.accounts;
create policy accounts_select on public.accounts
  for select to authenticated
  using (team_id = (select public.my_team()) and (select public.my_role()) = 'coach');

-- docs: czytają wszyscy członkowie drużyny
drop policy if exists docs_select on public.docs;
create policy docs_select on public.docs
  for select to authenticated
  using (team_id = (select public.my_team()));

-- docs: dodawanie
--   trener: wszystko; statystyk: mecze; każdy członek: film podpisany swoim id (by = jego id zawodnika)
drop policy if exists docs_insert on public.docs;
create policy docs_insert on public.docs
  for insert to authenticated
  with check (
    team_id = (select public.my_team())
    and (
      (select public.my_role()) = 'coach'
      or (coll = 'matches' and (select public.my_role()) = 'stat')
      or (coll = 'clips' and data ->> 'by' = (select public.my_player()))
    )
  );

-- docs: zmiana – trener wszystko, statystyk mecze. Zawodnik nie zmienia nic
-- (obecność zaznacza funkcją set_attendance).
drop policy if exists docs_update on public.docs;
create policy docs_update on public.docs
  for update to authenticated
  using (
    team_id = (select public.my_team())
    and ((select public.my_role()) = 'coach'
         or (coll = 'matches' and (select public.my_role()) = 'stat'))
  )
  with check (
    team_id = (select public.my_team())
    and ((select public.my_role()) = 'coach'
         or (coll = 'matches' and (select public.my_role()) = 'stat'))
  );

-- docs: usuwanie – trener wszystko, statystyk mecze, każdy członek swoje filmy
drop policy if exists docs_delete on public.docs;
create policy docs_delete on public.docs
  for delete to authenticated
  using (
    team_id = (select public.my_team())
    and (
      (select public.my_role()) = 'coach'
      or (coll = 'matches' and (select public.my_role()) = 'stat')
      or (coll = 'clips' and data ->> 'by' = (select public.my_player()))
    )
  );
