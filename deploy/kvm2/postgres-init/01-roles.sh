#!/bin/sh
# Runs once, on the first start of an empty data volume.
# yojo_owner: owns the schema, used ONLY by the one-off "migrate" service.
# yojo_app:   what the API and worker use. Read/write rows only: no DDL, no superuser, cannot create roles or databases.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v owner_pw="$YOJO_OWNER_PASSWORD" -v app_pw="$YOJO_APP_PASSWORD" <<'SQL'
CREATE ROLE yojo_owner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'owner_pw';
CREATE ROLE yojo_app   LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'app_pw';
CREATE DATABASE yojo OWNER yojo_owner;
REVOKE ALL ON DATABASE yojo FROM PUBLIC;
GRANT CONNECT ON DATABASE yojo TO yojo_app;
\connect yojo
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO yojo_owner;
GRANT USAGE ON SCHEMA public TO yojo_app;
ALTER DEFAULT PRIVILEGES FOR ROLE yojo_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO yojo_app;
ALTER DEFAULT PRIVILEGES FOR ROLE yojo_owner IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO yojo_app;
ALTER DEFAULT PRIVILEGES FOR ROLE yojo_owner IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO yojo_app;
SQL
