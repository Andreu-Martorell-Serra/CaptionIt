-- Triggers mínims. Els esdeveniments en temps real els publica el backend
-- Java (només amb l'id de sala i el nom d'esdeveniment), mai les files.
DROP TRIGGER IF EXISTS tr_check_vote_rules ON votes;
CREATE TRIGGER tr_check_vote_rules
BEFORE INSERT OR UPDATE ON votes
FOR EACH ROW EXECUTE FUNCTION check_vote_rules();
