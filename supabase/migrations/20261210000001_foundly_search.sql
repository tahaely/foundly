-- Index only public fields. Keep the searchable document current across all writers.
alter table public.items add column search_document tsvector;

create function public.update_foundly_search_document()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.search_document :=
    setweight(to_tsvector('english'::regconfig, new.title), 'A')
    || setweight(to_tsvector('english'::regconfig, array_to_string(new.tags, ' ')), 'B')
    || setweight(to_tsvector('english'::regconfig, new.description || ' ' || new.location), 'C');
  return new;
end;
$$;
revoke all on function public.update_foundly_search_document() from public, anon, authenticated;

create trigger foundly_search_document
before insert or update of title, tags, description, location on public.items
for each row execute function public.update_foundly_search_document();

update public.items set title = title;
alter table public.items alter column search_document set not null;
create index foundly_items_search_gin on public.items using gin (search_document);

create or replace function public.search_items(
  p_query text default null, p_category text default null,
  p_location text default null, p_status text default null
)
returns setof public.items language sql stable security invoker set search_path = '' as $$
  select i.* from public.items i
  where (nullif(btrim(p_category), '') is null or i.category_id = btrim(p_category))
    and (nullif(btrim(p_status), '') is null or i.status = btrim(p_status))
    and (nullif(btrim(p_location), '') is null or strpos(lower(i.location), lower(btrim(p_location))) > 0)
    and (nullif(btrim(p_query), '') is null
      or i.search_document @@ websearch_to_tsquery('english'::regconfig, left(btrim(p_query), 200)))
  order by i.created_at desc, i.id desc;
$$;
