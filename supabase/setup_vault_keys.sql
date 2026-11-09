-- Kupeed · create the secret keys (run BEFORE 20261123000000_data_protection.sql; running it again later only adds a missing key)
--
-- The keys are made inside the database and stored in Supabase Vault. You never see them, they are never in
-- this repository, and no client can read them.
--
--   email_hash_key   scrambles email addresses where we only compare them (hidden people, banned people)
--   moderation_key   locks report details, frozen chats and reviewer notes
--   messages_key     locks the text of chat messages (20261124000000_encrypted_messages.sql)
--
-- Safe to run twice: a key that already exists is never replaced (replacing one would make everything
-- already locked unreadable). To change a key on purpose, follow "Rotating the keys" in the README.
--
-- Needs the Vault extension (Dashboard → Database → Extensions → "supabase_vault"; on new projects it is on).

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'email_hash_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'email_hash_key',
                                'Key for the keyed (HMAC) email hash');
  end if;
  if not exists (select 1 from vault.secrets where name = 'moderation_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'moderation_key',
                                'Key that encrypts report details, frozen evidence and reviewer notes');
  end if;
  if not exists (select 1 from vault.secrets where name = 'messages_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'messages_key',
                                'Key that encrypts the text of chat messages');
  end if;
end $$;

-- Check: the key names, and nothing else. (This never prints the keys.)
select name, created_at from vault.secrets where name in ('email_hash_key', 'moderation_key', 'messages_key') order by name;
