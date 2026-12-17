-- CTF task flags are stored as HMAC digests with prefix 'v1:' (see FlagHashService).
-- Legacy plaintext values are accepted for verification and rewritten to hashes on match/update.
-- No schema change required: ctf_tasks.flag remains TEXT.
SELECT 1;
