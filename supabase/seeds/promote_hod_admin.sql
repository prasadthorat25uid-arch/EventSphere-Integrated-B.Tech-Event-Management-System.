-- Promote HOD Super Admin in Supabase Auth & Profiles
-- UUID: 3a82e2fa-246c-4b72-8add-b567e72837f4
-- Authorized HOD: Sachin Babulal Jadhav (hodibtech@sanjivani.edu.in)
-- Run in Supabase Dashboard -> SQL Editor AFTER running migrations 0001, 0002, and 0003.

-- 1. Set admin role securely in raw_app_meta_data (never user_metadata)
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
where id = '3a82e2fa-246c-4b72-8add-b567e72837f4';

-- 2. Create or update the matching HOD profile row in public.profiles
insert into public.profiles (
  id,
  full_name,
  prn,
  email,
  mobile,
  department,
  programme,
  branch_id,
  academic_year,
  semester,
  role,
  designation,
  mobile_verified,
  activation_status,
  is_active
)
values (
  '3a82e2fa-246c-4b72-8add-b567e72837f4',
  'Sachin Babulal Jadhav',
  'SUFAC001',
  'hodibtech@sanjivani.edu.in',
  '9823011001',
  'College of Engineering',
  'Integrated B.Tech',
  (select id from public.branches where code = 'CSE' limit 1),
  '2026-27',
  0,
  'admin',
  'Head of Department of Integrated Bachelor of Technology, School of Engineering and Technology',
  true,
  'active',
  true
)
on conflict (id) do update set
  full_name = excluded.full_name,
  email = excluded.email,
  role = 'admin',
  designation = excluded.designation,
  activation_status = 'active',
  is_active = true;
