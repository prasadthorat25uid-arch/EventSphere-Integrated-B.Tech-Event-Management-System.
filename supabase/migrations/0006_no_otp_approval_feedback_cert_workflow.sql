-- EventSphere – No-OTP Registration, Admin Approval, Auto Pass, Post-Event Feedback & Auto Certificate Workflow
-- Run in Supabase SQL Editor after 0001–0005 migrations.

alter table public.event_registrations
  add column if not exists approval_status text not null default 'pending_approval'
    check (approval_status in ('pending_approval', 'approved', 'rejected')),
  add column if not exists pass_id text unique,
  add column if not exists pass_email_status text not null default 'pending'
    check (pass_email_status in ('pending', 'sent', 'failed')),
  add column if not exists pass_email_attempts integer not null default 0,
  add column if not exists pass_email_sent_at timestamptz,
  add column if not exists pass_email_error text not null default '',
  add column if not exists reviewed_by uuid references public.profiles (id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_note text not null default '';

alter table public.event_feedback
  add column if not exists what_learned text not null default '',
  add column if not exists what_liked text not null default '',
  add column if not exists suggestions text not null default '',
  add column if not exists photo_url text,
  add column if not exists status text not null default 'pending_review'
    check (status in ('pending_review', 'approved', 'rejected', 'resubmission_requested')),
  add column if not exists review_note text not null default '',
  add column if not exists reviewed_by uuid references public.profiles (id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.email_notifications (
  id bigint generated always as identity primary key,
  event_id bigint references public.events (id) on delete cascade,
  event_registration_id bigint references public.event_registrations (id) on delete cascade,
  prn_number text not null,
  recipient_email text not null,
  notification_type text not null,
  subject text not null,
  body text not null,
  attachment_url text,
  status text not null check (status in ('pending', 'sent', 'failed')) default 'sent',
  attempts integer not null default 1,
  last_error text not null default '',
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.issued_certificates_v2 (
  id bigint generated always as identity primary key,
  certificate_code text not null unique,
  event_id bigint not null references public.events (id) on delete cascade,
  event_registration_id bigint not null unique references public.event_registrations (id) on delete cascade,
  prn_number text not null,
  student_name text not null,
  email text not null,
  template_id bigint references public.certificate_templates (id) on delete set null,
  pdf_url text not null,
  filename text not null,
  email_status text not null check (email_status in ('pending', 'sent', 'failed')) default 'pending',
  email_attempts integer not null default 0,
  email_sent_at timestamptz,
  email_error text not null default '',
  issued_by uuid references public.profiles (id) on delete set null,
  issued_at timestamptz not null default now()
);

create index if not exists idx_email_notifications_reg_id on public.email_notifications (event_registration_id);
create index if not exists idx_issued_certs_v2_event_id on public.issued_certificates_v2 (event_id);
create index if not exists idx_issued_certs_v2_prn on public.issued_certificates_v2 (prn_number);

alter table public.email_notifications enable row level security;
alter table public.issued_certificates_v2 enable row level security;

create policy "email_notifications_admin_only" on public.email_notifications
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Public verification ONLY returns non-private fields (no email/mobile!) via backend or RPC
create policy "issued_certs_v2_admin_manage" on public.issued_certificates_v2
  for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
