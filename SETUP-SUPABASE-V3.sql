-- TandagFix v3: every sign-up is a customer. Provider accounts are granted only after an admin approves
-- an application. Run after SETUP-SUPABASE.sql and SETUP-SUPABASE-V2.sql.

-- 1) New signups are always customers. Role metadata sent by the browser is ignored.
create or replace function public.handle_new_tandagfix_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''), 'customer')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop policy if exists "profile insert own customer provider" on public.profiles;
drop policy if exists "profile insert own customer" on public.profiles;
create policy "profile insert own customer" on public.profiles for insert to authenticated
  with check (id = auth.uid() and role = 'customer');

-- 2) Provider applications, reviewed by admins.
create table if not exists public.provider_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  full_name text not null default '',
  trade text not null,
  barangay text not null default '',
  contact text not null default '',
  status text not null default 'Pending' check (status in ('Pending','Approved','Rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
-- One open application per user.
create unique index if not exists provider_one_pending on public.provider_applications(user_id) where status = 'Pending';

alter table public.provider_applications enable row level security;

drop policy if exists "app insert own customer" on public.provider_applications;
create policy "app insert own customer" on public.provider_applications for insert to authenticated
  with check (user_id = auth.uid() and status = 'Pending'
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'customer')
    and exists (select 1 from public.id_verifications v where v.user_id = auth.uid()));

drop policy if exists "app select own or admin" on public.provider_applications;
create policy "app select own or admin" on public.provider_applications for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- No direct update policy: decisions go through the functions below.

-- 3) Admin approval. Only admins can run these; the client cannot set roles on its own.
create or replace function public.approve_provider_application(app_id uuid, sample_id text)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if sample_id is null or sample_id = '' then raise exception 'Choose a provider listing to link'; end if;
  select user_id into uid from public.provider_applications where id = app_id and status = 'Pending';
  if uid is null then raise exception 'Application not found or already reviewed'; end if;
  update public.profiles set role = 'provider', provider_sample_id = sample_id where id = uid;
  update public.provider_applications set status = 'Approved', reviewed_at = now() where id = app_id;
end;
$$;

create or replace function public.reject_provider_application(app_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  update public.provider_applications set status = 'Rejected', reviewed_at = now()
    where id = app_id and status = 'Pending';
end;
$$;

grant execute on function public.approve_provider_application(uuid, text) to authenticated;
grant execute on function public.reject_provider_application(uuid) to authenticated;
