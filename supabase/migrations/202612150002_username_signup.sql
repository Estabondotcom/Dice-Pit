-- The submitted handle is a public display name only. Identity comes from Auth.
-- The existing unique index on lower(handle) also covers concurrent signups.
create function pit.register_handle() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into pit.members (id, handle)
    values (new.id, new.raw_user_meta_data->>'pit_handle');
  return new;
end;
$$;
revoke all on function pit.register_handle() from public, anon, authenticated;
create trigger pit_register_handle after insert on auth.users
  for each row when (new.raw_user_meta_data ? 'pit_handle')
  execute function pit.register_handle();
