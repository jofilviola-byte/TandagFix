-- TandagFix v15: edit and delete your own booking messages.
-- Run after V5 and V6. Safe to run again.

alter table public.messages
  add column if not exists edited_at timestamptz,
  add column if not exists deleted_at timestamptz;

-- Deleted messages keep their row (so the thread can say "deleted") but lose their text.
alter table public.messages drop constraint if exists messages_body_check;
alter table public.messages add constraint messages_body_check check (
  (deleted_at is not null and body = '')
  or (deleted_at is null and char_length(btrim(body)) between 1 and 1000));

-- Only the sender can change a message.
drop policy if exists "messages sender update" on public.messages;
create policy "messages sender update" on public.messages for update to authenticated
  using (sender_id = auth.uid()) with check (sender_id = auth.uid());

-- Guard: a message cannot move to another booking or sender, and a deleted message cannot be edited or restored.
create or replace function public.guard_message_update() returns trigger language plpgsql as $$
begin
  if new.booking_id <> old.booking_id or new.sender_id <> old.sender_id or new.created_at <> old.created_at then
    raise exception 'A message cannot be moved to another booking or sender.';
  end if;
  if old.deleted_at is not null and (new.body <> old.body or new.deleted_at is distinct from old.deleted_at) then
    raise exception 'Deleted messages cannot be changed.';
  end if;
  return new;
end;
$$;

drop trigger if exists messages_guard_update on public.messages;
create trigger messages_guard_update before update on public.messages
  for each row execute function public.guard_message_update();
