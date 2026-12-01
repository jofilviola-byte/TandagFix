-- TandagFix v14: customer names on bookings, so providers see who they are chatting with.
-- Run after V5. Safe to run again.
alter table public.bookings add column if not exists customer_name text not null default '';
