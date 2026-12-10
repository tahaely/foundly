alter table public.items
  add constraint foundly_public_description_length check (char_length(btrim(description)) between 1 and 3000),
  add constraint foundly_location_length check (char_length(location) <= 160),
  add constraint foundly_tag_limits check (cardinality(tags) <= 12 and char_length(array_to_string(tags, ',')) <= 480);

alter table public.item_private_details
  add constraint foundly_private_note_length check (char_length(details) <= 4000);

alter table public.claims
  add constraint foundly_claim_explanation_length check (char_length(explanation) <= 4000),
  add constraint foundly_claim_details_length check (char_length(btrim(details)) between 1 and 4000),
  add constraint foundly_claim_evidence_length check (char_length(evidence) <= 4000);

create function public.limit_foundly_requests()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor uuid;
  recent bigint;
  request_limit integer;
begin
  if tg_table_name = 'items' then
    actor := new.finder_id;
  elsif tg_table_name = 'claims' then
    actor := new.claimant_id;
  else
    actor := new.sender_id;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(tg_table_name || ':' || actor::text, 58));
  if tg_table_name = 'items' then
    request_limit := 12;
    select count(*) into recent from public.items
      where finder_id = actor and created_at > now() - interval '1 hour';
  elsif tg_table_name = 'claims' then
    request_limit := 24;
    select count(*) into recent from public.claims
      where claimant_id = actor and created_at > now() - interval '1 hour';
  else
    request_limit := 90;
    select count(*) into recent from public.messages
      where sender_id = actor and created_at > now() - interval '10 minutes';
  end if;

  if recent >= request_limit then
    raise exception 'Too many requests. Try again later.' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function public.limit_foundly_requests() from public, anon, authenticated;

create index foundly_messages_sender_created_idx on public.messages (sender_id, created_at);

create trigger foundly_limit_item_creation before insert on public.items
  for each row execute function public.limit_foundly_requests();
create trigger foundly_limit_claim_creation before insert on public.claims
  for each row execute function public.limit_foundly_requests();
create trigger foundly_limit_message_creation before insert on public.messages
  for each row execute function public.limit_foundly_requests();
