-- EventSphere – Complete Event Management, WhatsApp Pass, QR Verification, Feedback & Manual Certificate System
-- Run in Supabase SQL Editor after 0001–0008 migrations.

-- 1. Events: Poster storage metadata & registration window
alter table public.events
  add column if not exists poster_url text,
  add column if not exists poster_path text,
  add column if not exists registration_start_date date;

-- 2. Participation status on student event registrations
alter table public.event_registrations
  add column if not exists participation_status text not null default 'REGISTERED'
    check (participation_status in ('REGISTERED', 'EVENT_ATTENDED', 'SUCCESSFULLY_COMPLETED')),
  add column if not exists whatsapp_pass_status text not null default 'PASS_GENERATED'
    check (whatsapp_pass_status in ('PASS_GENERATED', 'WHATSAPP_READY', 'MANUALLY_SENT', 'DELIVERY_NOT_CONFIRMED')),
  add column if not exists whatsapp_pass_sent_at timestamptz,
  add column if not exists whatsapp_pass_sent_by uuid references auth.users(id) on delete set null;

-- 3. Dedicated Event Passes table (one active pass per approved registration)
create table if not exists public.event_passes (
  id bigserial primary key,
  pass_id text not null unique,
  event_id bigint not null references public.events(id) on delete cascade,
  event_registration_id bigint not null unique,
  qr_token text not null unique,
  pdf_path text not null default '',
  pdf_url text not null default '',
  qr_path text not null default '',
  qr_url text not null default '',
  status text not null check (status in ('ACTIVE', 'REVOKED')) default 'ACTIVE',
  whatsapp_status text not null check (whatsapp_status in ('PASS_GENERATED', 'WHATSAPP_READY', 'MANUALLY_SENT', 'DELIVERY_NOT_CONFIRMED')) default 'WHATSAPP_READY',
  whatsapp_marked_sent_at timestamptz,
  whatsapp_marked_sent_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz,
  revoked_reason text not null default '',
  generated_at timestamptz not null default now()
);

create index if not exists idx_event_passes_event on public.event_passes(event_id);
create index if not exists idx_event_passes_token on public.event_passes(qr_token);

-- 4. Event Certificates (Manual Original PDF Upload + WhatsApp Delivery Tracking)
create table if not exists public.event_certificates (
  id bigserial primary key,
  event_id bigint not null references public.events(id) on delete cascade,
  event_registration_id bigint not null unique,
  prn_number text not null,
  student_name text not null,
  whatsapp_number text not null default '',
  file_path text not null,
  file_url text not null,
  original_filename text not null,
  file_size bigint not null default 0,
  status text not null check (status in ('NOT_UPLOADED', 'UPLOADED', 'APPROVED', 'WHATSAPP_READY', 'MANUALLY_SENT', 'DELIVERY_NOT_CONFIRMED')) default 'UPLOADED',
  whatsapp_marked_sent_at timestamptz,
  whatsapp_marked_sent_by uuid references auth.users(id) on delete set null,
  uploaded_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  uploaded_at timestamptz not null default now(),
  approved_at timestamptz,
  updated_at timestamptz not null default now()
);

-- 5. Supabase Storage Buckets (poster public read; passes, certificates, feedback photos private!)
insert into storage.buckets (id, name, public) values
  ('event-posters', 'event-posters', true),
  ('event-passes', 'event-passes', false),
  ('event-certificates', 'event-certificates', false),
  ('event-feedback-photos', 'event-feedback-photos', false)
on conflict (id) do nothing;

-- Enable RLS
alter table public.event_passes enable row level security;
alter table public.event_certificates enable row level security;

create policy "Admins manage event_passes" on public.event_passes
  for all using (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin', 'coordinator')
  ));

create policy "Admins manage event_certificates" on public.event_certificates
  for all using (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  ));
