-- Bug found by tests/integration/rls.test.js: this Postgres version (15)
-- does not support encode(..., 'base64url') -- that format was only added
-- in Postgres 18. Use standard base64 and make it URL-safe by hand.

alter table public.group_invitations
  alter column token set default
    replace(replace(rtrim(encode(gen_random_bytes(24), 'base64'), '='), '+', '-'), '/', '_');
