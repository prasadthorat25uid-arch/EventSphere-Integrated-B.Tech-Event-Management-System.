-- EventSphere – HOD Student Password Reset & Account Management
-- Authorized HOD: Sachin Babulal Jadhav (hodibtech@sanjivani.edu.in)
-- Run in Supabase SQL Editor after 0001_eventsphere_schema.sql

alter table public.profiles
  add column if not exists mobile_verified boolean not null default true,
  add column if not exists activation_status text not null default 'active'
    check (activation_status in ('active', 'pending_activation', 'deactivated')),
  add column if not exists must_change_password boolean not null default false,
  add column if not exists last_login_at timestamptz,
  add column if not exists last_password_change_at timestamptz default now();

create table if not exists public.password_reset_tokens (
  id bigint generated always as identity primary key,
  student_id uuid not null references public.profiles (id) on delete cascade,
  token_hash text not null unique,
  reset_type text not null check (reset_type in ('one_time_link', 'temporary_password')),
  delivery_channel text not null check (delivery_channel in ('email', 'mobile', 'both')) default 'email',
  initiated_by uuid not null references public.profiles (id) on delete restrict,
  initiated_by_name text not null,
  initiated_by_email text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  invalidated_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.account_audit_logs (
  id bigint generated always as identity primary key,
  student_id uuid references public.profiles (id) on delete set null,
  action text not null,
  delivery_channel text,
  initiated_by uuid references public.profiles (id) on delete set null,
  initiated_by_name text not null,
  initiated_by_email text not null,
  details text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.student_notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null default 'security',
  title text not null,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.mobile_otp_verifications (
  id bigint generated always as identity primary key,
  student_id uuid not null references public.profiles (id) on delete cascade,
  new_mobile text not null,
  otp_hash text not null,
  requested_by uuid not null references public.profiles (id) on delete cascade,
  expires_at timestamptz not null,
  verified_at timestamptz,
  attempts integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_pwd_reset_student_id on public.password_reset_tokens (student_id);
create index if not exists idx_audit_logs_student_id on public.account_audit_logs (student_id);
create index if not exists idx_notifications_user_id on public.student_notifications (user_id, is_read);
create index if not exists idx_mobile_otp_student_id on public.mobile_otp_verifications (student_id);

alter table public.password_reset_tokens enable row level security;
alter table public.account_audit_logs enable row level security;
alter table public.student_notifications enable row level security;
alter table public.mobile_otp_verifications enable row level security;

-- Only HOD Super Admin (app_metadata.role = 'admin' AND email = hodibtech@sanjivani.edu.in) can read reset/audit records
create policy "pwd_reset_hod_only" on public.password_reset_tokens
  for select to authenticated
  using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    and lower(auth.jwt() ->> 'email') = 'hodibtech@sanjivani.edu.in'
  );

create policy "audit_logs_hod_only" on public.account_audit_logs
  for select to authenticated
  using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    and lower(auth.jwt() ->> 'email') = 'hodibtech@sanjivani.edu.in'
  );

-- Notifications: users read & mark their own notifications as read
create policy "notifications_select_own" on public.student_notifications
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "notifications_update_own" on public.student_notifications
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Mobile OTP rows are server-side only (accessed solely by Edge Function using service_role)
create policy "mobile_otp_hod_read" on public.mobile_otp_verifications
  for select to authenticated
  using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    and lower(auth.jwt() ->> 'email') = 'hodibtech@sanjivani.edu.in'
  );
