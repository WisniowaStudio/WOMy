-- 008: komentarze pod filmami w Highlights (kolekcja comments w tabeli docs).
--   * każdy członek drużyny dodaje komentarz podpisany swoim id i usuwa swoje komentarze,
--   * trener może wszystko; zawodnik nie podpisze komentarza jako „trener”,
--   * usunięcie filmu usuwa jego komentarze.
-- Plik można wkleić ponownie bez błędu.

-- 1. Kolekcja comments w kolumnie docs.coll
--    (usuwa stare ograniczenie, także gdyby miało inną nazwę niż domyślna)
alter table public.docs drop constraint if exists docs_coll_check;
do $$
declare
  c record;
begin
  for c in
    select con.conname
      from pg_constraint con
      join pg_attribute att on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
     where con.conrelid = 'public.docs'::regclass
       and con.contype = 'c'
       and att.attname = 'coll'
       and array_length(con.conkey, 1) = 1
  loop
    execute format('alter table public.docs drop constraint %I', c.conname);
  end loop;
end
$$;
alter table public.docs add constraint docs_coll_check
  check (coll in ('players', 'events', 'matches', 'rivals', 'cfg', 'checks', 'clips', 'comments'));

-- 2a. Czy film jest w drużynie. Funkcja security definer czyta tabelę docs z pominięciem RLS:
--     zapytanie o docs wprost w polityce docs kończy się błędem „infinite recursion detected in policy”
--     i blokuje każdy zapis do docs.
create or replace function public.clip_in_team(t uuid, cid text)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.docs where team_id = t and coll = 'clips' and id = cid)
$$;
revoke all on function public.clip_in_team(uuid, text) from public, anon;
grant execute on function public.clip_in_team(uuid, text) to authenticated;

-- 2. docs: dodawanie
--   trener: wszystko; statystyk: mecze; każdy członek: film podpisany swoim id (by = jego id zawodnika)
--   oraz komentarz podpisany swoim id (1–300 znaków) do filmu, który jest w drużynie
drop policy if exists docs_insert on public.docs;
create policy docs_insert on public.docs
  for insert to authenticated
  with check (
    team_id = (select public.my_team())
    and (
      (select public.my_role()) = 'coach'
      or (coll = 'matches' and (select public.my_role()) = 'stat')
      or (coll = 'clips' and data ->> 'by' = (select public.my_player()))
      or (coll = 'comments'
          and data ->> 'by' = (select public.my_player())
          and jsonb_typeof(data -> 'text') = 'string'
          and char_length(btrim(data ->> 'text')) between 1 and 300
          and public.clip_in_team(team_id, data ->> 'clip'))
    )
  );

-- docs: usuwanie – trener wszystko, statystyk mecze, każdy członek swoje filmy i swoje komentarze
-- (zmiana komentarzy: tylko trener, polityka docs_update z pliku 002 bez zmian)
drop policy if exists docs_delete on public.docs;
create policy docs_delete on public.docs
  for delete to authenticated
  using (
    team_id = (select public.my_team())
    and (
      (select public.my_role()) = 'coach'
      or (coll = 'matches' and (select public.my_role()) = 'stat')
      or (coll = 'clips' and data ->> 'by' = (select public.my_player()))
      or (coll = 'comments' and data ->> 'by' = (select public.my_player()))
    )
  );

-- 3. Usunięcie filmu usuwa jego komentarze (security definer: działa też wtedy,
--    gdy film usuwa zawodnik, który nie jest autorem komentarzy)
create or replace function public.docs_clip_comments()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if old.coll = 'clips' then
    delete from public.docs
     where team_id = old.team_id
       and coll = 'comments'
       and data ->> 'clip' = old.id;
  end if;
  return old;
end
$$;
revoke all on function public.docs_clip_comments() from public, anon, authenticated;

drop trigger if exists docs_clip_comments on public.docs;
create trigger docs_clip_comments
  after delete on public.docs
  for each row execute function public.docs_clip_comments();
