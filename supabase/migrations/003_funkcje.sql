-- 003: funkcje RPC: zakładanie drużyny, logowanie bez e-maila i bez kodu drużyny
-- (trener i zawodnicy: login + hasło; login jest unikalny na całej stronie),
-- odzyskiwanie konta trenera kodem odzyskiwania, zapis dokumentów, obecność,
-- Panel trenera (hasła, loginy, statystyk, reset, usunięcie drużyny).
-- Funkcje, które dostają hasła lub kody, nigdy nie zgłaszają błędu (zwracają {"status"/"error": …}),
-- żeby hasło nie trafiło do logów bazy razem z treścią błędu.
-- Plik można wkleić ponownie bez błędu.

-- ---------------------------------------------------------------------
-- Starsze wersje funkcji (logowanie z kodem drużyny, trener z e-mailem): już nieużywane
-- ---------------------------------------------------------------------
drop function if exists public.create_team(text, text);
drop function if exists public.player_lookup(text, text);
drop function if exists public.player_check_group(text, text, text);
drop function if exists public.player_claim(text, text, text);
drop function if exists public.coach_recover(text, text, text);
drop function if exists public.coach_claim(text, text, text);
drop function if exists public.login_taken(uuid, text, text, uuid);
drop function if exists public.attempt_key(text, text);
drop function if exists public.norm_code(text);

-- ---------------------------------------------------------------------
-- Funkcje wewnętrzne (bez dostępu z API)
-- ---------------------------------------------------------------------

-- Sztuczny e-mail konta (zawodnika i trenera) w Supabase Auth: z losowego klucza, nigdy z imienia.
-- Nikt nie dostaje na niego poczty; potwierdzanie e-maili w Supabase musi być wyłączone.
create or replace function public.player_email(k uuid)
returns text
language sql immutable
set search_path = public
as $$
  select 'p-' || k::text || '@gracze.womy.app'
$$;

-- Losowy klucz ze sztucznego e-maila konta (p-<uuid>@gracze.womy.app) albo null.
create or replace function public.key_from_email(em text)
returns uuid
language sql immutable
set search_path = public
as $$
  select case
           when em ~ '^p-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@gracze[.]womy[.]app$'
           then substr(em, 3, 36)::uuid
         end
$$;

-- Nowy, wolny kod drużyny: 6 znaków bez mylących 0/O/1/I/L (logowanie go nie używa).
create or replace function public.new_team_code()
returns text
language plpgsql volatile
set search_path = public
as $$
declare
  abc constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  b bytea;
  c text;
  i int;
begin
  loop
    b := extensions.gen_random_bytes(6);
    c := '';
    for i in 0..5 loop
      c := c || substr(abc, (get_byte(b, i) % length(abc)) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.teams where code = c);
  end loop;
  return c;
end
$$;

-- Kod odzyskiwania konta trenera: 12 znaków bez mylących 0/O/1/I/L, w grupach „ABCD-EFGH-JKMN”.
create or replace function public.new_recovery_code()
returns text
language plpgsql volatile
set search_path = public
as $$
declare
  abc constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  b bytea := extensions.gen_random_bytes(12);
  c text := '';
  i int;
begin
  for i in 0..11 loop
    c := c || substr(abc, (get_byte(b, i) % length(abc)) + 1, 1);
    if i in (3, 7) then
      c := c || '-';
    end if;
  end loop;
  return c;
end
$$;

-- Kod odzyskiwania bez spacji i myślników, wielkimi literami (w tej postaci jest hashowany).
create or replace function public.norm_recovery(p text)
returns text
language sql immutable
set search_path = public
as $$
  select upper(regexp_replace(coalesce(p, ''), '[[:space:]-]', '', 'g'))
$$;

-- Login do porównań i klucz blokady prób: bez spacji na brzegach, małymi literami.
create or replace function public.login_key(l text)
returns text
language sql immutable
set search_path = public
as $$
  select lower(btrim(coalesce(l, '')))
$$;

