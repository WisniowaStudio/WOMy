-- 007: e-mail trenera do zmiany hasła (zamiast kodu odzyskiwania).
-- Trener dalej loguje się loginem i hasłem. Jego konto w Supabase Auth ma prawdziwy e-mail,
-- na który Supabase wysyła link „Nie pamiętam hasła”. Zawodnicy bez zmian (sztuczne adresy).
-- E-mail trenera nie jest nikomu pokazywany: strona dostaje go dopiero po podaniu dobrego hasła.
-- Zmiana e-maila w Panelu trenera działa od razu (bez linku); e-mail przychodzi tylko przy „Nie pamiętam hasła”.
-- Wklej po plikach 001–006. Plik można wkleić ponownie bez błędu.

-- Kod odzyskiwania nie jest już używany.
drop function if exists public.coach_recover(text, text);
drop function if exists public.coach_claim(text, text);
drop function if exists public.set_recovery_code();
drop function if exists public.new_recovery_code();
drop function if exists public.norm_recovery(text);
update public.coaches set recovery_hash = null, pending_key = null
 where recovery_hash is not null or pending_key is not null;

-- Trener zakłada drużynę. Strona najpierw tworzy konto Auth z e-mailem trenera i jest na nim zalogowana.
-- Zwraca {"team_id", "code", "login"} albo {"error": "auth" | "member" | "name" | "login" | "taken" | "group"}.
create or replace function public.create_team(p_name text, p_login text, p_group text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  em text;
  t uuid;
  c text;
  l text := btrim(coalesce(p_login, ''));
begin
  if uid is null then
    return jsonb_build_object('error', 'auth');
  end if;
  if exists (select 1 from public.members where user_id = uid)
     or exists (select 1 from public.coaches where user_id = uid) then
    return jsonb_build_object('error', 'member');
  end if;
  select email into em from auth.users where id = uid;
  -- prawdziwy e-mail trenera, nie sztuczny adres zawodnika
  if em is null or position('@' in em) = 0 or public.key_from_email(em) is not null
     or exists (select 1 from public.accounts where user_id = uid) then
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
  insert into public.teams (code, name, created_by) values (c, p_name, uid) returning id into t;
  insert into public.team_secrets (team_id, group_hash)
    values (t, extensions.crypt(p_group, extensions.gen_salt('bf')));
  insert into public.coaches (team_id, login, auth_key, user_id, last_login)
    values (t, l, gen_random_uuid(), uid, now());
  insert into public.members (team_id, user_id, role) values (t, uid, 'coach');
  insert into public.docs (team_id, coll, id, data) values (t, 'cfg', 'team', jsonb_build_object('name', p_name));
  return jsonb_build_object('team_id', t, 'code', c, 'login', l);
end
$$;

-- Logowanie, krok 1: login. Zwraca status:
--   'coach' (konto trenera: dalej coach_email z hasłem),
--   'password' + email (zawodnik z własnym hasłem: strona loguje przez Supabase Auth),
--   'first' (zawodnik czeka na pierwsze logowanie: potrzebne hasło grupowe),
--   'bad' (nie ma takiego loginu), 'locked' (za dużo prób).
create or replace function public.player_lookup(p_login text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  k text := public.login_key(p_login);
  a public.accounts%rowtype;
begin
  if public.attempts_recent(k) >= 10 then
    return jsonb_build_object('status', 'locked');
  end if;
  if exists (select 1 from public.coaches where lower(login) = k and user_id is not null) then
    return jsonb_build_object('status', 'coach');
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

-- Logowanie trenera, krok 2: login + hasło. Sprawdza hasło z kontem Auth trenera i dopiero wtedy
-- zwraca jego e-mail (do zalogowania przez Supabase Auth). 'ok' + email, 'bad' albo 'locked'.
-- Blokada: 10 złych prób na login w 15 minut.
create or replace function public.coach_email(p_login text, p_password text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  k text := public.login_key(p_login);
  n int;
  em text;
  h text;
begin
  delete from public.login_attempts where at < now() - interval '1 day';
  n := public.attempts_recent(k);
  if n >= 10 then
    return jsonb_build_object('status', 'locked');
  end if;
  select u.email, u.encrypted_password into em, h
    from public.coaches c join auth.users u on u.id = c.user_id
   where lower(c.login) = k;
  if em is not null and coalesce(h, '') <> ''
     and extensions.crypt(coalesce(p_password, ''), h) = h then
    delete from public.login_attempts where key = k;
    return jsonb_build_object('status', 'ok', 'email', em);
  end if;
  insert into public.login_attempts (key) values (k);
  if n + 1 >= 10 then
    return jsonb_build_object('status', 'locked');
  end if;
  return jsonb_build_object('status', 'bad');
end
$$;

-- Trener zmienia (albo dopisuje) e-mail do zmiany hasła: od razu, bez linku potwierdzającego.
-- Wymaga obecnego hasła trenera. Zwraca {"status": "ok", "email"} albo 'bad' (złe hasło),
-- 'locked', 'invalid' (zły adres), 'taken' (adres ma inne konto), 'forbidden' (to nie trener).
create or replace function public.set_coach_email(p_email text, p_password text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  e text := lower(btrim(coalesce(p_email, '')));
  c public.coaches%rowtype;
  k text;
  n int;
  h text;
begin
  select * into c from public.coaches where user_id = uid;
  if uid is null or c.id is null then
    return jsonb_build_object('status', 'forbidden');
  end if;
  k := public.login_key(c.login);
  n := public.attempts_recent(k);
  if n >= 10 then
    return jsonb_build_object('status', 'locked');
  end if;
  select encrypted_password into h from auth.users where id = uid;
  if coalesce(h, '') = '' or extensions.crypt(coalesce(p_password, ''), h) <> h then
    insert into public.login_attempts (key) values (k);
    return jsonb_build_object('status', case when n + 1 >= 10 then 'locked' else 'bad' end);
  end if;
  if char_length(e) > 254 or e !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]{2,}$'
     or public.key_from_email(e) is not null or e like '%@gracze.womy.app' then
    return jsonb_build_object('status', 'invalid');
  end if;
  if exists (select 1 from auth.users where lower(email) = e and id <> uid) then
    return jsonb_build_object('status', 'taken');
  end if;
  update auth.users
     set email = e,
         email_confirmed_at = coalesce(email_confirmed_at, now()),
         email_change = '', email_change_token_new = '', email_change_token_current = '',
         email_change_confirm_status = 0,
         updated_at = now()
   where id = uid;
  update auth.identities
     set identity_data = coalesce(identity_data, '{}'::jsonb) || jsonb_build_object('email', e),
         updated_at = now()
   where user_id = uid and provider = 'email';
  return jsonb_build_object('status', 'ok', 'email', e);
end
$$;

revoke all on function public.create_team(text, text, text) from public, anon, authenticated;
revoke all on function public.player_lookup(text) from public, anon, authenticated;
revoke all on function public.coach_email(text, text) from public, anon, authenticated;
grant execute on function public.create_team(text, text, text) to authenticated;
grant execute on function public.player_lookup(text) to anon, authenticated;
grant execute on function public.coach_email(text, text) to anon, authenticated;
revoke all on function public.set_coach_email(text, text) from public, anon, authenticated;
grant execute on function public.set_coach_email(text, text) to authenticated;
