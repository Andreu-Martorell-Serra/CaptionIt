package com.captionit.service;

import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.captionit.auth.AuthContext;
import com.captionit.auth.SessionService;
import com.captionit.config.AppProperties;
import com.captionit.sse.SseHub;
import com.captionit.web.ApiException;

/**
 * Gestió de sales: crear, unir-se i sortir. Els codis de sala es generen al
 * servidor amb SecureRandom i les comprovacions de capacitat i nom es fan
 * dins de la mateixa transacció que bloqueja la partida.
 */
@Service
public class RoomService {

    private static final String CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int CODE_LENGTH = 8;

    private final JdbcClient jdbc;
    private final SessionService sessions;
    private final GameService game;
    private final SseHub hub;
    private final AppProperties properties;
    private final SecureRandom secureRandom = new SecureRandom();

    public RoomService(JdbcClient jdbc, SessionService sessions, GameService game, SseHub hub,
            AppProperties properties) {
        this.jdbc = jdbc;
        this.sessions = sessions;
        this.game = game;
        this.hub = hub;
        this.properties = properties;
    }

    @Transactional
    public Map<String, Object> createRoom(String rawUsername, int numRounds, int maxPlayers, int roundTime,
            int modalityId, HttpServletRequest request, HttpServletResponse response) {
        leavePreviousRoom(request);
        String username = validateUsername(rawUsername);
        if (numRounds < 1 || numRounds > 20) {
            throw ApiException.badRequest("Number of rounds must be between 1 and 20");
        }
        if (maxPlayers < 2 || maxPlayers > 12) {
            throw ApiException.badRequest("Maximum players must be between 2 and 12");
        }
        if (roundTime < 15 || roundTime > 180) {
            throw ApiException.badRequest("Round duration must be between 15 and 180 seconds");
        }
        int modalityCount = count("SELECT COUNT(*) FROM modalities WHERE id = ?", modalityId);
        if (modalityCount == 0) {
            throw ApiException.badRequest("Unknown game mode");
        }

        String code = generateUniqueCode();
        Integer roomId = jdbc.sql("INSERT INTO rooms (code) VALUES (?) RETURNING id")
                .param(code)
                .query(Integer.class)
                .single();
        if (roomId == null) {
            throw new IllegalStateException("Room insert did not return an id");
        }
        jdbc.sql("""
                INSERT INTO parties (room_id, num_rounds, max_players, round_time, modality_id)
                VALUES (?, ?, ?, ?, ?)
                """)
                .params(roomId, numRounds, maxPlayers, roundTime, modalityId)
                .update();
        Integer playerId = jdbc.sql("""
                INSERT INTO players (room_id, username, is_host)
                VALUES (?, ?, true)
                RETURNING id
                """)
                .params(roomId, username)
                .query(Integer.class)
                .single();
        if (playerId == null) {
            throw new IllegalStateException("Player insert did not return an id");
        }
        sessions.createSession(response, playerId, roomId);
        return game.state(roomId, playerId);
    }

    @Transactional
    public Map<String, Object> joinRoom(String rawCode, String rawUsername, HttpServletRequest request,
            HttpServletResponse response) {
        leavePreviousRoom(request);
        String code = rawCode == null ? "" : rawCode.strip().toUpperCase();
        if (!code.matches("^[A-HJ-NP-Z2-9]{8}$")) {
            throw ApiException.notFound("No room exists with that code");
        }
        String username = validateUsername(rawUsername);

        // Bloqueja la partida per serialitzar unir-se i comprovar l'aforament.
        JoinTarget target = jdbc.sql("""
                SELECT p.max_players, p.phase, r.id AS room_id
                FROM rooms r
                JOIN parties p ON p.room_id = r.id
                WHERE r.code = ?
                FOR UPDATE OF p
                """)
                .param(code)
                .query((rs, rowNum) -> new JoinTarget(rs.getInt("room_id"), rs.getInt("max_players"), rs.getString("phase")))
                .optional()
                .orElseThrow(() -> ApiException.notFound("No room exists with that code"));
        int roomId = target.roomId();
        int maxPlayers = target.maxPlayers();
        String phase = target.phase();
        if (!"lobby".equals(phase) && !"finished".equals(phase)) {
            throw ApiException.conflict("This game is already in progress");
        }
        int playerCount = count("SELECT COUNT(*) FROM players WHERE room_id = ?", roomId);
        if (playerCount >= maxPlayers) {
            throw ApiException.conflict("This room is full");
        }
        int duplicate = count("SELECT COUNT(*) FROM players WHERE room_id = ? AND lower(username) = lower(?)",
                roomId, username);
        if (duplicate > 0) {
            throw ApiException.conflict("That username is already taken");
        }

        Integer playerId;
        try {
            playerId = jdbc.sql("""
                    INSERT INTO players (room_id, username, is_host)
                    VALUES (?, ?, false)
                    RETURNING id
                    """)
                    .params(roomId, username)
                    .query(Integer.class)
                    .single();
        } catch (DataIntegrityViolationException ex) {
            throw ApiException.conflict("That username is already taken");
        }
        if (playerId == null) {
            throw new IllegalStateException("Player insert did not return an id");
        }
        sessions.createSession(response, playerId, roomId);
        hub.publish(roomId, "game-updated");
        return game.state(roomId, playerId);
    }

