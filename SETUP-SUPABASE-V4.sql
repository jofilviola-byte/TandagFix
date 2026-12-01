-- TandagFix v12: full provider application requirements.
-- Run after SETUP-SUPABASE.sql, SETUP-SUPABASE-V2.sql and SETUP-SUPABASE-V3.sql.

-- 1) Extra application fields. Defaults keep existing rows valid.
alter table public.provider_applications
  add column if not exists email text not null default '',
  add column if not exists age_confirmed boolean not null default false,
  add column if not exists services text not null default '',
  add column if not exists years_experience integer not null default 0 check (years_experience >= 0),
  add column if not exists service_areas text not null default '',
  add column if not exists availability text not null default '',
  add column if not exists urgent_jobs boolean not null default false,
  add column if not exists starting_rate numeric(10,2) not null default 0 check (starting_rate >= 0),
  add column if not exists payout_method text not null default '',
  add column if not exists dti_number text not null default '',
  add column if not exists tin text not null default '',
  add column if not exists reference_contacts jsonb not null default '[]'::jsonb,
  add column if not exists consent_background boolean not null default false,
  add column if not exists consent_privacy boolean not null default false,
  add column if not exists consent_conduct boolean not null default false,
  add column if not exists consent_commission boolean not null default false,
  add column if not exists consent_public_profile boolean not null default false,
  add column if not exists rejection_reason text not null default '';

