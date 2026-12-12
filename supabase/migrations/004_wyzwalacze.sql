-- 004: wyzwalacze tabeli docs:
--   * znacznik czasu i autor każdej zmiany,
--   * nowy zawodnik (players/{id}) automatycznie dostaje konto z loginem,
--   * usunięcie zawodnika usuwa jego konto i konto Auth,
--   * nazwa drużyny z cfg/team trafia do tabeli teams.
-- Plik można wkleić ponownie bez błędu.

create or replace function public.docs_touch()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  return new;
end
$$;

drop trigger if exists docs_touch on public.docs;
create trigger docs_touch
  before insert or update on public.docs
  for each row execute function public.docs_touch();

-- Konto zawodnika z unikalnym loginem (kilka prób, gdyby dwie osoby dodano naraz).
create or replace function public.ensure_account(t uuid, pid text, full_name text)
returns void
language plpgsql volatile security definer
set search_path = public
as $$
declare
  i int;
begin
  if exists (select 1 from public.accounts where team_id = t and player_id = pid) then
    return;
  end if;
  perform public.login_lock();                              -- loginy (unikalne na całej stronie) nadawane po kolei
  for i in 1..5 loop
    begin
      insert into public.accounts (team_id, player_id, login)
        values (t, pid, public.gen_login(t, full_name))
        on conflict (team_id, player_id) do nothing;
      return;
    exception when unique_violation then
      -- login zajęty w międzyczasie: spróbuj jeszcze raz
    end;
  end loop;
end
$$;
revoke all on function public.ensure_account(uuid, text, text) from public, anon, authenticated;

create or replace function public.docs_after()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.coll = 'players' then
      delete from auth.users
       where id in (select user_id from public.accounts
                     where team_id = old.team_id and player_id = old.id and user_id is not null)
          or email in (select public.player_email(auth_key) from public.accounts
                        where team_id = old.team_id and player_id = old.id);
      delete from public.accounts where team_id = old.team_id and player_id = old.id;
    end if;
    return old;
  end if;

  if new.coll = 'players' then
    perform public.ensure_account(new.team_id, new.id, new.data ->> 'name');
  end if;
  if new.coll = 'cfg' and new.id = 'team' then
    update public.teams
       set name = left(btrim(coalesce(new.data ->> 'name', '')), 60)
     where id = new.team_id;
  end if;
  return new;
end
$$;
revoke all on function public.docs_after() from public, anon, authenticated;

drop trigger if exists docs_after on public.docs;
create trigger docs_after
  after insert or update or delete on public.docs
  for each row execute function public.docs_after();
