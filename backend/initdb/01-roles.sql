-- The PostgreSQL image creates the postgres role and sets its password from
-- POSTGRES_PASSWORD.
\getenv db_password POSTGRES_PASSWORD

SELECT format('CREATE ROLE postgres WITH LOGIN SUPERUSER PASSWORD %L', :'db_password')
WHERE NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'postgres')
\gexec

ALTER ROLE postgres WITH LOGIN SUPERUSER PASSWORD :'db_password';

SELECT 'CREATE ROLE anon NOINHERIT'
WHERE NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'anon')
\gexec

SELECT format('CREATE ROLE authenticator WITH LOGIN PASSWORD %L', :'db_password')
WHERE NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'authenticator')
\gexec

ALTER ROLE authenticator WITH LOGIN PASSWORD :'db_password';

SELECT format('CREATE ROLE game_writer WITH LOGIN BYPASSRLS PASSWORD %L', :'db_password')
WHERE NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'game_writer')
\gexec

ALTER ROLE game_writer WITH LOGIN BYPASSRLS PASSWORD :'db_password';

GRANT anon TO authenticator;

GRANT USAGE ON SCHEMA public TO anon;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO game_writer;
GRANT ALL ON ALL TABLES IN SCHEMA public TO game_writer;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO game_writer;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO game_writer;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO game_writer;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO game_writer;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO game_writer;