create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80)
);

create table public.categories (
  id text primary key,
  name text not null
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  finder_id uuid not null references public.profiles(id),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null,
  category_id text not null references public.categories(id),
  tags text[] not null default '{}',
  location text not null check (btrim(location) <> ''),
  found_on date not null,
  status text not null default 'available' check (status in ('available', 'claimed', 'returned')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.item_images (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  path text not null,
  unique (item_id, path)
);

create table public.item_private_details (
  item_id uuid primary key references public.items(id) on delete cascade,
  details text not null
);

create table public.claims (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  claimant_id uuid not null references public.profiles(id),
  explanation text not null check (btrim(explanation) <> ''),
  details text not null default '',
  evidence text not null default '',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now()
);

create unique index claims_one_active_per_claimant
  on public.claims (item_id, claimant_id) where status in ('pending', 'accepted');
create unique index claims_one_accepted_per_item
  on public.claims (item_id) where status = 'accepted';
create index items_finder_idx on public.items (finder_id);
create index items_created_idx on public.items (created_at desc, id desc);
create index claims_item_idx on public.claims (item_id);
create index claims_claimant_idx on public.claims (claimant_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.claims(id) on delete cascade,
  sender_id uuid not null references public.profiles(id),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index messages_claim_created_idx on public.messages (claim_id, created_at);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  claim_id uuid not null references public.claims(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  kind text not null check (kind in ('claim_submitted', 'claim_accepted', 'claim_rejected', 'message_sent', 'item_returned')),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_created_idx on public.notifications (user_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.items enable row level security;
alter table public.item_images enable row level security;
alter table public.item_private_details enable row level security;
alter table public.claims enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;

revoke all on public.profiles, public.categories, public.items, public.item_images,
  public.item_private_details, public.claims, public.messages, public.notifications
  from public, anon, authenticated;
grant select on public.profiles, public.categories, public.items, public.item_images to anon, authenticated;
grant select on public.item_private_details, public.claims, public.messages, public.notifications to authenticated;
grant update (display_name) on public.profiles to authenticated;

create policy "Public display names" on public.profiles for select to anon, authenticated using (true);
create policy "Update own display name" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "Public categories" on public.categories for select to anon, authenticated using (true);
create policy "Public items" on public.items for select to anon, authenticated using (true);
create policy "Public item images" on public.item_images for select to anon, authenticated using (true);
create policy "Finder reads private details" on public.item_private_details for select to authenticated
  using (exists (
    select 1 from public.items i
    where i.id = item_id and i.finder_id = (select auth.uid())
  ));
create policy "Claim participants read claims" on public.claims for select to authenticated
  using (claimant_id = (select auth.uid()) or exists (
    select 1 from public.items i
    where i.id = item_id and i.finder_id = (select auth.uid())
  ));
create policy "Claim participants read messages" on public.messages for select to authenticated
  using (exists (select 1 from public.claims c where c.id = claim_id));
create policy "Recipients read notifications" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));

create function public.create_foundly_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(left(btrim(new.raw_user_meta_data ->> 'display_name'), 80), ''), 'Foundly member'))
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.create_foundly_profile() from public, anon, authenticated;
create trigger create_foundly_profile
  after insert on auth.users for each row execute function public.create_foundly_profile();

insert into public.profiles (id, display_name)
select id, coalesce(nullif(left(btrim(raw_user_meta_data ->> 'display_name'), 80), ''), 'Foundly member')
from auth.users
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-photos', 'item-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "Public item photos" on storage.objects for select to anon, authenticated
  using (bucket_id = 'item-photos');
create policy "Upload own item photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'item-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Update own item photos" on storage.objects for update to authenticated
  using (bucket_id = 'item-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'item-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Delete own item photos" on storage.objects for delete to authenticated
  using (bucket_id = 'item-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

alter publication supabase_realtime add table public.messages, public.claims, public.notifications, public.items;

insert into public.categories (id, name) values
  ('electronics', 'Electronics'), ('accessories', 'Accessories'), ('bags', 'Bags'),
  ('cards', 'Cards'), ('keys', 'Keys'), ('clothing', 'Clothing'), ('other', 'Other');

create function public.publish_item(
  p_title text, p_description text, p_category_id text, p_tags text[],
  p_location text, p_found_on date, p_images text[], p_details text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  published_id uuid;
begin
  if actor is null then
    raise exception 'Sign in to publish an item' using errcode = '42501';
  end if;

  if cardinality(p_images) > 5 then
    raise exception 'You can attach up to five photos' using errcode = '22023';
  end if;
  if p_found_on > current_date then
    raise exception 'The discovery date cannot be in the future' using errcode = '22023';
  end if;

  if exists (
    select 1 from unnest(p_images) as image(path)
    where split_part(image.path, '/', 1) is distinct from actor::text
       or not exists (
         select 1 from storage.objects o
         where o.bucket_id = 'item-photos' and o.name = image.path
       )
  ) then
    raise exception 'Each photo must be uploaded under your item-photos folder' using errcode = '22023';
  end if;

  insert into public.items (finder_id, title, description, category_id, tags, location, found_on)
  values (actor, btrim(p_title), coalesce(btrim(p_description), ''), p_category_id,
    coalesce(p_tags, '{}'), btrim(p_location), p_found_on)
  returning id into published_id;

  insert into public.item_images (item_id, path)
  select distinct published_id, image.path from unnest(p_images) as image(path);

  insert into public.item_private_details (item_id, details)
  values (published_id, coalesce(p_details, ''));

  return published_id;
end;
$$;

create function public.search_items(
  p_query text default null, p_category text default null,
  p_location text default null, p_status text default null
)
returns setof public.items language sql stable security invoker set search_path = '' as $$
  select i.* from public.items i
  where (nullif(btrim(p_category), '') is null or i.category_id = btrim(p_category))
    and (nullif(btrim(p_status), '') is null or i.status = btrim(p_status))
    and (nullif(btrim(p_location), '') is null or strpos(lower(i.location), lower(btrim(p_location))) > 0)
    and (
      nullif(btrim(p_query), '') is null
      or strpos(lower(concat_ws(' ', i.title, i.description, i.location, array_to_string(i.tags, ' '))),
        lower(btrim(p_query))) > 0
    )
  order by i.created_at desc, i.id desc;
$$;

create function public.submit_claim(
  p_item_id uuid, p_explanation text, p_details text, p_evidence text
)
returns public.claims language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target public.items;
  submitted public.claims;
begin
  if actor is null then
    raise exception 'Sign in to submit a claim' using errcode = '42501';
  end if;

  select i.* into target from public.items i where i.id = p_item_id for no key update;
  if not found or target.status <> 'available' or target.is_demo then
    raise exception 'This item is unavailable for claims' using errcode = '22023';
  end if;
  if target.finder_id = actor then
    raise exception 'You cannot claim your own item' using errcode = '42501';
  end if;

  insert into public.claims (item_id, claimant_id, explanation, details, evidence)
  values (target.id, actor, btrim(p_explanation), coalesce(p_details, ''), coalesce(p_evidence, ''))
  returning * into submitted;
  insert into public.notifications (user_id, claim_id, item_id, kind)
  values (target.finder_id, submitted.id, target.id, 'claim_submitted');
  return submitted;
end;
$$;

create function public.decide_claim(p_claim_id uuid, p_decision text)
returns public.claims language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target public.items;
  decided public.claims;
  decision text;
begin
  if actor is null then
    raise exception 'Sign in to decide a claim' using errcode = '42501';
  end if;

  decision := case p_decision
    when 'accept' then 'accepted' when 'accepted' then 'accepted'
    when 'reject' then 'rejected' when 'rejected' then 'rejected'
  end;
  if decision is null then
    raise exception 'Decision must be accepted or rejected' using errcode = '22023';
  end if;

  select i.* into target
  from public.items i join public.claims c on c.item_id = i.id
  where c.id = p_claim_id and i.finder_id = actor
  for no key update of i;
  if not found then
    raise exception 'Only the finder can decide this claim' using errcode = '42501';
  end if;

  if target.status <> 'available' then
    raise exception 'This item is unavailable for claim decisions' using errcode = '22023';
  end if;
  update public.claims set status = decision
  where id = p_claim_id and status = 'pending'
  returning * into decided;
  if not found then
    raise exception 'Only pending claims can be decided' using errcode = '22023';
  end if;

  insert into public.notifications (user_id, claim_id, item_id, kind)
  values (decided.claimant_id, decided.id, target.id, 'claim_' || decision);

  if decision = 'accepted' then
    update public.items set status = 'claimed' where id = target.id;
    with rejected as (
      update public.claims set status = 'rejected'
      where item_id = target.id and status = 'pending'
      returning id, claimant_id
    )
    insert into public.notifications (user_id, claim_id, item_id, kind)
    select claimant_id, id, target.id, 'claim_rejected' from rejected;
  end if;
  return decided;
end;
$$;

create function public.return_item(p_item_id uuid)
returns public.items language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  returned public.items;
begin
  if actor is null then
    raise exception 'Sign in to mark an item returned' using errcode = '42501';
  end if;
  update public.items set status = 'returned'
  where id = p_item_id and finder_id = actor and status = 'claimed'
  returning * into returned;
  if not found then
    raise exception 'Only the finder can mark a claimed item returned' using errcode = '22023';
  end if;

  insert into public.notifications (user_id, claim_id, item_id, kind)
  select c.claimant_id, c.id, returned.id, 'item_returned'
  from public.claims c where c.item_id = returned.id and c.status = 'accepted';
  return returned;
end;
$$;

create function public.send_message(p_claim_id uuid, p_body text)
returns public.messages language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  finder uuid;
  target public.claims;
  sent public.messages;
begin
  if actor is null then
    raise exception 'Sign in to send a message' using errcode = '42501';
  end if;

  select c.* into target
  from public.claims c join public.items i on i.id = c.item_id
  where c.id = p_claim_id and actor in (i.finder_id, c.claimant_id)
  for share of c;
  if not found then
    raise exception 'Only claim participants can send messages' using errcode = '42501';
  end if;
  select i.finder_id into finder from public.items i where i.id = target.item_id;
  if target.status = 'rejected' then
    raise exception 'Messaging is closed for rejected claims' using errcode = '22023';
  end if;

  insert into public.messages (claim_id, sender_id, body)
  values (target.id, actor, btrim(p_body))
  returning * into sent;
  insert into public.notifications (user_id, claim_id, item_id, kind)
  values (case when actor = finder then target.claimant_id else finder end,
    target.id, target.item_id, 'message_sent');
  return sent;
end;
$$;

create function public.mark_notifications_read()
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then
    raise exception 'Sign in to mark notifications read' using errcode = '42501';
  end if;
  update public.notifications set read_at = now()
  where user_id = actor and read_at is null;
end;
$$;

revoke all on function public.publish_item(text, text, text, text[], text, date, text[], text),
  public.search_items(text, text, text, text), public.submit_claim(uuid, text, text, text),
  public.decide_claim(uuid, text), public.return_item(uuid), public.send_message(uuid, text),
  public.mark_notifications_read() from public, anon, authenticated;
grant execute on function public.search_items(text, text, text, text) to anon, authenticated;
grant execute on function public.publish_item(text, text, text, text[], text, date, text[], text),
  public.submit_claim(uuid, text, text, text), public.decide_claim(uuid, text), public.return_item(uuid),
  public.send_message(uuid, text), public.mark_notifications_read() to authenticated;
