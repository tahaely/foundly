-- Fictional, browse-only listings for the public demonstration.
insert into auth.users (id, aud, role, raw_user_meta_data, created_at, updated_at)
values ('10000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
  '{"display_name":"Foundly Demo"}', now(), now())
on conflict (id) do nothing;

insert into public.items (
  id, finder_id, title, description, category_id, tags, location, found_on, status, is_demo, created_at
) values
  ('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001',
   'Charcoal commuter backpack', 'A small gray backpack was left on a bench near the main entrance.',
   'bags', array['backpack', 'gray', 'campus'], 'University campus, Nouakchott',
   current_date, 'available', true, now() - interval '12 minutes'),
  ('20000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001',
   'Gourde isotherme bleue', 'Une gourde en acier bleu mat a été trouvée sur une table après le déjeuner.',
   'accessories', array['gourde', 'bleu', 'acier'], 'Cafétéria universitaire, Nouakchott',
   current_date, 'available', true, now() - interval '25 minutes'),
  ('20000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000001',
   'نظارة طبية بعلبة خضراء', 'عُثر على نظارة بإطار بني وعلبة خضراء على طاولة في قاعة المطالعة.',
   'accessories', array['نظارة', 'مكتبة', 'علبة'], 'مكتبة الحرم الجامعي، نواكشوط',
   current_date - 1, 'available', true, now() - interval '45 minutes'),
  ('20000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000001',
   'Casque audio sans fil', 'Un casque noir pliable a été récupéré sur un banc dans la salle d’attente.',
   'electronics', array['casque', 'audio', 'noir'], 'Gare routière, Nouakchott',
   current_date - 2, 'claimed', true, now() - interval '6 hours')
on conflict (id) do nothing;