    private record JoinTarget(int roomId, int maxPlayers, String phase) {
    }

    /**
     * Si el navegador encara porta una sessió d'una sala anterior, la deixa
     * abans de crear-ne o unir-se'n a una altra, per no deixar jugadors orfes.
     */
    private void leavePreviousRoom(HttpServletRequest request) {
        sessions.resolve(request).ifPresent(this::leaveRoom);
    }

    @Transactional
    public void leaveRoom(AuthContext auth) {
        // Bloqueja la partida perquè sortir i canviar d'amfitrió sigui atòmic.
        jdbc.sql("SELECT id FROM parties WHERE room_id = ? FOR UPDATE")
                .param(auth.roomId())
                .query(Integer.class)
                .optional();

        List<Integer> playerIds = jdbc.sql("SELECT id FROM players WHERE room_id = ? ORDER BY id FOR UPDATE")
                .param(auth.roomId())
                .query(Integer.class)
                .list();
        if (!playerIds.contains(auth.userId())) {
            throw ApiException.unauthorized();
        }

        if (playerIds.size() == 1) {
            jdbc.sql("DELETE FROM rooms WHERE id = ?").param(auth.roomId()).update();
            hub.publishAndCloseRoom(auth.roomId());
            return;
        }

        boolean wasHost = playerIds.stream()
                .filter(id -> id == auth.userId())
                .findFirst()
                .map(id -> jdbc.sql("SELECT is_host FROM players WHERE id = ?")
                        .param(id)
                        .query(Boolean.class)
                        .single())
                .orElse(false);

        jdbc.sql("DELETE FROM players WHERE id = ? AND room_id = ?")
                .params(auth.userId(), auth.roomId())
                .update();

        if (wasHost) {
            Integer nextHost = playerIds.stream().filter(id -> id != auth.userId()).findFirst().orElse(null);
            if (nextHost != null) {
                jdbc.sql("UPDATE players SET is_host = true WHERE id = ? AND room_id = ?")
                        .params(nextHost, auth.roomId())
                        .update();
            }
        }
        hub.publish(auth.roomId(), "game-updated");
    }

    public static String validateUsername(String rawUsername) {
        if (rawUsername == null) {
            throw ApiException.badRequest("Username is required");
        }
        String username = rawUsername.strip();
        int length = username.codePointCount(0, username.length());
        if (length < 1 || length > 32) {
            throw ApiException.badRequest("Username must be between 1 and 32 characters");
        }
        if (username.chars().anyMatch(ch -> Character.isISOControl(ch) || ch == '<' || ch == '>')) {
            throw ApiException.badRequest("Username contains invalid characters");
        }
        return username;
    }

    private String generateUniqueCode() {
        for (int attempt = 0; attempt < 20; attempt++) {
            StringBuilder builder = new StringBuilder(CODE_LENGTH);
            for (int i = 0; i < CODE_LENGTH; i++) {
                builder.append(CODE_ALPHABET.charAt(secureRandom.nextInt(CODE_ALPHABET.length())));
            }
            String code = builder.toString();
            int exists = count("SELECT COUNT(*) FROM rooms WHERE code = ?", code);
            if (exists == 0) {
                return code;
            }
        }
        throw new IllegalStateException("Unable to generate a unique room code");
    }

    private int count(String sql, Object... params) {
        Long value = jdbc.sql(sql).params(params).query(Long.class).single();
        return value == null ? 0 : value.intValue();
    }
}
