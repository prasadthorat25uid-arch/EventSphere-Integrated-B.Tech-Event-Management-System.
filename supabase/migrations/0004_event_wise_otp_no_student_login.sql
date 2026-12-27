-- EventSphere – Section 14: Event-Wise Student Registration with Email OTP
-- NO Permanent Student Accounts / Passwords / Login History
-- Run in Supabase SQL Editor after 0001, 0002, and 0003 migrations.

create table if not exists public.event_registrations (
  id bigint generated always as identity primary key,
  registration_code text not null unique,
  event_id bigint not null references public.events (id) on delete cascade,
  full_name text not null,
  prn_number text not null,
  email text not null,
  contact_number text not null,
  department text not null default 'College of Engineering',
  branch text not null,
  academic_year text not null default '2026-27',
  qr_token text not null unique,
  registration_status text not null check (registration_status in ('confirmed', 'cancelled')) default 'confirmed',
  attendance_status text not null check (attendance_status in ('pending', 'present', 'absent')) default 'pending',
  attendance_verified_at timestamptz,
  attendance_verified_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (event_id, prn_number)
);

create table if not exists public.student_otp_verifications (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.events (id) on delete cascade,
  prn_number text not null,
  email text not null,
  purpose text not null check (purpose in ('register', 'retrieve_pass')) default 'register',
  payload_json jsonb not null default '{}'::jsonb,
  otp_hash text not null,
  expires_at timestamptz not null,
  verified_at timestamptz,
  attempt_count integer not null default 0,
  last_sent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.student_event_sessions (
  id bigint generated always as identity primary key,
  event_registration_id bigint not null references public.event_registrations (id) on delete cascade,
  session_token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.event_feedback (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.events (id) on delete cascade,
  event_registration_id bigint not null references public.event_registrations (id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comments text not null default '',
  submitted_at timestamptz not null default now(),
  unique (event_id, event_registration_id)
);

create index if not exists idx_ev_reg_event_prn on public.event_registrations (event_id, prn_number);
create index if not exists idx_ev_reg_email on public.event_registrations (email);
create index if not exists idx_st_otp_lookup on public.student_otp_verifications (event_id, email, prn_number);
create index if not exists idx_st_sess_hash on public.student_event_sessions (session_token_hash);
create index if not exists idx_ev_fb_event on public.event_feedback (event_id);

-- Strict RLS: private student registrations & OTPs are NEVER publicly exposed
alter table public.event_registrations enable row level security;
alter table public.student_otp_verifications enable row level security;
alter table public.student_event_sessions enable row level security;
alter table public.event_feedback enable row level security;

-- Only HOD/Admins and assigned event coordinators can view event registrations
create policy "event_registrations_staff_select" on public.event_registrations
  for select to authenticated
  using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or exists (
      select 1 from public.event_coordinators ec
      where ec.event_id = event_registrations.event_id and ec.user_id = (select auth.uid())
    )
  );

create policy "event_registrations_staff_update" on public.event_registrations
  for update to authenticated
  using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or exists (
      select 1 from public.event_coordinators ec
      where ec.event_id = event_registrations.event_id and ec.user_id = (select auth.uid())
    )
  )
  with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or exists (
      select 1 from public.event_coordinators ec
      where ec.event_id = event_registrations.event_id and ec.user_id = (select auth.uid())
    )
  );

-- Feedback viewable by staff only; inserted strictly via server-side OTP session handler
create policy "event_feedback_staff_select" on public.event_feedback
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- student_otp_verifications and student_event_sessions have NO anon/authenticated policies:
-- They are strictly server-side only (accessed by Edge Functions / service_role).
