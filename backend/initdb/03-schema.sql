SET search_path TO public;

-- Sales i jugadors. No es desa cap token de sessió a players.
CREATE TABLE rooms (
    id SERIAL PRIMARY KEY,
    code CHAR(8) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT rooms_code_format CHECK (code ~ '^[A-HJ-NP-Z2-9]{8}$')
);

CREATE TABLE players (
    id SERIAL PRIMARY KEY,
    room_id INT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    username VARCHAR(32) NOT NULL,
    is_host BOOLEAN NOT NULL DEFAULT FALSE,
    last_activity TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT players_username_len CHECK (char_length(btrim(username)) BETWEEN 1 AND 32)
);

CREATE UNIQUE INDEX players_room_username_lower_idx ON players (room_id, lower(username));
CREATE INDEX players_room_id_idx ON players (room_id);
-- Com a molt un amfitrió per sala.
CREATE UNIQUE INDEX players_one_host_per_room_idx ON players (room_id) WHERE is_host;

-- Sessions: només es desa el hash SHA-256 del token (mai el token en clar).
CREATE TABLE sessions (
    id BIGSERIAL PRIMARY KEY,
    token_hash CHAR(64) NOT NULL UNIQUE,
    user_id INT NOT NULL UNIQUE REFERENCES players(id) ON DELETE CASCADE,
    room_id INT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT sessions_hash_format CHECK (token_hash ~ '^[0-9a-f]{64}$')
);

CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);
CREATE INDEX sessions_room_id_idx ON sessions (room_id);

CREATE TABLE modalities (
    id SERIAL PRIMARY KEY,
    category VARCHAR(20) NOT NULL UNIQUE CHECK (category IN ('Image', 'Phrase'))
);

-- Una partida per sala. En començar una nova partida es reinicien les dades
-- de la mateixa fila (les rondes, respostes i vots esborren en cascada).
CREATE TABLE parties (
    id SERIAL PRIMARY KEY,
    room_id INT NOT NULL UNIQUE REFERENCES rooms(id) ON DELETE CASCADE,
    num_rounds SMALLINT NOT NULL CHECK (num_rounds BETWEEN 1 AND 20),
    max_players SMALLINT NOT NULL CHECK (max_players BETWEEN 2 AND 12),
    round_time SMALLINT NOT NULL CHECK (round_time BETWEEN 15 AND 180),
    modality_id INT NOT NULL REFERENCES modalities(id) ON DELETE RESTRICT,
    status VARCHAR(16) NOT NULL DEFAULT 'lobby'
        CHECK (status IN ('lobby', 'playing', 'finished')),
    phase VARCHAR(16) NOT NULL DEFAULT 'lobby'
        CHECK (phase IN ('lobby', 'answering', 'voting', 'ranking', 'finished')),
    current_round SMALLINT NOT NULL DEFAULT 0 CHECK (current_round BETWEEN 0 AND 20),
    round_deadline TIMESTAMPTZ,
    vote_deadline TIMESTAMPTZ,
    ranking_deadline TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    started_at TIMESTAMPTZ
);

CREATE TABLE templates (
    id SERIAL PRIMARY KEY,
    content TEXT NOT NULL,
    modality_id INT NOT NULL REFERENCES modalities(id) ON DELETE CASCADE
);

CREATE INDEX templates_modality_idx ON templates (modality_id);

CREATE TABLE rounds (
    id SERIAL PRIMARY KEY,
    party_id INT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
    round_number SMALLINT NOT NULL CHECK (round_number BETWEEN 1 AND 20),
    content TEXT NOT NULL,
    UNIQUE (party_id, round_number)
);

CREATE TABLE answers (
    id SERIAL PRIMARY KEY,
    round_id INT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
    user_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    content VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT answers_content_len CHECK (char_length(btrim(content)) BETWEEN 1 AND 255),
    -- Una resposta per jugador i ronda.
    UNIQUE (round_id, user_id)
);

CREATE INDEX answers_round_id_idx ON answers (round_id);
CREATE INDEX answers_user_id_idx ON answers (user_id);

CREATE TABLE votes (
    id SERIAL PRIMARY KEY,
    answer_id INT NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
    user_id INT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Un vot per resposta i votant (el vot únic per ronda es comprova amb el
    -- trigger check_vote_rules i també al servei Java).
    UNIQUE (answer_id, user_id)
);

CREATE INDEX votes_answer_id_idx ON votes (answer_id);
CREATE INDEX votes_user_id_idx ON votes (user_id);

INSERT INTO modalities (category) VALUES ('Image'), ('Phrase');
