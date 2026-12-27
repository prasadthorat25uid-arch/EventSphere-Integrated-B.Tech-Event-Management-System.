-- EventSphere – Certificate Design Studio Schema & RLS Policies
-- SANJIVANI UNIVERSITY | COLLEGE OF ENGINEERING | DEPARTMENT OF INTEGRATED B.TECH
-- Run in Supabase SQL Editor after 0001 and 0002 migrations.

create table if not exists public.certificate_templates (
  id bigint generated always as identity primary key,
  name text not null,
  description text not null default '',
  event_id bigint references public.events (id) on delete set null,
  orientation text not null check (orientation in ('landscape', 'portrait')) default 'landscape',
  page_size text not null check (page_size in ('A4', 'CUSTOM')) default 'A4',
  width_mm numeric not null default 297,
  height_mm numeric not null default 210,
  background_url text,
  background_color text not null default '#FFFFFF',
  border_style text not null default 'double-navy',
  border_color text not null default '#1B365D',
  accent_color text not null default '#D97706',
  elements_json jsonb not null default '[]'::jsonb,
  version integer not null default 1,
  status text not null check (status in ('draft', 'active', 'archived')) default 'active',
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.certificates
  add column if not exists template_id bigint references public.certificate_templates (id) on delete set null,
  add column if not exists template_version integer,
  add column if not exists template_snapshot_json jsonb,
  add column if not exists generated_pdf_url text,
  add column if not exists generated_filename text,
  add column if not exists revoked_at timestamptz,
  add column if not exists revoked_reason text;

create table if not exists public.certificate_audit_logs (
  id bigint generated always as identity primary key,
  certificate_id bigint references public.certificates (id) on delete set null,
  template_id bigint references public.certificate_templates (id) on delete set null,
  event_id bigint references public.events (id) on delete set null,
  student_id uuid references public.profiles (id) on delete set null,
  action text not null,
  actor_id uuid references public.profiles (id) on delete set null,
  actor_name text not null,
  actor_email text not null,
  details text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_cert_templates_event_id on public.certificate_templates (event_id);
create index if not exists idx_cert_audit_event_id on public.certificate_audit_logs (event_id);
create index if not exists idx_cert_audit_cert_id on public.certificate_audit_logs (certificate_id);

alter table public.certificate_templates enable row level security;
alter table public.certificate_audit_logs enable row level security;

-- HOD / Admin and assigned coordinators can read/manage templates
create policy "cert_templates_select_authorized" on public.certificate_templates
  for select to authenticated
  using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or exists (
      select 1 from public.event_coordinators ec
      where ec.event_id = certificate_templates.event_id and ec.user_id = (select auth.uid())
    )
    or status = 'active'
  );

create policy "cert_templates_admin_manage" on public.certificate_templates
  for all to authenticated
  using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or (
      certificate_templates.event_id is not null and exists (
        select 1 from public.event_coordinators ec
        where ec.event_id = certificate_templates.event_id and ec.user_id = (select auth.uid())
      )
    )
  )
  with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or (
      certificate_templates.event_id is not null and exists (
        select 1 from public.event_coordinators ec
        where ec.event_id = certificate_templates.event_id and ec.user_id = (select auth.uid())
      )
    )
  );

create policy "cert_audit_select_admin" on public.certificate_audit_logs
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
