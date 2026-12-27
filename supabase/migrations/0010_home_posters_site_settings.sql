-- EventSphere – Home Screen Posters & Editable Site Settings (CMS)
-- Run in Supabase SQL Editor for project zizgrbrhiherqzndlmiq after 0001–0009.

create table if not exists public.home_posters (
  id bigserial primary key,
  title text not null,
  subtitle text not null default '',
  image_url text not null,
  image_path text not null default '',
  cta_label text not null default 'Register Now',
  cta_link text not null default '/events',
  event_id bigint references public.events(id) on delete set null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_home_posters_active on public.home_posters(is_active, sort_order);

create table if not exists public.site_settings (
  id integer primary key default 1 check (id = 1),
  hero_title text not null default 'EventSphere',
  hero_subtitle text not null default 'Integrated B.Tech Event Management System',
  hero_description text not null default 'Seamlessly register for department hackathons, AI/ML workshops, coding contests, and seminars with QR entry passes, verified attendance, and Sanjivani University certificates.',
  announcement_text text not null default '',
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.site_settings (id) values (1) on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('home-posters', 'home-posters', true)
on conflict (id) do nothing;

alter table public.home_posters enable row level security;
alter table public.site_settings enable row level security;

create policy "Public reads active home posters" on public.home_posters
  for select using (is_active = true);

create policy "Admins manage home posters" on public.home_posters
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'));

create policy "Public reads site settings" on public.site_settings
  for select using (true);

create policy "Admins update site settings" on public.site_settings
  for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'));
