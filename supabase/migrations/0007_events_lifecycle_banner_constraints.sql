-- EventSphere – Events Tab Complete Audit Fix
-- Adds department, banner_url, and 7-state lifecycle_status column
-- Run in Supabase SQL Editor after 0001–0006 migrations.

alter table public.events
  add column if not exists department text not null default 'College of Engineering',
  add column if not exists banner_url text,
  add column if not exists lifecycle_status text not null default 'published'
    check (lifecycle_status in ('draft', 'published', 'registration_open', 'registration_closed', 'ongoing', 'completed', 'cancelled'));

update public.events set lifecycle_status = status where lifecycle_status is null;
