-- 006: Realtime dla tabeli docs, żeby zmiany przychodziły do wszystkich na żywo.
-- Realtime pilnuje RLS: każdy dostaje tylko zmiany dokumentów, które może czytać.
-- Plik można wkleić ponownie bez błędu.

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'docs'
  ) then
    alter publication supabase_realtime add table public.docs;
  end if;
end
$$;