-- Nadawanie i zmiana loginów idą po kolei w całej bazie (krótka blokada do końca transakcji).
create or replace function public.login_lock()
returns void
language sql volatile
set search_path = public
as $$
  select pg_advisory_xact_lock(hashtext('womy_login'))
$$;

-- Czy login jest zajęty na całej stronie (przez zawodnika albo trenera dowolnej drużyny).
-- ex_team + ex_player / ex_coach: konto, którego login właśnie się zmienia.
create or replace function public.login_taken(l text, ex_team uuid, ex_player text, ex_coach uuid)
returns boolean
language sql stable
set search_path = public
as $$
  select exists (select 1 from public.accounts
                  where lower(login) = public.login_key(l)
                    and (team_id, player_id) is distinct from (ex_team, ex_player))
      or exists (select 1 from public.coaches
                  where lower(login) = public.login_key(l)
                    and id is distinct from ex_coach)
$$;

-- Wolny login z podanej podstawy: „Ola”, a gdy zajęty – „Ola2”, „Ola3”…
create or replace function public.free_login(base text)
returns text
language plpgsql stable
set search_path = public
as $$
declare
  n int := 2;
begin
  base := left(btrim(coalesce(base, '')), 27);
  if base = '' then
    base := 'Zawodnik';
  end if;
  if not public.login_taken(base, null, null, null) then
    return base;
  end if;
  loop
    if not public.login_taken(base || n, null, null, null) then
      return base || n;
    end if;
    n := n + 1;
  end loop;
end
$$;

-- Login dla nowego zawodnika: imię; gdy zajęte – imię + inicjał nazwiska; potem z numerem.
-- Unikalny na całej stronie. (Parametr t zostaje dla zgodności, nie jest potrzebny.)
create or replace function public.gen_login(t uuid, full_name text)
returns text
language plpgsql stable
set search_path = public
as $$
declare
  parts text[];
  base text;
  ini text := '';
  cand text;
  n int := 2;
  junk constant text := '[^[:alnum:]ąćęłńóśźżĄĆĘŁŃÓŚŹŻ_-]';
begin
  parts := regexp_split_to_array(btrim(coalesce(full_name, '')), '\s+');
  base := left(regexp_replace(coalesce(parts[1], ''), junk, '', 'g'), 24);
  if base = '' then
    base := 'Zawodnik';
  end if;
  if coalesce(array_length(parts, 1), 0) > 1 then
    ini := upper(left(regexp_replace(parts[array_length(parts, 1)], junk, '', 'g'), 1));
  end if;
  if not public.login_taken(base, null, null, null) then
    return base;
  end if;
  cand := base || ini;
  if ini <> '' and not public.login_taken(cand, null, null, null) then
    return cand;
  end if;
  loop
    if not public.login_taken(cand || n, null, null, null) then
      return cand || n;
    end if;
    n := n + 1;
  end loop;
end
$$;

create or replace function public.attempts_recent(k text)
returns int
language sql stable
set search_path = public
as $$
  select count(*)::int from public.login_attempts where key = k and at > now() - interval '15 minutes'
$$;

