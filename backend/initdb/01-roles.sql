-- Rols mínims de CaptionIt.
-- El backend Java/Spring Boot connecta com a captionit_app: sense SUPERUSER,
-- sense BYPASSRLS i sense propietat de taules. No existeix cap rol anònim ni
-- cap rol amb privilegis de PostgREST (l'antic model s'ha retirat).
\getenv app_password CAPTIONIT_APP_PASSWORD

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'captionit_app') THEN
        CREATE ROLE captionit_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
            NOINHERIT NOREPLICATION NOBYPASSRLS;
    END IF;
END
$$;

ALTER ROLE captionit_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
    NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD :'app_password';

-- Rols heretats del disseny antic (PostgREST/SSE): s'eliminen si existeixen.
DROP ROLE IF EXISTS anon;
DROP ROLE IF EXISTS authenticator;
DROP ROLE IF EXISTS game_writer;

-- La base de dades només admet connexions de captionit_app (i del superusuari
-- postgres per a administració/backups). Res per a PUBLIC.
DO $$
BEGIN
    EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database());
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO captionit_app', current_database());
END
$$;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
