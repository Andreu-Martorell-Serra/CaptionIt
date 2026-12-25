-- Defensa en profunditat per als vots: no autovot i un sol vot per ronda.
-- S'executa com a propietari (postgres) perquè captionit_app no necessita
-- privilegis sobre aquesta funció, i fixa search_path per evitar segrestos.
CREATE OR REPLACE FUNCTION check_vote_rules() RETURNS trigger AS $$
DECLARE
    v_author_id INT;
    v_round_id INT;
BEGIN
    SELECT user_id, round_id INTO v_author_id, v_round_id
    FROM answers
    WHERE id = NEW.answer_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Answer not found.';
    END IF;

    IF v_author_id = NEW.user_id THEN
        RAISE EXCEPTION 'You cannot vote for your own answer.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM votes v
        JOIN answers a ON a.id = v.answer_id
        WHERE v.user_id = NEW.user_id
          AND a.round_id = v_round_id
          AND v.id IS DISTINCT FROM NEW.id
    ) THEN
        RAISE EXCEPTION 'You have already voted in this round.';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION check_vote_rules() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION check_vote_rules() TO captionit_app;
