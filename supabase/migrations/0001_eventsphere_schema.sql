-- EventSphere – Integrated B.Tech Event Management System
-- SANJIVANI UNIVERSITY | COLLEGE OF ENGINEERING | DEPARTMENT OF INTEGRATED B.TECH
-- Run this migration in Supabase SQL Editor to provision the PostgreSQL schema and RLS policies.

-- 1. Branches (CSE, AIML, and admin-configurable additional branches)
create table if not exists public.branches (
  id bigint generated always as identity primary key,
  code text not null unique,
  name text not null unique,
  is_core boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 2. User profiles linked to Supabase Auth users
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  prn text not null unique,
  email text not null unique,
  mobile text not null,
  department text not null default 'College of Engineering',
  programme text not null default 'Integrated B.Tech',
  branch_id bigint references public.branches (id),
  academic_year text not null default '2026-27',
  semester integer not null check (semester between 0 and 10) default 1,
  role text not null check (role in ('student', 'coordinator', 'admin')) default 'student',
  designation text not null default 'Integrated B.Tech Student',
  photo_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. Clubs & Committees
create table if not exists public.clubs (
  id bigint generated always as identity primary key,
  code text not null unique,
  name text not null unique,
  category text not null,
  description text not null default '',
  faculty_advisor text not null default '',
  student_lead text not null default '',
  member_count integer not null default 0 check (member_count >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 4. Department Events
create table if not exists public.events (
  id bigint generated always as identity primary key,
  title text not null,
  slug text not null unique,
  category text not null check (
    category in (
      'Technical Events',
      'Coding Competitions',
      'Hackathons',
      'AI & ML Workshops',
      'Cybersecurity Events',
      'Research & Innovation',
      'Seminars and Guest Lectures',
      'Cultural Events',
      'Sports Events',
      'Club Activities',
      'Department Activities',
      'Industrial Visits'
    )
  ),
  description text not null default '',
  venue text not null,
  event_date date not null,
  start_time time not null default '10:00',
  end_time time not null default '13:00',
  registration_deadline date not null,
  max_participants integer not null default 100 check (max_participants > 0),
  club_id bigint references public.clubs (id) on delete set null,
  eligible_branches jsonb not null default '[]'::jsonb,
  eligible_semesters jsonb not null default '[]'::jsonb,
  accent_color text not null default '#1B365D',
  certificate_template_url text,
  certificate_signatory_name text not null default 'Sachin Babulal Jadhav',
  certificate_signatory_title text not null default 'Head of Department of Integrated Bachelor of Technology',
  status text not null check (status in ('draft', 'published', 'completed', 'cancelled')) default 'published',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- 5. Event Coordinators
create table if not exists public.event_coordinators (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  assigned_role text not null default 'Event Coordinator',
  assigned_at timestamptz not null default now(),
  unique (event_id, user_id)
);

-- 6. Registrations & QR Attendance
create table if not exists public.registrations (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.events (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  qr_token text not null unique,
  status text not null check (status in ('registered', 'cancelled')) default 'registered',
  attendance_status text not null check (attendance_status in ('pending', 'present', 'absent')) default 'pending',
  attendance_verified_at timestamptz,
  attendance_verified_by uuid references public.profiles (id) on delete set null,
  registered_at timestamptz not null default now(),
  unique (event_id, student_id)
);

-- 7. Event Participation Photographs
create table if not exists public.participation_photos (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.events (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  registration_id bigint references public.registrations (id) on delete set null,
  image_url text not null,
  caption text not null default '',
  status text not null check (status in ('pending', 'approved', 'rejected')) default 'pending',
  review_note text not null default '',
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  uploaded_at timestamptz not null default now()
);

-- 8. Certificates
create table if not exists public.certificates (
  id bigint generated always as identity primary key,
  certificate_code text not null unique,
  event_id bigint not null references public.events (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  registration_id bigint not null references public.registrations (id) on delete cascade,
  title text not null,
  status text not null check (status in ('pending', 'approved', 'rejected')) default 'pending',
  file_url text,
  issue_note text not null default '',
  issued_by uuid references public.profiles (id) on delete set null,
  issued_at timestamptz,
  requested_at timestamptz not null default now(),
  unique (event_id, student_id)
);

-- Foreign key & query indexes
create index if not exists idx_profiles_branch_id on public.profiles (branch_id);
create index if not exists idx_events_club_id on public.events (club_id);
create index if not exists idx_events_status_date on public.events (status, event_date);
create index if not exists idx_event_coordinators_user_id on public.event_coordinators (user_id);
create index if not exists idx_registrations_student_id on public.registrations (student_id);
create index if not exists idx_registrations_event_id on public.registrations (event_id);
create index if not exists idx_participation_photos_student_id on public.participation_photos (student_id);
create index if not exists idx_participation_photos_event_id on public.participation_photos (event_id);
create index if not exists idx_certificates_student_id on public.certificates (student_id);
create index if not exists idx_certificates_event_id on public.certificates (event_id);

-- Helper check using app_metadata (never user_metadata)
-- Note: Assign admin role via Supabase Dashboard or service role:
-- update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb where email = 'hodibtech@sanjivani.edu.in';

-- Enable Row Level Security on every exposed public table
alter table public.branches enable row level security;
alter table public.profiles enable row level security;
alter table public.clubs enable row level security;
alter table public.events enable row level security;
alter table public.event_coordinators enable row level security;
alter table public.registrations enable row level security;
alter table public.participation_photos enable row level security;
alter table public.certificates enable row level security;

-- Branches: readable by all, writable by admins
create policy "branches_select_active" on public.branches
  for select to anon, authenticated
  using (is_active = true or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "branches_admin_manage" on public.branches
  for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Clubs: readable by all, writable by admins
create policy "clubs_select_active" on public.clubs
  for select to anon, authenticated
  using (is_active = true or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "clubs_admin_manage" on public.clubs
  for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Events: published/completed readable publicly; full management for admins
create policy "events_select_public" on public.events
  for select to anon, authenticated
  using (
    status in ('published', 'completed')
    or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "events_admin_manage" on public.events
  for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Profiles: users read/update own profile; admins read/manage all
create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated
  using (
    (select auth.uid()) = id
    or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = id and role = 'student');

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id and role = 'student');

create policy "profiles_admin_update" on public.profiles
  for update to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Event coordinators: visible to assigned user and admins; writable by admins
create policy "coordinators_select_own_or_admin" on public.event_coordinators
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "coordinators_admin_manage" on public.event_coordinators
  for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Registrations: student sees own; event coordinator sees assigned event; admin sees/manages all
create policy "registrations_select_scoped" on public.registrations
  for select to authenticated
  using (
    (select auth.uid()) = student_id
    or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or exists (
      select 1 from public.event_coordinators ec
      where ec.event_id = registrations.event_id and ec.user_id = (select auth.uid())
    )
  );

create policy "registrations_insert_own" on public.registrations
  for insert to authenticated
  with check ((select auth.uid()) = student_id);

create policy "registrations_update_coordinator_or_admin" on public.registrations
  for update to authenticated
  using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or exists (
      select 1 from public.event_coordinators ec
      where ec.event_id = registrations.event_id and ec.user_id = (select auth.uid())
    )
  )
  with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or exists (
      select 1 from public.event_coordinators ec
      where ec.event_id = registrations.event_id and ec.user_id = (select auth.uid())
    )
  );

-- Participation photos: student reads/inserts own; admins review all
create policy "photos_select_own_or_admin" on public.participation_photos
  for select to authenticated
  using (
    (select auth.uid()) = student_id
    or status = 'approved'
    or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "photos_insert_own" on public.participation_photos
  for insert to authenticated
  with check ((select auth.uid()) = student_id and status = 'pending');

create policy "photos_admin_update" on public.participation_photos
  for update to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Certificates: approved readable publicly (verification portal); own readable by student; managed by admin
create policy "certificates_select_verified_or_own" on public.certificates
  for select to anon, authenticated
  using (
    status = 'approved'
    or (select auth.uid()) = student_id
    or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "certificates_insert_request" on public.certificates
  for insert to authenticated
  with check ((select auth.uid()) = student_id and status = 'pending');

create policy "certificates_admin_manage" on public.certificates
  for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Seed core Integrated B.Tech branches
insert into public.branches (code, name, is_core, is_active) values
  ('CSE', 'Computer Science and Engineering (CSE)', true, true),
  ('AIML', 'Artificial Intelligence and Machine Learning (AIML)', true, true),
  ('DS', 'Data Science (DS)', false, true),
  ('CYB', 'Cybersecurity & Digital Forensics', false, true)
on conflict (code) do nothing;

-- Seed department clubs
insert into public.clubs (code, name, category, description, faculty_advisor, student_lead, member_count) values
  ('SIBSA', 'Sanjivani Integrated B.Tech Students'' Association (SIBSA)', 'Department-Level Committee', 'Official apex student-led committee of the Department of Integrated B.Tech coordinating flagship technical, academic, cultural, and sports initiatives.', 'Sachin Babulal Jadhav', 'SIBSA President', 320),
  ('SU-COD', 'CodeForge Developers Club', 'Technical & Coding', 'Competitive programming, open-source sprints, and peer mentorship.', 'Prof. Milind Pawar', 'Aarav Patil', 142),
  ('SU-AIML', 'NeuralNex AI & ML Society', 'Artificial Intelligence', 'Deep learning study jams, generative AI labs, and Kaggle research challenges.', 'Prof. Sneha Deshmukh', 'Diya Sharma', 128),
  ('SU-CYB', 'CyberShield Security Guild', 'Cybersecurity', 'Capture the Flag (CTF) teams, ethical hacking workshops, and network defense drills.', 'Prof. Vivek Gokhale', 'Pranav Shinde', 86),
  ('SU-RES', 'InnovateX Research & IP Cell', 'Research & Innovation', 'Undergraduate paper publishing, patent drafting clinics, and Smart India Hackathon readiness.', 'Sachin Babulal Jadhav', 'Ananya Kulkarni', 74),
  ('SU-CUL', 'Spandan Cultural & Arts Forum', 'Cultural & Sports', 'Annual fests, performing arts, photography, music, and student wellness initiatives.', 'Prof. Madhuri Joshi', 'Tanvi Gaikwad', 165),
  ('SU-SPT', 'Sanjivani Athletics Committee', 'Cultural & Sports', 'Inter-department cricket, football, badminton, and indoor sports championships.', 'Prof. Santosh Naik', 'Omkar Sawant', 110)
on conflict (code) do nothing;