-- 2) Supporting documents. Files live in the private provider-documents bucket.
create table if not exists public.provider_documents (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.provider_applications(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  doc_type text not null check (doc_type in ('selfie','clearance','work_photo','certificate','dti_registration')),
  file_path text not null,
  issued_on date,
  created_at timestamptz not null default now()
);
alter table public.provider_documents enable row level security;
drop policy if exists "pdoc read own or admin" on public.provider_documents;
create policy "pdoc read own or admin" on public.provider_documents for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
-- No insert policy: documents are written only by submit_provider_application().

insert into storage.buckets (id, name, public) values ('provider-documents','provider-documents',false)
  on conflict (id) do nothing;

drop policy if exists "provider docs upload own folder" on storage.objects;
create policy "provider docs upload own folder" on storage.objects for insert to authenticated with check (
  bucket_id = 'provider-documents' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "provider docs read own or admin" on storage.objects;
create policy "provider docs read own or admin" on storage.objects for select to authenticated using (
  bucket_id = 'provider-documents' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- Users may remove their own uploads only if they were never attached to an application (cleanup after a failed submit).
drop policy if exists "provider docs delete unused own" on storage.objects;
create policy "provider docs delete unused own" on storage.objects for delete to authenticated using (
  bucket_id = 'provider-documents' and (storage.foldername(name))[1] = auth.uid()::text
  and not exists (select 1 from public.provider_documents d where d.file_path = name));

-- 3) Direct inserts are replaced by the validated submit function below.
drop policy if exists "app insert own customer" on public.provider_applications;

-- 4) Validated submission. Every requirement is enforced here, not only in the browser.
create or replace function public.submit_provider_application(p_app jsonb, p_docs jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  app_id uuid;
  refs jsonb;
  n_selfie integer;
  n_clear integer;
  n_photos integer;
begin
  p_docs := coalesce(p_docs, '[]'::jsonb);
  if uid is null then raise exception 'Sign in first.'; end if;
  if not exists (select 1 from public.profiles p where p.id = uid and p.role = 'customer') then
    raise exception 'Only customer accounts can apply.';
  end if;
  if exists (select 1 from public.provider_applications a where a.user_id = uid and a.status = 'Pending') then
    raise exception 'You already have a pending application.';
  end if;
  if not exists (select 1 from public.id_verifications v where v.user_id = uid) then
    raise exception 'Upload your valid ID first, then apply.';
  end if;

  -- Personal details
  if coalesce(p_app->>'full_name', '') = '' then raise exception 'Enter your full name.'; end if;
  if coalesce(p_app->>'email', '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address.'; end if;
  if coalesce(p_app->>'barangay', '') = '' then raise exception 'Choose your home barangay.'; end if;
  if coalesce(p_app->>'contact', '') !~ '^09[0-9]{9}$' then raise exception 'Contact number must be 11 digits and start with 09.'; end if;
  if p_app->>'age_confirmed' is distinct from 'true' then raise exception 'You must confirm you are 18 or older.'; end if;

  -- Services and rates
  if coalesce(p_app->>'trade', '') = '' then raise exception 'Choose your main trade.'; end if;
  if coalesce(p_app->>'services', '') = '' then raise exception 'Describe the services you offer.'; end if;
  if coalesce(p_app->>'years_experience', '') !~ '^[0-9]{1,2}$' then raise exception 'Enter your years of experience (0 or more).'; end if;
  if coalesce(p_app->>'service_areas', '') = '' then raise exception 'List the barangays you serve.'; end if;
  if coalesce(p_app->>'availability', '') = '' then raise exception 'Describe your working days and hours.'; end if;
  if coalesce(p_app->>'starting_rate', '') !~ '^[0-9]+(\.[0-9]{1,2})?$' or (p_app->>'starting_rate')::numeric <= 0 then
    raise exception 'Enter a starting rate greater than zero.';
  end if;
  if coalesce(p_app->>'payout_method', '') = '' then raise exception 'Choose a payout method.'; end if;

  -- Character references: exactly two, each complete
  refs := coalesce(p_app->'reference_contacts', '[]'::jsonb);
  if jsonb_typeof(refs) <> 'array' or jsonb_array_length(refs) <> 2 then
    raise exception 'Provide exactly two character references.';
  end if;
  if exists (select 1 from jsonb_array_elements(refs) r
             where coalesce(r->>'name', '') = '' or coalesce(r->>'contact', '') = '') then
    raise exception 'Each character reference needs a name and a contact number.';
  end if;

  -- Consents: all required
  if p_app->>'consent_background' is distinct from 'true'
     or p_app->>'consent_privacy' is distinct from 'true'
     or p_app->>'consent_conduct' is distinct from 'true'
     or p_app->>'consent_commission' is distinct from 'true'
     or p_app->>'consent_public_profile' is distinct from 'true' then
    raise exception 'Accept all required consents to apply.';
  end if;

  -- Documents: files must sit in the applicant's own folder and meet the minimums
  if exists (select 1 from jsonb_array_elements(p_docs) d where (d->>'file_path') not like (uid::text || '/%')) then
    raise exception 'Invalid document upload path.';
  end if;
  select count(*) filter (where d->>'doc_type' = 'selfie'),
         count(*) filter (where d->>'doc_type' = 'clearance'
                          and nullif(d->>'issued_on', '')::date >= current_date - 183),
         count(*) filter (where d->>'doc_type' = 'work_photo')
    into n_selfie, n_clear, n_photos
    from jsonb_array_elements(p_docs) d;
  if n_selfie < 1 then raise exception 'Upload a selfie holding your valid ID.'; end if;
  if n_clear < 1 then raise exception 'Upload an NBI or police clearance issued within the last 6 months.'; end if;
  if n_photos < 2 then raise exception 'Upload at least two photos of your past work.'; end if;

  insert into public.provider_applications (
    user_id, full_name, trade, barangay, contact, email, age_confirmed, services, years_experience,
    service_areas, availability, urgent_jobs, starting_rate, payout_method, dti_number, tin,
    reference_contacts, consent_background, consent_privacy, consent_conduct, consent_commission, consent_public_profile
  ) values (
    uid, p_app->>'full_name', p_app->>'trade', p_app->>'barangay', p_app->>'contact', p_app->>'email', true,
    p_app->>'services', (p_app->>'years_experience')::integer, p_app->>'service_areas', p_app->>'availability',
    coalesce((p_app->>'urgent_jobs')::boolean, false), (p_app->>'starting_rate')::numeric, p_app->>'payout_method',
    coalesce(p_app->>'dti_number', ''), coalesce(p_app->>'tin', ''), refs, true, true, true, true, true
  ) returning id into app_id;

  insert into public.provider_documents (application_id, user_id, doc_type, file_path, issued_on)
  select app_id, uid, d->>'doc_type', d->>'file_path', nullif(d->>'issued_on', '')::date
    from jsonb_array_elements(p_docs) d;

  return app_id;
end;
$$;

-- 5) Rejections carry a reason the applicant can read. Approval is unchanged (see V3).
drop function if exists public.reject_provider_application(uuid);
create or replace function public.reject_provider_application(app_id uuid, reason text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  update public.provider_applications
     set status = 'Rejected', reviewed_at = now(), rejection_reason = coalesce(reason, '')
   where id = app_id and status = 'Pending';
end;
$$;

grant execute on function public.submit_provider_application(jsonb, jsonb) to authenticated;
grant execute on function public.reject_provider_application(uuid, text) to authenticated;
