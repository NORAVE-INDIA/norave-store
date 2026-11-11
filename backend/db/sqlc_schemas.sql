-- Read only by sqlc, never run. The schemas, roles and extensions are created
-- once by infra/neon-bootstrap.sh, so migrations do not create them, but sqlc
-- needs to know the schemas exist before it reads the migrations.
CREATE SCHEMA commerce;
CREATE SCHEMA analytics;
