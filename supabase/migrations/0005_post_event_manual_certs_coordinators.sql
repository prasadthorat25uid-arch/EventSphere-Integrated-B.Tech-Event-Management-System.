-- EventSphere – Post-Event Management, Manual Certificate Delivery & Coordinator Permissions
-- Run in Supabase SQL Editor after 0001–0004 migrations.

alter table public.events
  add column if not exists registration_start_date date,
  add column if not exists attendance_finalized_at timestamptz,
  add column if not exists attendance_finalized_by uuid references public.profiles (id) on delete set null;

alter table public.event_coordinators
  add column if not exists can_scan_attendance boolean not null default true,
  add column if not exists can_manage_certs boolean not null default false,
  add column if not exists can_view_reports boolean not null default true;

create table if not exists public.manual_certificates (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.events (id) on delete cascade,
  event_registration_id bigint references public.event_registrations (id) on delete set null,
  prn_number text not null,
  student_name text not null,
  email text not null,
  file_url text not null,
  original_filename text not null,
  file_size bigint not null default 0,
  approval_status text not null check (approval_status in ('pending', 'approved', 'rejected')) default 'approved',
  delivery_status text not null check (delivery_status in ('pending', 'sent', 'failed')) default 'pending',
  delivery_attempts integer not null default 0,
  last_error text not null default '',
  delivered_at timestamptz,
  uploaded_by uuid references public.profiles (id) on delete set null,
  uploaded_by_name text not null default '',
  uploaded_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, prn_number)
);

create table if not exists public.experience_submissions (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.events (id) on delete cascade,
  event_registration_id bigint references public.event_registrations (id) on delete set null,
  prn_number text not null,
  student_name text not null,
  email text not null,
  feedback_text text not null default '',
  rating integer check (rating between 1 and 5),
  photo_url text,
  status text not null check (status in ('pending', 'approved', 'rejected', 'resubmission_requested')) default 'pending',
  review_note text not null default '',
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  submitted_at timestamptz not null default now()
);

create index if not exists idx_manual_certs_event_id on public.manual_certificates (event_id);
create index if not exists idx_manual_certs_prn on public.manual_certificates (prn_number);
create index if not exists idx_exp_sub_event_id on public.experience_submissions (event_id);

alter table public.manual_certificates enable row level security;
alter table public.experience_submissions enable row level security;

create policy "manual_certs_staff_access" on public.manual_certificates
  for all to authenticated
  using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or exists (
      select 1 from public.event_coordinators ec
      where ec.event_id = manual_certificates.event_id
        and ec.user_id = (select auth.uid())
        and ec.can_manage_certs = true
    )
  )
  with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or exists (
      select 1 from public.event_coordinators ec
      where ec.event_id = manual_certificates.event_id
        and ec.user_id = (select auth.uid())
        and ec.can_manage_certs = true
    )
  );

create policy "exp_sub_admin_manage" on public.experience_submissions
  for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
