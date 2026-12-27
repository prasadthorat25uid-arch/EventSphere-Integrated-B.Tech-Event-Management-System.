-- EventSphere – Complete Form Management, SMS-Only Workflow & Strict Admin Security
-- Run in Supabase SQL Editor after 0001–0007 migrations.

alter table public.events
  add column if not exists rules text not null default '',
  add column if not exists coordinator_id uuid references auth.users(id) on delete set null;

create table if not exists public.sms_settings (
  id integer primary key default 1 check (id = 1),
  admin_mobile text not null default '7720930334',
  provider text not null default 'auto',
  sender_id text not null default 'EVTSPH',
  enabled_events jsonb not null default '{
    "new_registration": true,
    "registration_decision": true,
    "pass_generated": true,
    "new_feedback": true,
    "feedback_decision": true,
    "certificate_generated": true,
    "sms_failure": true
  }'::jsonb,
  templates jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into public.sms_settings (id, admin_mobile)
values (1, '7720930334')
on conflict (id) do nothing;

create table if not exists public.sms_notifications (
  id bigserial primary key,
  event_id bigint references public.events(id) on delete set null,
  event_registration_id bigint,
  recipient_mobile text not null,
  recipient_role text not null check (recipient_role in ('student', 'admin')) default 'student',
  notification_type text not null,
  message_body text not null,
  provider text not null default 'none',
  provider_message_id text not null default '',
  status text not null check (status in ('pending', 'sent', 'delivered', 'failed')) default 'pending',
  error_message text not null default '',
  attempts integer not null default 1,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_sms_notifications_status on public.sms_notifications(status, created_at desc);
create index if not exists idx_sms_notifications_event on public.sms_notifications(event_id);

create table if not exists public.login_attempts (
  identifier_key text primary key,
  ip text not null default '',
  attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_audit_logs (
  id bigserial primary key,
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text not null default '',
  action text not null,
  target_type text not null default '',
  target_id text not null default '',
  details text not null default '',
  created_at timestamptz not null default now()
);

alter table public.sms_settings enable row level security;
alter table public.sms_notifications enable row level security;
alter table public.login_attempts enable row level security;
alter table public.admin_audit_logs enable row level security;

-- Only HOD / Super Admin may read or update SMS settings and logs
create policy "Super admin manages sms_settings" on public.sms_settings
  for all using (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  ));

create policy "Super admin reads sms_notifications" on public.sms_notifications
  for select using (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  ));

create policy "Super admin reads admin_audit_logs" on public.admin_audit_logs
  for select using (exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  ));
