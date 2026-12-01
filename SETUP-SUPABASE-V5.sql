-- TandagFix v13: booking messages (customer <-> provider chat).
-- Run after SETUP-SUPABASE.sql, V2, V3 and V4. Safe to run again.

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

-- Enforce non-blank messages up to 1000 characters.
alter table public.messages drop constraint if exists messages_body_check;
alter table public.messages add constraint messages_body_check check (char_length(btrim(body)) between 1 and 1000);

create index if not exists messages_booking_created_idx on public.messages (booking_id, created_at);

alter table public.messages enable row level security;

-- Only the booking's customer, its assigned provider, and admins can read.
drop policy if exists "messages participants read" on public.messages;
create policy "messages participants read" on public.messages for select to authenticated using (
  public.is_admin() or exists (
    select 1 from public.bookings b
    where b.id = booking_id and (b.customer_id = auth.uid() or public.is_booking_provider(b.provider_sample_id))));

-- Only participants can send, and only as themselves.
drop policy if exists "messages participants write" on public.messages;
create policy "messages participants write" on public.messages for insert to authenticated with check (
  sender_id = auth.uid() and exists (
    select 1 from public.bookings b
    where b.id = booking_id and (b.customer_id = auth.uid() or public.is_booking_provider(b.provider_sample_id))));
