-- Seguretat per defecte: RLS activat a totes les taules i cap política per a
-- PUBLIC/anon. Només el rol de l'aplicació (captionit_app) té polítiques i
-- permisos DML mínims. Així, si algú concedís permisos a un altre rol per
-- error, RLS continuaria negant-ho tot (default deny).

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE players ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE parties ENABLE ROW LEVEL SECURITY;
ALTER TABLE modalities ENABLE ROW LEVEL SECURITY;
ALTER TABLE templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE votes ENABLE ROW LEVEL SECURITY;

CREATE POLICY app_rooms ON rooms
    FOR ALL TO captionit_app USING (true) WITH CHECK (true);
CREATE POLICY app_players ON players
    FOR ALL TO captionit_app USING (true) WITH CHECK (true);
CREATE POLICY app_sessions ON sessions
    FOR ALL TO captionit_app USING (true) WITH CHECK (true);
CREATE POLICY app_parties ON parties
    FOR ALL TO captionit_app USING (true) WITH CHECK (true);
CREATE POLICY app_rounds ON rounds
    FOR ALL TO captionit_app USING (true) WITH CHECK (true);
CREATE POLICY app_answers ON answers
    FOR ALL TO captionit_app USING (true) WITH CHECK (true);
CREATE POLICY app_votes ON votes
    FOR ALL TO captionit_app USING (true) WITH CHECK (true);

-- Catàleg de només lectura.
CREATE POLICY app_modalities_read ON modalities
    FOR SELECT TO captionit_app USING (true);
CREATE POLICY app_templates_read ON templates
    FOR SELECT TO captionit_app USING (true);

-- Privilegis mínims del rol de l'aplicació.
GRANT USAGE ON SCHEMA public TO captionit_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON rooms, players, sessions, parties, rounds, answers, votes TO captionit_app;
GRANT SELECT ON modalities, templates TO captionit_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO captionit_app;
