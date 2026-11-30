-- Run once in a new Supabase project's SQL Editor.
create table public.wall_editors (
  room text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key(room,user_id)
);
alter table public.wall_editors enable row level security;
create policy "Editors see their own membership" on public.wall_editors
  for select to authenticated using (user_id = (select auth.uid()));
grant select on public.wall_editors to authenticated;
revoke all on public.wall_editors from anon;
revoke insert, update, delete on public.wall_editors from authenticated;

create table public.wall_items (
  room text not null check (length(room) between 1 and 80),
  id text not null check (length(id) between 1 and 140),
  data jsonb not null check (jsonb_typeof(data)='object' and data->>'id'=id and octet_length(data::text)<200000),
  primary key(room,id)
);
alter table public.wall_items enable row level security;
create policy "Public professor view" on public.wall_items for select to anon,authenticated using (true);
create policy "Members insert evidence" on public.wall_items for insert to authenticated
  with check (exists(select 1 from public.wall_editors e where e.room=wall_items.room and e.user_id=(select auth.uid())));
create policy "Members update evidence" on public.wall_items for update to authenticated
  using (exists(select 1 from public.wall_editors e where e.room=wall_items.room and e.user_id=(select auth.uid())))
  with check (exists(select 1 from public.wall_editors e where e.room=wall_items.room and e.user_id=(select auth.uid())));
grant select on public.wall_items to anon,authenticated;
grant insert,update on public.wall_items to authenticated;
revoke delete on public.wall_items from anon,authenticated;
-- Deletes are synchronized tombstones in data.deleted, never SQL DELETE.
alter publication supabase_realtime add table public.wall_items;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('wall-photos','wall-photos',true,2097152,array['image/jpeg']);
create policy "Members upload photos" on storage.objects for insert to authenticated
  with check (bucket_id='wall-photos' and exists (
    select 1 from public.wall_editors e where e.room=(storage.foldername(name))[1] and e.user_id=(select auth.uid())
  ));
-- Public bucket serves photographs to professor viewers. No anonymous upload.
-- STEP AFTER CREATING THE SHARED AUTH USER: replace the UUID and run separately:
-- insert into public.wall_editors(room,user_id) values ('arch090','PASTE-USER-UUID-HERE');
