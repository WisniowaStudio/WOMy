-- 005: prywatny bucket Storage „clips” na filmy z Highlights i jego polityki.
-- Ścieżka pliku: <team_id>/<id>.<rozszerzenie>, limit 50 MB, tylko video/*.
-- Członkowie drużyny czytają i wgrywają pliki w folderze swojej drużyny,
-- usuwają swoje (wgrane przez siebie albo z filmu podpisanego ich id), trener usuwa wszystkie.
-- Plik można wkleić ponownie bez błędu.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clips', 'clips', false, 52428800, array['video/*'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists womy_clips_select on storage.objects;
create policy womy_clips_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'clips'
    and (storage.foldername(name))[1] = (select public.my_team())::text
  );

drop policy if exists womy_clips_insert on storage.objects;
create policy womy_clips_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'clips'
    and (storage.foldername(name))[1] = (select public.my_team())::text
  );

drop policy if exists womy_clips_delete on storage.objects;
create policy womy_clips_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'clips'
    and (storage.foldername(name))[1] = (select public.my_team())::text
    and (
      (select public.my_role()) = 'coach'
      or owner_id = (select auth.uid())::text
      or exists (
        select 1 from public.docs d
         where d.team_id = (select public.my_team())
           and d.coll = 'clips'
           and d.data ->> 'path' = storage.objects.name
           and d.data ->> 'by' = (select public.my_player())
      )
    )
  );
