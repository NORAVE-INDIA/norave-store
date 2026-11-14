-- Read only by sqlc, never run. Functions Mission Control creates in the public schemas, written here only so sqlc
-- can type the calls. Read after db/contract, which creates the schemas.
-- Mission Control migration 00026 makes site_draft_v1, which really returns a table of one column, payload. sqlc
-- cannot read a RETURNS TABLE column, so the row is typed as a table that has that column (the query picks only it).
CREATE FUNCTION content_public.site_draft_v1(p_version integer, p_revision integer)
RETURNS SETOF content_public.site_v1
LANGUAGE sql
AS $$ SELECT * FROM content_public.site_v1 WHERE false $$;
