-- Where an activity came from (Justin, Dec 26): his own, adapted, or as he found it, and from whom. Applied to the test database Dec 26.
-- Empty means nobody has said yet, which is different from "my own".
alter table public.activities
  add column source_kind text check (source_kind in ('own', 'adapted', 'found')),
  add column source_from text check (length(source_from) <= 200),
  add column source_url text check (length(source_url) <= 500 and source_url ~* '^https?://'),
  add column source_change text check (length(source_change) <= 500);
grant select (source_kind, source_from, source_url, source_change), insert (source_kind, source_from, source_url, source_change),
  update (source_kind, source_from, source_url, source_change) on public.activities to authenticated;

-- As in 073, plus the source. Only included once it's filled, so every existing copy keeps its content hash.
-- All four go together, blanks too: changing "adapted" to "my own" then clears the old credit in every club.
create or replace function private.activity_content(a public.activities) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'name', a.name, 'block', a.block, 'block2', a.block2, 'kind', a.kind, 'objective', a.objective,
    'coaching_points', a.coaching_points, 'setup', a.setup, 'rules', a.rules, 'scoring', a.scoring,
    'progressions', a.progressions, 'regressions', a.regressions, 'equipment', a.equipment, 'space', a.space,
    'players_min', a.players_min, 'players_max', a.players_max, 'minutes', a.minutes, 'levels', to_jsonb(a.levels),
    'ages', to_jsonb(a.ages), 'diagram', a.diagram, 'diagram_caption', a.diagram_caption,
    'width_yd', a.width_yd, 'length_yd', a.length_yd, 'anchor', a.anchor, 'full_goals', a.full_goals,
    'small_goals', a.small_goals, 'keeper', a.keeper, 'zones', to_jsonb(a.zones), 'thirds', to_jsonb(a.thirds),
    'skills', to_jsonb(a.skills))
  || case when a.coaching_points_2 is not null then jsonb_build_object('coaching_points_2', a.coaching_points_2) else '{}'::jsonb end
  || case when a.headline is not null then jsonb_build_object('headline', a.headline) else '{}'::jsonb end
  || case when a.action_line is not null then jsonb_build_object('action_line', a.action_line) else '{}'::jsonb end
  || case when a.drawing is not null then jsonb_build_object('drawing', a.drawing) else '{}'::jsonb end
  || case when a.source_kind is not null then jsonb_build_object('source_kind', a.source_kind, 'source_from', a.source_from,
       'source_url', a.source_url, 'source_change', a.source_change) else '{}'::jsonb end $$;

-- As before, with one guard: the starter file has no sources, so publishing it must not wipe the ones added in the app.
create or replace function public.publish_library(rows jsonb, retire_missing boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare r jsonb; c jsonb; cur public.library_master; changed int := 0; added int := 0; retired int := 0;
begin
  if not exists (select 1 from public.standard_editors e where e.user_id = (select auth.uid())) then
    raise exception 'Only the library editor publishes.'; end if;
  for r in select * from jsonb_array_elements(rows) loop
    c := private.activity_content(jsonb_populate_record(null::public.activities, r));
    select * into cur from public.library_master where slug = r->>'slug';
    if cur.content ? 'source_kind' and not c ? 'source_kind' then
      c := c || jsonb_build_object('source_kind', cur.content->'source_kind', 'source_from', cur.content->'source_from',
        'source_url', cur.content->'source_url', 'source_change', cur.content->'source_change'); end if;
    if cur.slug is null then
      insert into public.library_master (slug, content) values (r->>'slug', c); added := added + 1;
    elsif cur.content is distinct from c or cur.retired then
      update public.library_master set content = c, version = cur.version + 1, retired = false, updated_at = now() where slug = cur.slug;
      changed := changed + 1;
    end if;
  end loop;
  if retire_missing then
    update public.library_master set retired = true, version = version + 1, updated_at = now()
      where not retired and slug not in (select x->>'slug' from jsonb_array_elements(rows) x);
    get diagnostics retired = row_count;
  end if;
  return jsonb_build_object('added', added, 'changed', changed, 'retired', retired);
end $function$;
