-- name: GetStoreSecret :one
-- One integration key Mission Control saved for the store, still encrypted.
SELECT ciphertext, nonce, key_version
FROM vault.store_secrets
WHERE name = $1;
