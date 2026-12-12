-- 001: tabele drużyny, członków, kont zawodników i trenerów, prób logowania i dokumentów strony.
-- Uprawnienia (RLS) są w pliku 002. Plik można wkleić ponownie bez błędu.

create extension if not exists pgcrypto with schema extensions;

-- Drużyna: nazwa i krótki kod (6 znaków bez 0/O/1/I/L). Logowanie nie używa kodu, tylko loginu.
create table if not exists public.teams (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[A-HJKMNP-Z2-9]{6}$'),
  name        text not null default '' check (char_length(name) <= 60),
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Hash hasła grupowego w osobnej tabeli: nikt nie ma do niej dostępu przez API.
create table if not exists public.team_secrets (
  team_id     uuid primary key references public.teams (id) on delete cascade,
  group_hash  text not null,
  updated_at  timestamptz not null default now()
);

-- Konta zawodników: login, stan konta (user_id pusty = czeka na pierwsze logowanie),
-- losowy klucz, z którego powstaje sztuczny e-mail konta w Supabase Auth.
create table if not exists public.accounts (
  team_id     uuid not null references public.teams (id) on delete cascade,
  player_id   text not null check (player_id ~ '^[A-Za-z0-9_-]{1,40}$'),
  login       text not null check (login ~ '^[^[:space:]@/\\]{1,30}$'),
  auth_key    uuid not null unique default gen_random_uuid(),
  user_id     uuid unique references auth.users (id) on delete set null,
  is_stat     boolean not null default false,
  last_login  timestamptz,
  created_at  timestamptz not null default now(),
  primary key (team_id, player_id)
);
-- Login jest unikalny na całej stronie (logowanie bez kodu drużyny): indeksy tworzy plik 003.

-- Konta trenerów: logują się jak zawodnicy (login + hasło), bez e-maila.
-- Konto Auth ma sztuczny e-mail z losowego klucza. Hasło odzyskuje się kodem odzyskiwania
-- (w bazie tylko jego hash); pending_key to klucz nowego konta w trakcie odzyskiwania.
-- Login jest unikalny na całej stronie razem z loginami zawodników (pilnują tego funkcje i indeksy z pliku 003).
create table if not exists public.coaches (
  id             uuid primary key default gen_random_uuid(),
  team_id        uuid not null references public.teams (id) on delete cascade,
  login          text not null check (login ~ '^[^[:space:]@/\\]{1,30}$'),
  auth_key       uuid not null unique default gen_random_uuid(),
  user_id        uuid unique references auth.users (id) on delete set null,
  recovery_hash  text,
  pending_key    uuid unique,
  last_login     timestamptz,
  created_at     timestamptz not null default now()
);

-- Członkowie drużyny i ich role. Jedno konto Auth należy do jednej drużyny.
create table if not exists public.members (
  team_id     uuid not null references public.teams (id) on delete cascade,
  user_id     uuid not null unique references auth.users (id) on delete cascade,
  role        text not null check (role in ('coach', 'player')),
  player_id   text,
  created_at  timestamptz not null default now(),
  primary key (team_id, user_id),
  check ((role = 'coach' and player_id is null) or (role = 'player' and player_id is not null)),
  foreign key (team_id, player_id) references public.accounts (team_id, player_id) on delete cascade
);

-- Nieudane próby logowania (klucz: login małymi literami albo „T/<id drużyny>”), do blokady po 10 próbach w 15 minut.
create table if not exists public.login_attempts (
  id   bigint generated always as identity primary key,
  key  text not null,
  at   timestamptz not null default now()
);
create index if not exists login_attempts_key_at on public.login_attempts (key, at);

-- Dokumenty strony: te same kolekcje co w trybie lokalnym (spec, rozdział 12.2).
create table if not exists public.docs (
  team_id     uuid not null references public.teams (id) on delete cascade,
  coll        text not null check (coll in ('players', 'events', 'matches', 'rivals', 'cfg', 'checks', 'clips')),
  id          text not null check (id ~ '^[A-Za-z0-9_-]{1,40}$'),
  data        jsonb not null default '{}'::jsonb
              check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 1000000),
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  primary key (team_id, coll, id)
);

-- Głębokie scalanie obiektów JSON (jak deepMerge w app.js):
-- obiekty scalają się klucz po kluczu, każda inna wartość z „b” zastępuje tę z „a”.
create or replace function public.jsonb_deep_merge(a jsonb, b jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  out jsonb;
  k text;
begin
  if jsonb_typeof(a) is distinct from 'object' or jsonb_typeof(b) is distinct from 'object' then
    return b;
  end if;
  out := a;
  for k in select jsonb_object_keys(b) loop
    if out ? k then
      out := jsonb_set(out, array[k], public.jsonb_deep_merge(out -> k, b -> k));
    else
      out := out || jsonb_build_object(k, b -> k);
    end if;
  end loop;
  return out;
end
$$;
