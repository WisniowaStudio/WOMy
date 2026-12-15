-- 009: bez roli Statystyk. Każdy członek drużyny dodaje, nagrywa i usuwa mecze.
-- Uruchom po 001–008. Plik można wkleić ponownie bez błędu.

-- 1. Nikt nie ma już roli Statystyk
update public.accounts set is_stat = false where is_stat;
alter table public.accounts drop constraint if exists accounts_bez_statystyka;
alter table public.accounts add constraint accounts_bez_statystyka check (not is_stat);
drop function if exists public.set_stat(text, boolean);

-- 2. Rola zalogowanej osoby: 'coach', 'player' albo null
create or replace function public.my_role()
returns text
language sql stable security definer
set search_path = public
as $$
  select case when m.role = 'coach' then 'coach' else 'player' end
  from public.members m
  where m.user_id = auth.uid()
$$;
revoke all on function public.my_role() from public, anon, authenticated;
grant execute on function public.my_role() to authenticated;

-- 2a. Czy film jest w drużynie (to samo co w 008; tutaj też, żeby plik działał sam)
create or replace function public.clip_in_team(t uuid, cid text)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.docs where team_id = t and coll = 'clips' and id = cid)
$$;
revoke all on function public.clip_in_team(uuid, text) from public, anon;
grant execute on function public.clip_in_team(uuid, text) to authenticated;

-- 3. docs: dodawanie
--   trener: wszystko; każdy członek: mecze, film podpisany swoim id
--   oraz komentarz podpisany swoim id (1–300 znaków) do filmu, który jest w drużynie
drop policy if exists docs_insert on public.docs;
create policy docs_insert on public.docs
  for insert to authenticated
  with check (
    team_id = (select public.my_team())
    and (
      (select public.my_role()) = 'coach'
      or coll = 'matches'
      or (coll = 'clips' and data ->> 'by' = (select public.my_player()))
      or (coll = 'comments'
          and data ->> 'by' = (select public.my_player())
          and jsonb_typeof(data -> 'text') = 'string'
          and char_length(btrim(data ->> 'text')) between 1 and 300
          and public.clip_in_team(team_id, data ->> 'clip'))
    )
  );

-- 4. docs: zmiana – trener wszystko, każdy członek mecze
--   (obecność zawodnik zaznacza funkcją set_attendance)
drop policy if exists docs_update on public.docs;
create policy docs_update on public.docs
  for update to authenticated
  using (
    team_id = (select public.my_team())
    and ((select public.my_role()) = 'coach' or coll = 'matches')
  )
  with check (
    team_id = (select public.my_team())
    and ((select public.my_role()) = 'coach' or coll = 'matches')
  );

-- 5. docs: usuwanie – trener wszystko, każdy członek mecze, swoje filmy i swoje komentarze
drop policy if exists docs_delete on public.docs;
create policy docs_delete on public.docs
  for delete to authenticated
  using (
    team_id = (select public.my_team())
    and (
      (select public.my_role()) = 'coach'
      or coll = 'matches'
      or (coll = 'clips' and data ->> 'by' = (select public.my_player()))
      or (coll = 'comments' and data ->> 'by' = (select public.my_player()))
    )
  );
