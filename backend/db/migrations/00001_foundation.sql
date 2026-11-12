-- Store foundation: schema access for every role and default privileges.
-- The store migrator owns the commerce and analytics schemas. The api role
-- reads and writes rows, Mission Control's role can only read.

-- +goose Up
GRANT USAGE ON SCHEMA commerce, analytics TO store_api, mc_api, backup_reader;
GRANT USAGE, CREATE ON SCHEMA commerce TO order_owner;

ALTER DEFAULT PRIVILEGES FOR ROLE store_migrator IN SCHEMA commerce, analytics
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO store_api;
ALTER DEFAULT PRIVILEGES FOR ROLE store_migrator IN SCHEMA commerce, analytics
    GRANT USAGE, SELECT ON SEQUENCES TO store_api;
ALTER DEFAULT PRIVILEGES FOR ROLE store_migrator IN SCHEMA commerce, analytics
    GRANT SELECT ON TABLES TO mc_api;

ALTER DEFAULT PRIVILEGES FOR ROLE store_migrator GRANT SELECT ON TABLES TO backup_reader;
ALTER DEFAULT PRIVILEGES FOR ROLE store_migrator GRANT SELECT ON SEQUENCES TO backup_reader;
ALTER DEFAULT PRIVILEGES FOR ROLE store_migrator REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- The goose table exists before this file runs, so default privileges do not cover it.
GRANT SELECT ON commerce.store_goose_db_version TO backup_reader;
-- pg_dump also reads the id sequence behind it.
-- +goose StatementBegin
DO $$
BEGIN
    EXECUTE format('GRANT SELECT ON SEQUENCE %s TO backup_reader',
                   pg_get_serial_sequence('commerce.store_goose_db_version', 'id'));
END
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION commerce.touch_updated_at() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    NEW.updated_at = pg_catalog.now();
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

REVOKE ALL ON FUNCTION commerce.touch_updated_at() FROM PUBLIC;

-- +goose Down
DROP FUNCTION commerce.touch_updated_at();

REVOKE SELECT ON commerce.store_goose_db_version FROM backup_reader;
-- +goose StatementBegin
DO $$
BEGIN
    EXECUTE format('REVOKE SELECT ON SEQUENCE %s FROM backup_reader',
                   pg_get_serial_sequence('commerce.store_goose_db_version', 'id'));
END
$$;
-- +goose StatementEnd

ALTER DEFAULT PRIVILEGES FOR ROLE store_migrator GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE store_migrator REVOKE SELECT ON SEQUENCES FROM backup_reader;
ALTER DEFAULT PRIVILEGES FOR ROLE store_migrator REVOKE SELECT ON TABLES FROM backup_reader;
ALTER DEFAULT PRIVILEGES FOR ROLE store_migrator IN SCHEMA commerce, analytics
    REVOKE SELECT ON TABLES FROM mc_api;
ALTER DEFAULT PRIVILEGES FOR ROLE store_migrator IN SCHEMA commerce, analytics
    REVOKE USAGE, SELECT ON SEQUENCES FROM store_api;
ALTER DEFAULT PRIVILEGES FOR ROLE store_migrator IN SCHEMA commerce, analytics
    REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM store_api;

REVOKE USAGE, CREATE ON SCHEMA commerce FROM order_owner;
REVOKE USAGE ON SCHEMA commerce, analytics FROM store_api, mc_api, backup_reader;