revoke all on function public.player_email(uuid) from public, anon, authenticated;
revoke all on function public.key_from_email(text) from public, anon, authenticated;
revoke all on function public.new_team_code() from public, anon, authenticated;
revoke all on function public.new_recovery_code() from public, anon, authenticated;
revoke all on function public.norm_recovery(text) from public, anon, authenticated;
revoke all on function public.login_key(text) from public, anon, authenticated;
revoke all on function public.login_lock() from public, anon, authenticated;
revoke all on function public.login_taken(text, uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.free_login(text) from public, anon, authenticated;
revoke all on function public.gen_login(uuid, text) from public, anon, authenticated;
revoke all on function public.attempts_recent(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Konto drużyny i sesja
-- ---------------------------------------------------------------------

-- Trener zakłada drużynę. Strona najpierw tworzy konto Auth ze sztucznym e-mailem
-- (p-<losowy uuid>@gracze.womy.app) i jest na nim zalogowana.
-- Zwraca {"team_id", "code", "login", "recovery"} (kod odzyskiwania widać tylko ten jeden raz)
-- albo {"error": "auth" | "member" | "name" | "login" | "taken" | "group"}.
create or replace function public.create_team(p_name text, p_login text, p_group text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  em text;
  k uuid;
  t uuid;
  c text;
  l text := btrim(coalesce(p_login, ''));
  rc text;
begin
  if uid is null then
    return jsonb_build_object('error', 'auth');
  end if;
  if exists (select 1 from public.members where user_id = uid)
     or exists (select 1 from public.coaches where user_id = uid) then
    return jsonb_build_object('error', 'member');
  end if;
  select email into em from auth.users where id = uid;
  k := public.key_from_email(em);
  if k is null
     or exists (select 1 from public.accounts where auth_key = k)
     or exists (select 1 from public.coaches where auth_key = k or pending_key = k) then
    return jsonb_build_object('error', 'auth');
  end if;
  p_name := btrim(coalesce(p_name, ''));
  if p_name = '' or char_length(p_name) > 60 then
    return jsonb_build_object('error', 'name');
  end if;
  if l !~ '^[^[:space:]@/\\]{1,30}$' then
    return jsonb_build_object('error', 'login');
  end if;
  if char_length(coalesce(p_group, '')) < 6 or char_length(p_group) > 72 then
    return jsonb_build_object('error', 'group');
  end if;
  perform public.login_lock();
  if public.login_taken(l, null, null, null) then
    return jsonb_build_object('error', 'taken');
  end if;
  c := public.new_team_code();
  rc := public.new_recovery_code();
  insert into public.teams (code, name, created_by) values (c, p_name, uid) returning id into t;
  insert into public.team_secrets (team_id, group_hash)
    values (t, extensions.crypt(p_group, extensions.gen_salt('bf')));
  insert into public.coaches (team_id, login, auth_key, user_id, recovery_hash, last_login)
    values (t, l, k, uid, extensions.crypt(public.norm_recovery(rc), extensions.gen_salt('bf')), now());
  insert into public.members (team_id, user_id, role) values (t, uid, 'coach');
  insert into public.docs (team_id, coll, id, data) values (t, 'cfg', 'team', jsonb_build_object('name', p_name));
  return jsonb_build_object('team_id', t, 'code', c, 'login', l, 'recovery', rc);
end
$$;

-- Czy login jest wolny (przed założeniem drużyny, żeby nie zakładać konta Auth na próżno).
-- Nie zdradza więcej niż logowanie, które i tak odpowiada, czy login istnieje.
create or replace function public.login_available(p_login text)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select btrim(coalesce(p_login, '')) ~ '^[^[:space:]@/\\]{1,30}$'
     and not public.login_taken(p_login, null, null, null)
$$;

-- Kim jestem: drużyna, rola, id zawodnika, login; u trenera także, czy ma kod odzyskiwania.
-- Null, gdy konto nie należy do drużyny.
create or replace function public.my_session()
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
           'team_id', m.team_id,
           'code', t.code,
           'team_name', t.name,
           'role', case when m.role = 'coach' then 'coach' when a.is_stat then 'stat' else 'player' end,
           'player_id', m.player_id,
           'login', coalesce(a.login, c.login),
           'has_recovery', case when m.role = 'coach' then c.recovery_hash is not null end)
  from public.members m
  join public.teams t on t.id = m.team_id
  left join public.accounts a on a.team_id = m.team_id and a.player_id = m.player_id
  left join public.coaches c on c.team_id = m.team_id and c.user_id = m.user_id
  where m.user_id = auth.uid()
$$;

-- Data ostatniego logowania.
create or replace function public.touch_login()
returns void
language plpgsql volatile security definer
set search_path = public
as $$
begin
  update public.accounts set last_login = now() where user_id = auth.uid();
  update public.coaches set last_login = now() where user_id = auth.uid();
end
$$;

-- ---------------------------------------------------------------------
-- Logowanie: trener i zawodnik (login + hasło)
-- ---------------------------------------------------------------------

-- Krok 1: login. Zwraca status:
--   'password' + email (konto ma własne hasło: strona loguje przez Supabase Auth),
--   'first' (zawodnik czeka na pierwsze logowanie: potrzebne hasło grupowe),
--   'bad' (nie ma takiego loginu), 'locked' (za dużo prób).
create or replace function public.player_lookup(p_login text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  k text := public.login_key(p_login);
  em text;
  a public.accounts%rowtype;
begin
  if public.attempts_recent(k) >= 10 then
    return jsonb_build_object('status', 'locked');
  end if;
  select u.email into em
    from public.coaches c join auth.users u on u.id = c.user_id
   where lower(c.login) = k;
  if em is not null then
    return jsonb_build_object('status', 'password', 'email', em);
  end if;
  select * into a from public.accounts where lower(login) = k;
  if a.player_id is null then
    insert into public.login_attempts (key) values (k);
    return jsonb_build_object('status', 'bad');
  end if;
  if a.user_id is not null then
    return jsonb_build_object('status', 'password', 'email', public.player_email(a.auth_key));
  end if;
  return jsonb_build_object('status', 'first');
end
$$;

-- Krok 2 (tylko konto zawodnika czekające na pierwsze logowanie): sprawdza hasło grupowe jego drużyny.
-- 'ok' + email sztucznego konta albo 'bad' / 'locked'. Hasło grupowe nie działa dla konta z własnym hasłem.
-- Blokada: 10 złych prób na login i 50 na całą drużynę w 15 minut.
create or replace function public.player_check_group(p_login text, p_password text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  k text := public.login_key(p_login);
  n int;
  h text;
  a public.accounts%rowtype;
begin
  delete from public.login_attempts where at < now() - interval '1 day';
  n := public.attempts_recent(k);
  if n >= 10 then
    return jsonb_build_object('status', 'locked');
  end if;
  select * into a from public.accounts where lower(login) = k;
  if a.player_id is not null then
    if public.attempts_recent('T/' || a.team_id) >= 50 then
      return jsonb_build_object('status', 'locked');
    end if;
    select group_hash into h from public.team_secrets where team_id = a.team_id;
  end if;
  if a.player_id is not null and a.user_id is null and h is not null
     and extensions.crypt(coalesce(p_password, ''), h) = h then
    delete from public.login_attempts where key = k;
    return jsonb_build_object('status', 'ok', 'email', public.player_email(a.auth_key));
  end if;
  insert into public.login_attempts (key) values (k);
  if a.team_id is not null then
    insert into public.login_attempts (key) values ('T/' || a.team_id);
  end if;
  if n + 1 >= 10 then
    return jsonb_build_object('status', 'locked');
  end if;
  return jsonb_build_object('status', 'bad');
end
$$;

-- Krok 3: zawodnik ustawił własne hasło (strona założyła konto Auth ze sztucznym e-mailem
-- i jest na nim zalogowana). Łączy konto Auth z kontem zawodnika, jeśli e-mail i hasło grupowe pasują.
create or replace function public.player_claim(p_login text, p_password text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  k text := public.login_key(p_login);
  em text;
  h text;
  a public.accounts%rowtype;
begin
  if uid is null then
    return jsonb_build_object('status', 'bad');
  end if;
  if public.attempts_recent(k) >= 10 then
    return jsonb_build_object('status', 'locked');
  end if;
  select email into em from auth.users where id = uid;
  select * into a from public.accounts where lower(login) = k for update;
  if a.player_id is not null then
    select group_hash into h from public.team_secrets where team_id = a.team_id;
  end if;
  if a.player_id is null or a.user_id is not null or em is distinct from public.player_email(a.auth_key)
     or h is null or extensions.crypt(coalesce(p_password, ''), h) <> h then
    insert into public.login_attempts (key) values (k);
    return jsonb_build_object('status', 'bad');
  end if;
  update public.accounts set user_id = uid, last_login = now()
    where team_id = a.team_id and player_id = a.player_id;
  insert into public.members (team_id, user_id, role, player_id)
    values (a.team_id, uid, 'player', a.player_id)
    on conflict do nothing;
  delete from public.login_attempts where key = k;
  return jsonb_build_object('status', 'ok');
end
$$;

-- Odzyskiwanie konta trenera, krok 1: login trenera + kod odzyskiwania.
-- Przygotowuje nowe konto Auth (pending_key) i zwraca jego sztuczny e-mail: 'ok' + email, 'bad', 'locked'.
-- Stare konto działa dalej, dopóki krok 2 się nie uda.
create or replace function public.coach_recover(p_login text, p_recovery text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  k text := public.login_key(p_login);
  n int;
  c public.coaches%rowtype;
  nk uuid;
begin
  delete from public.login_attempts where at < now() - interval '1 day';
  n := public.attempts_recent(k);
  if n >= 10 then
    return jsonb_build_object('status', 'locked');
  end if;
  select * into c from public.coaches where lower(login) = k for update;
  if c.id is not null and c.recovery_hash is not null
     and extensions.crypt(public.norm_recovery(p_recovery), c.recovery_hash) = c.recovery_hash then
    nk := gen_random_uuid();
    update public.coaches set pending_key = nk where id = c.id;
    delete from public.login_attempts where key = k;
    return jsonb_build_object('status', 'ok', 'email', public.player_email(nk));
  end if;
  insert into public.login_attempts (key) values (k);
  if n + 1 >= 10 then
    return jsonb_build_object('status', 'locked');
  end if;
  return jsonb_build_object('status', 'bad');
end
$$;

-- Odzyskiwanie konta trenera, krok 2: strona założyła nowe konto Auth z e-mailem z kroku 1
-- i jest na nim zalogowana. Stare konto Auth trenera jest usuwane (razem z jego sesjami),
-- a nowe zostaje kontem trenera tej drużyny.
create or replace function public.coach_claim(p_login text, p_recovery text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  k text := public.login_key(p_login);
  em text;
  c public.coaches%rowtype;
begin
  if uid is null then
    return jsonb_build_object('status', 'bad');
  end if;
  if public.attempts_recent(k) >= 10 then
    return jsonb_build_object('status', 'locked');
  end if;
  select email into em from auth.users where id = uid;
  select * into c from public.coaches where lower(login) = k for update;
  if c.id is null or c.pending_key is null or em is distinct from public.player_email(c.pending_key)
     or c.recovery_hash is null
     or extensions.crypt(public.norm_recovery(p_recovery), c.recovery_hash) <> c.recovery_hash
     or exists (select 1 from public.members where user_id = uid) then
    insert into public.login_attempts (key) values (k);
    return jsonb_build_object('status', 'bad');
  end if;
  if c.user_id is not null then
    delete from public.members where team_id = c.team_id and user_id = c.user_id;
    delete from auth.users where id = c.user_id;
  end if;
  update public.coaches
     set user_id = uid, auth_key = c.pending_key, pending_key = null, last_login = now()
   where id = c.id;
  insert into public.members (team_id, user_id, role) values (c.team_id, uid, 'coach');
  delete from public.login_attempts where key = k;
  return jsonb_build_object('status', 'ok');
end
$$;

-- ---------------------------------------------------------------------
-- Zapis dokumentów
-- ---------------------------------------------------------------------

-- Głębokie scalenie łaty z dokumentem w jednym poleceniu (bez gubienia równoległych zmian).
-- SECURITY INVOKER: obowiązują polityki RLS tabeli docs.
create or replace function public.doc_merge(p_coll text, p_id text, p_patch jsonb)
returns jsonb
language plpgsql volatile security invoker
set search_path = public
as $$
declare
  t uuid := public.my_team();
  r record;
begin
  if t is null then
    raise exception 'Brak drużyny' using errcode = '42501';
  end if;
  insert into public.docs as d (team_id, coll, id, data)
    values (t, p_coll, p_id, coalesce(p_patch, '{}'::jsonb))
  on conflict (team_id, coll, id)
    do update set data = public.jsonb_deep_merge(d.data, excluded.data)
  returning d.data, d.updated_at into r;
  return jsonb_build_object('data', r.data, 'updated_at', r.updated_at);
end
$$;

-- Zawodnik zaznacza tylko własną obecność: 'tak', 'nie' albo '' (bez odpowiedzi).
create or replace function public.set_attendance(p_event text, p_value text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  t uuid := public.my_team();
  pid text := public.my_player();
  r record;
begin
  if t is null or pid is null then
    raise exception 'Tylko zawodnik może zaznaczyć obecność' using errcode = '42501';
  end if;
  if coalesce(p_value, '') not in ('tak', 'nie', '') then
    raise exception 'Zła wartość obecności' using errcode = '22023';
  end if;
  update public.docs
     set data = jsonb_set(
                  data, '{att}',
                  (case when jsonb_typeof(data -> 'att') = 'object' then data -> 'att' else '{}'::jsonb end)
                    || jsonb_build_object(pid, coalesce(p_value, '')))
   where team_id = t and coll = 'events' and id = p_event
  returning data, updated_at into r;
  if r is null then
    raise exception 'Nie ma takiego wydarzenia' using errcode = 'P0002';
  end if;
  return jsonb_build_object('data', r.data, 'updated_at', r.updated_at);
end
$$;

-- ---------------------------------------------------------------------
-- Panel trenera
-- ---------------------------------------------------------------------

-- Drużyna, której trenerem jest zalogowana osoba (albo null).
create or replace function public.coach_team()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select team_id from public.members where user_id = auth.uid() and role = 'coach'
$$;
revoke all on function public.coach_team() from public, anon, authenticated;

create or replace function public.set_group_password(p_new text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  t uuid := public.coach_team();
begin
  if t is null then
    return jsonb_build_object('error', 'forbidden');
  end if;
  if char_length(coalesce(p_new, '')) < 6 or char_length(p_new) > 72 then
    return jsonb_build_object('error', 'group');
  end if;
  update public.team_secrets
     set group_hash = extensions.crypt(p_new, extensions.gen_salt('bf')), updated_at = now()
   where team_id = t;
  return jsonb_build_object('ok', true);
end
$$;

-- Nowy kod odzyskiwania trenera (stary przestaje działać). Zwraca {"ok", "recovery"}.
create or replace function public.set_recovery_code()
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  rc text := public.new_recovery_code();
begin
  if public.coach_team() is null then
    return jsonb_build_object('error', 'forbidden');
  end if;
  update public.coaches
     set recovery_hash = extensions.crypt(public.norm_recovery(rc), extensions.gen_salt('bf'))
   where user_id = auth.uid();
  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;
  return jsonb_build_object('ok', true, 'recovery', rc);
end
$$;

-- Login zawodnika (unikalny na całej stronie).
create or replace function public.set_login(p_player text, p_login text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  t uuid := public.coach_team();
  l text := btrim(coalesce(p_login, ''));
begin
  if t is null then
    return jsonb_build_object('error', 'forbidden');
  end if;
  if l !~ '^[^[:space:]@/\\]{1,30}$' then
    return jsonb_build_object('error', 'bad');
  end if;
  perform public.login_lock();
  if public.login_taken(l, t, p_player, null) then
    return jsonb_build_object('error', 'taken');
  end if;
  update public.accounts set login = l where team_id = t and player_id = p_player;
  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;
  return jsonb_build_object('ok', true, 'login', l);
exception when unique_violation then
  return jsonb_build_object('error', 'taken');
end
$$;

-- Login samego trenera (unikalny na całej stronie).
create or replace function public.set_coach_login(p_login text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  t uuid := public.coach_team();
  l text := btrim(coalesce(p_login, ''));
  c public.coaches%rowtype;
begin
  if t is null then
    return jsonb_build_object('error', 'forbidden');
  end if;
  select * into c from public.coaches where user_id = auth.uid();
  if c.id is null then
    return jsonb_build_object('error', 'not_found');
  end if;
  if l !~ '^[^[:space:]@/\\]{1,30}$' then
    return jsonb_build_object('error', 'bad');
  end if;
  perform public.login_lock();
  if public.login_taken(l, null, null, c.id) then
    return jsonb_build_object('error', 'taken');
  end if;
  update public.coaches set login = l where id = c.id;
  return jsonb_build_object('ok', true, 'login', l);
exception when unique_violation then
  return jsonb_build_object('error', 'taken');
end
$$;

create or replace function public.set_stat(p_player text, p_on boolean)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  t uuid := public.coach_team();
begin
  if t is null then
    return jsonb_build_object('error', 'forbidden');
  end if;
  update public.accounts set is_stat = coalesce(p_on, false) where team_id = t and player_id = p_player;
  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end
$$;

-- Reset hasła zawodnika: usuwa jego konto Auth (bez klucza service_role) i nadaje nowy
-- losowy klucz, więc konto wraca do stanu „Czeka na pierwsze logowanie”.
create or replace function public.reset_player(p_player text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  t uuid := public.coach_team();
  a public.accounts%rowtype;
begin
  if t is null then
    return jsonb_build_object('error', 'forbidden');
  end if;
  select * into a from public.accounts where team_id = t and player_id = p_player for update;
  if a.player_id is null then
    return jsonb_build_object('error', 'not_found');
  end if;
  delete from public.members where team_id = t and player_id = p_player;
  delete from auth.users where id = a.user_id or email = public.player_email(a.auth_key);
  update public.accounts set user_id = null, auth_key = gen_random_uuid()
   where team_id = t and player_id = p_player;
  return jsonb_build_object('ok', true);
end
$$;

-- Usunięcie drużyny (pliki filmów strona usuwa wcześniej przez Storage API).
-- Usuwa wszystkie dane, drużynę oraz konta Auth zawodników i trenerów (także wywołującego).
create or replace function public.delete_team(p_confirm text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  t uuid := public.coach_team();
  tm public.teams%rowtype;
begin
  if t is null then
    return jsonb_build_object('error', 'forbidden');
  end if;
  select * into tm from public.teams where id = t;
  if lower(btrim(coalesce(p_confirm, ''))) <> lower(btrim(tm.name)) then
    return jsonb_build_object('error', 'name');
  end if;
  delete from auth.users
   where id in (select user_id from public.accounts where team_id = t and user_id is not null)
      or email in (select public.player_email(auth_key) from public.accounts where team_id = t)
      or id in (select user_id from public.coaches where team_id = t and user_id is not null)
      or id in (select user_id from public.members where team_id = t)
      or email in (select public.player_email(pending_key) from public.coaches
                    where team_id = t and pending_key is not null);
  delete from public.login_attempts
   where key = 'T/' || t
      or key in (select lower(login) from public.accounts where team_id = t
                 union select lower(login) from public.coaches where team_id = t);
  delete from public.teams where id = t;
  return jsonb_build_object('ok', true);
end
$$;

-- ---------------------------------------------------------------------
-- Drużyny założone wcześniejszą wersją (trener z e-mailem): trener dostaje login „Trener”
-- (albo „Trener2”…). Loguje się nim i dotychczasowym hasłem; kod odzyskiwania tworzy w Panelu trenera.
-- ---------------------------------------------------------------------
insert into public.coaches (team_id, login, user_id, last_login)
select m.team_id, public.gen_login(m.team_id, 'Trener'), m.user_id, now()
  from public.members m
 where m.role = 'coach'
   and not exists (select 1 from public.coaches c where c.user_id = m.user_id);

-- ---------------------------------------------------------------------
-- Loginy unikalne na całej stronie. Loginy, które powtarzały się w różnych drużynach
-- (wcześniej były unikalne tylko w drużynie), dostają numer: starsze konto zostaje bez zmian.
-- ---------------------------------------------------------------------
do $$
declare
  r record;
  seen text[] := '{}';
  nl text;
begin
  perform public.login_lock();
  for r in
    select 'c' as kind, c.team_id, null::text as player_id, c.id as cid, c.login, c.created_at
      from public.coaches c
    union all
    select 'p', a.team_id, a.player_id, null::uuid, a.login, a.created_at
      from public.accounts a
    order by created_at, kind
  loop
    if lower(r.login) = any (seen) then
      nl := public.free_login(r.login);
      if r.kind = 'c' then
        update public.coaches set login = nl where id = r.cid;
      else
        update public.accounts set login = nl where team_id = r.team_id and player_id = r.player_id;
      end if;
      seen := seen || lower(nl);
    else
      seen := seen || lower(r.login);
    end if;
  end loop;
end
$$;
drop index if exists public.accounts_login_uq;
drop index if exists public.coaches_login_uq;
create unique index if not exists accounts_login_gl on public.accounts (lower(login));
create unique index if not exists coaches_login_gl on public.coaches (lower(login));

-- ---------------------------------------------------------------------
-- Kto może wywołać które funkcje
-- ---------------------------------------------------------------------
revoke all on function public.create_team(text, text, text) from public, anon, authenticated;
revoke all on function public.login_available(text) from public, anon, authenticated;
revoke all on function public.my_session() from public, anon, authenticated;
revoke all on function public.touch_login() from public, anon, authenticated;
revoke all on function public.player_lookup(text) from public, anon, authenticated;
revoke all on function public.player_check_group(text, text) from public, anon, authenticated;
revoke all on function public.player_claim(text, text) from public, anon, authenticated;
revoke all on function public.coach_recover(text, text) from public, anon, authenticated;
revoke all on function public.coach_claim(text, text) from public, anon, authenticated;
revoke all on function public.doc_merge(text, text, jsonb) from public, anon, authenticated;
revoke all on function public.set_attendance(text, text) from public, anon, authenticated;
revoke all on function public.set_group_password(text) from public, anon, authenticated;
revoke all on function public.set_recovery_code() from public, anon, authenticated;
revoke all on function public.set_login(text, text) from public, anon, authenticated;
revoke all on function public.set_coach_login(text) from public, anon, authenticated;
revoke all on function public.set_stat(text, boolean) from public, anon, authenticated;
revoke all on function public.reset_player(text) from public, anon, authenticated;
revoke all on function public.delete_team(text) from public, anon, authenticated;

-- logowanie i odzyskiwanie konta trenera: także przed zalogowaniem
grant execute on function public.player_lookup(text) to anon, authenticated;
grant execute on function public.player_check_group(text, text) to anon, authenticated;
grant execute on function public.coach_recover(text, text) to anon, authenticated;
grant execute on function public.login_available(text) to anon, authenticated;
-- tylko zalogowani
grant execute on function public.player_claim(text, text) to authenticated;
grant execute on function public.coach_claim(text, text) to authenticated;
grant execute on function public.create_team(text, text, text) to authenticated;
grant execute on function public.my_session() to authenticated;
grant execute on function public.touch_login() to authenticated;
grant execute on function public.doc_merge(text, text, jsonb) to authenticated;
grant execute on function public.set_attendance(text, text) to authenticated;
-- trener (funkcje same sprawdzają, czy wywołuje trener)
grant execute on function public.set_group_password(text) to authenticated;
grant execute on function public.set_recovery_code() to authenticated;
grant execute on function public.set_login(text, text) to authenticated;
grant execute on function public.set_coach_login(text) to authenticated;
grant execute on function public.set_stat(text, boolean) to authenticated;
grant execute on function public.reset_player(text) to authenticated;
grant execute on function public.delete_team(text) to authenticated;
