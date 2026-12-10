-- A display profile for local fixtures. The account has no login credentials.
insert into auth.users (id, aud, role, raw_user_meta_data, created_at, updated_at)
values ('10000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
  '{"display_name":"Foundly Demo"}', now(), now())
on conflict (id) do nothing;

insert into public.items (
  id, finder_id, title, description, category_id, tags, location, found_on, status, is_demo, created_at
) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001',
   'Wireless earbuds case', 'Found near the library entrance.', 'electronics',
   array['earbuds', 'case'], 'Central Library', current_date - 1, 'available', true, now() - interval '1 hours'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001',
   'Set of keys', 'A small keyring found on a park bench.', 'keys',
   array['keyring'], 'Riverside Park', current_date - 2, 'available', true, now() - interval '2 hours'),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001',
   'Canvas tote bag', 'Picked up beside the ticket machines.', 'bags',
   array['tote', 'canvas'], 'Central Station', current_date - 3, 'available', true, now() - interval '3 hours'),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001',
   'Blue scarf', 'Found near the entrance and since reunited with its owner.', 'clothing',
   array['scarf', 'blue'], 'Community Centre', current_date - 5, 'returned', true, now() - interval '5 hours')
on conflict (id) do nothing;
