package com.captionit.service;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.captionit.auth.AuthContext;
import com.captionit.config.AppProperties;
import com.captionit.sse.SseHub;
import com.captionit.web.ApiException;

/**
 * Regles del joc al servidor: fases, torns, respostes, vots i puntuacions.
 * Totes les comprovacions de pertinença, amfitrió, torn i vot es fan aquí;
 * el client només rep l'estat que li pertoca.
 */
@Service
public class GameService {

    private final JdbcClient jdbc;
    private final AppProperties properties;
    private final SseHub hub;

    public GameService(JdbcClient jdbc, AppProperties properties, SseHub hub) {
        this.jdbc = jdbc;
        this.properties = properties;
        this.hub = hub;
    }

    @Transactional
    public Map<String, Object> state(int roomId, int userId) {
        Rows.Party party = lockParty(roomId);
        Instant now = Instant.now();
        party = reconcile(party, now);
        return buildState(roomId, userId, party, now);
    }

    @Transactional
    public Map<String, Object> startGame(AuthContext auth) {
        Rows.Party party = lockParty(auth.roomId());
        boolean isHost = jdbc.sql("SELECT is_host FROM players WHERE id = ? AND room_id = ?")
                .params(auth.userId(), auth.roomId())
                .query(Boolean.class)
                .optional()
                .orElse(false);
        if (!isHost) {
            throw ApiException.forbidden("Only the host can start the game");
        }
        if (!"lobby".equals(party.phase()) && !"finished".equals(party.phase())) {
            throw ApiException.conflict("The game is already in progress");
        }

        List<String> templates = new ArrayList<>(jdbc.sql("SELECT content FROM templates WHERE modality_id = ?")
                .param(party.modalityId())
                .query(String.class)
                .list());
        if (templates.isEmpty()) {
            throw ApiException.conflict("No prompts are available for this game mode");
        }
        Collections.shuffle(templates, ThreadLocalRandom.current());

        jdbc.sql("DELETE FROM rounds WHERE party_id = ?").param(party.id()).update();
        for (int roundNumber = 1; roundNumber <= party.numRounds(); roundNumber++) {
            String content = templates.get((roundNumber - 1) % templates.size());
            jdbc.sql("INSERT INTO rounds (party_id, round_number, content) VALUES (?, ?, ?)")
                    .params(party.id(), roundNumber, content)
                    .update();
        }

        Instant now = Instant.now();
        Instant roundDeadline = now.plusSeconds(party.roundTime() + (long) properties.startCountdownSeconds());
        jdbc.sql("""
                UPDATE parties
                SET status = 'playing', phase = 'answering', current_round = 1,
                    started_at = ?, round_deadline = ?, vote_deadline = NULL, ranking_deadline = NULL
                WHERE id = ?
                """)
                .params(Timestamp.from(now), Timestamp.from(roundDeadline), party.id())
                .update();
        hub.publish(auth.roomId(), "game-started");

        Rows.Party updated = lockParty(auth.roomId());
        return buildState(auth.roomId(), auth.userId(), updated, now);
    }

    @Transactional
    public Map<String, Object> submitAnswer(AuthContext auth, String rawContent) {
        if (rawContent == null) {
            throw ApiException.badRequest("Answer is required");
        }
        String content = rawContent.strip();
        int length = content.codePointCount(0, content.length());
        if (length < 1 || length > 255) {
            throw ApiException.badRequest("Answer must be between 1 and 255 characters");
        }
        if (content.chars().anyMatch(ch -> Character.isISOControl(ch) && ch != '\n' && ch != '\t')) {
            throw ApiException.badRequest("Answer contains invalid characters");
        }

        Rows.Party party = lockParty(auth.roomId());
        Instant now = Instant.now();
        party = reconcile(party, now);
        if (!"playing".equals(party.status()) || !"answering".equals(party.phase())) {
            throw ApiException.conflict("Answers are closed for this round");
        }
        if (party.roundDeadline() != null && !now.isBefore(party.roundDeadline())) {
            throw ApiException.conflict("Time is up for this round");
        }
        Rows.Round round = currentRound(party);
        int already = count("SELECT COUNT(*) FROM answers WHERE round_id = ? AND user_id = ?", round.id(), auth.userId());
        if (already > 0) {
            throw ApiException.conflict("You already answered this round");
        }

        try {
            jdbc.sql("INSERT INTO answers (round_id, user_id, content) VALUES (?, ?, ?)")
                    .params(round.id(), auth.userId(), content)
                    .update();
        } catch (DataIntegrityViolationException ex) {
            throw ApiException.conflict("You already answered this round");
        }
        hub.publish(auth.roomId(), "game-updated");

        Instant after = Instant.now();
        party = reconcile(party, after);
        return buildState(auth.roomId(), auth.userId(), party, after);
    }

    @Transactional
    public Map<String, Object> submitVote(AuthContext auth, Integer rawAnswerId) {
        if (rawAnswerId == null || rawAnswerId <= 0) {
            throw ApiException.badRequest("A valid answer is required");
        }

        Rows.Party party = lockParty(auth.roomId());
        Instant now = Instant.now();
        party = reconcile(party, now);
        if (!"playing".equals(party.status()) || !"voting".equals(party.phase())) {
            throw ApiException.conflict("Voting is closed for this round");
        }
        if (party.voteDeadline() != null && !now.isBefore(party.voteDeadline())) {
            throw ApiException.conflict("Time is up for voting");
        }
        Rows.Round round = currentRound(party);
        Rows.Answer answer = jdbc.sql("SELECT id, user_id FROM answers WHERE id = ? AND round_id = ?")
                .params(rawAnswerId, round.id())
                .query((rs, rowNum) -> new Rows.Answer(rs.getInt("id"), rs.getInt("user_id")))
                .optional()
                .orElseThrow(() -> ApiException.notFound("Answer not available"));
        if (answer.userId() == auth.userId()) {
            throw ApiException.badRequest("You cannot vote for your own answer");
        }
        int already = count("""
                SELECT COUNT(*) FROM votes v
                JOIN answers a ON a.id = v.answer_id
                WHERE v.user_id = ? AND a.round_id = ?
                """, auth.userId(), round.id());
        if (already > 0) {
            throw ApiException.conflict("You already voted in this round");
        }

        try {
            jdbc.sql("INSERT INTO votes (answer_id, user_id) VALUES (?, ?)")
                    .params(answer.id(), auth.userId())
                    .update();
        } catch (DataIntegrityViolationException ex) {
            throw ApiException.conflict("Vote not allowed");
        }
        hub.publish(auth.roomId(), "game-updated");

        Instant after = Instant.now();
        party = reconcile(party, after);
        return buildState(auth.roomId(), auth.userId(), party, after);
    }

    private Rows.Party lockParty(int roomId) {
        return jdbc.sql("""
                SELECT id, room_id, num_rounds, max_players, round_time, modality_id,
                       status, phase, current_round, round_deadline, vote_deadline, ranking_deadline
                FROM parties WHERE room_id = ? FOR UPDATE
                """)
                .param(roomId)
                .query((rs, rowNum) -> Rows.party(rs))
                .optional()
                .orElseThrow(() -> ApiException.notFound("Room not found"));
    }

    /**
     * Avança la màquina d'estats segons les respostes, els vots i els terminis.
     * Els terminis es comproven al servidor; el client només els mostra.
     */
    private Rows.Party reconcile(Rows.Party party, Instant now) {
        if (!"playing".equals(party.status())) {
            return party;
        }
        int playerCount = count("SELECT COUNT(*) FROM players WHERE room_id = ?", party.roomId());
        if (playerCount == 0) {
            return party;
        }

        switch (party.phase()) {
            case "answering" -> {
                Rows.Round round = currentRound(party);
                int answered = count("SELECT COUNT(*) FROM answers WHERE round_id = ?", round.id());
                boolean allAnswered = answered >= playerCount;
                boolean expired = party.roundDeadline() != null && !now.isBefore(party.roundDeadline());
                if (allAnswered || expired) {
                    Instant voteDeadline = now.plusSeconds(properties.voteSeconds());
                    jdbc.sql("UPDATE parties SET phase = 'voting', vote_deadline = ? WHERE id = ?")
                            .params(Timestamp.from(voteDeadline), party.id())
                            .update();
                    hub.publish(party.roomId(), "game-updated");
                    return party.phase("voting", party.currentRound(), party.roundDeadline(), voteDeadline, null);
                }
            }
            case "voting" -> {
                Rows.Round round = currentRound(party);
                int eligible = eligibleVoters(party, round);
                int voted = votedCount(party, round);
                boolean allVoted = eligible == 0 || voted >= eligible;
                boolean expired = party.voteDeadline() != null && !now.isBefore(party.voteDeadline());
                if (allVoted || expired) {
                    Instant rankingDeadline = now.plusSeconds(properties.rankingSeconds());
                    jdbc.sql("UPDATE parties SET phase = 'ranking', ranking_deadline = ? WHERE id = ?")
                            .params(Timestamp.from(rankingDeadline), party.id())
                            .update();
                    hub.publish(party.roomId(), "game-updated");
                    return party.phase("ranking", party.currentRound(), party.roundDeadline(), party.voteDeadline(),
                            rankingDeadline);
                }
            }
            case "ranking" -> {
                boolean expired = party.rankingDeadline() != null && !now.isBefore(party.rankingDeadline());
                if (expired) {
                    if (party.currentRound() < party.numRounds()) {
                        int nextRound = party.currentRound() + 1;
                        Instant roundDeadline = now.plusSeconds(party.roundTime() + (long) properties.startCountdownSeconds());
                        jdbc.sql("""
                                UPDATE parties
                                SET phase = 'answering', current_round = ?, round_deadline = ?,
                                    vote_deadline = NULL, ranking_deadline = NULL
                                WHERE id = ?
                                """)
                                .params(nextRound, Timestamp.from(roundDeadline), party.id())
                                .update();
                        hub.publish(party.roomId(), "game-updated");
                        return party.phase("answering", nextRound, roundDeadline, null, null);
                    }
                    jdbc.sql("""
                            UPDATE parties
                            SET status = 'finished', phase = 'finished',
                                round_deadline = NULL, vote_deadline = NULL, ranking_deadline = NULL
                            WHERE id = ?
                            """)
                            .param(party.id())
                            .update();
                    hub.publish(party.roomId(), "game-updated");
                    return party.status("finished", "finished", party.currentRound(), null, null, null);
                }
            }
            default -> {
                // Fase desconeguda: no es fa res.
            }
        }
        return party;
    }

    private int eligibleVoters(Rows.Party party, Rows.Round round) {
        return count("""
                SELECT COUNT(*) FROM players p
                WHERE p.room_id = ?
                  AND EXISTS (
                    SELECT 1 FROM answers a
                    WHERE a.round_id = ? AND a.user_id <> p.id
                  )
                """, party.roomId(), round.id());
    }

    private int votedCount(Rows.Party party, Rows.Round round) {
        return count("""
                SELECT COUNT(DISTINCT v.user_id)
                FROM votes v
                JOIN answers a ON a.id = v.answer_id
                JOIN players p ON p.id = v.user_id AND p.room_id = ?
                WHERE a.round_id = ?
                """, party.roomId(), round.id());
    }

    private Rows.Round currentRound(Rows.Party party) {
        return jdbc.sql("SELECT id, round_number, content FROM rounds WHERE party_id = ? AND round_number = ?")
                .params(party.id(), party.currentRound())
                .query((rs, rowNum) -> new Rows.Round(rs.getInt("id"), rs.getInt("round_number"), rs.getString("content")))
                .optional()
                .orElseThrow(() -> ApiException.conflict("Round not available"));
    }

    private Map<String, Object> buildState(int roomId, int userId, Rows.Party party, Instant now) {
        String roomCode = jdbc.sql("SELECT code FROM rooms WHERE id = ?")
                .param(roomId)
                .query(String.class)
                .optional()
                .orElseThrow(() -> ApiException.notFound("Room not found"));
        List<Rows.Player> players = jdbc.sql("SELECT id, username, is_host FROM players WHERE room_id = ? ORDER BY id")
                .param(roomId)
                .query((rs, rowNum) -> new Rows.Player(rs.getInt("id"), rs.getString("username"), rs.getBoolean("is_host")))
                .list();
        Rows.Player me = players.stream()
                .filter(player -> player.id() == userId)
                .findFirst()
                .orElseThrow(ApiException::unauthorized);

        Map<String, Object> state = new LinkedHashMap<>();
        Map<String, Object> room = new LinkedHashMap<>();
        room.put("code", roomCode.trim());
        room.put("maxPlayers", party.maxPlayers());
        room.put("playerCount", players.size());
        state.put("room", room);

        Map<String, Object> meMap = new LinkedHashMap<>();
        meMap.put("id", me.id());
        meMap.put("username", me.username());
        meMap.put("isHost", me.isHost());
        state.put("me", meMap);

        List<Map<String, Object>> playerList = new ArrayList<>();
        for (Rows.Player player : players) {
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("id", player.id());
            entry.put("username", player.username());
            entry.put("isHost", player.isHost());
            playerList.add(entry);
        }
        state.put("players", playerList);

        Map<String, Object> partyMap = new LinkedHashMap<>();
        partyMap.put("numRounds", party.numRounds());
        partyMap.put("roundTime", party.roundTime());
        partyMap.put("modalityId", party.modalityId());
        partyMap.put("status", party.status());
        partyMap.put("phase", party.phase());
        partyMap.put("round", party.currentRound());
        partyMap.put("answerRemainingMs", remainingMs(now, party.roundDeadline()));
        partyMap.put("voteRemainingMs", remainingMs(now, party.voteDeadline()));
        partyMap.put("rankingRemainingMs", remainingMs(now, party.rankingDeadline()));
        partyMap.put("serverTime", now.toString());
        state.put("party", partyMap);

        switch (party.phase()) {
            case "answering" -> {
                Rows.Round round = currentRound(party);
                Map<String, Object> roundMap = new LinkedHashMap<>();
                roundMap.put("number", round.roundNumber());
                roundMap.put("content", round.content());
                state.put("round", roundMap);
                Map<String, Object> myAnswer = jdbc.sql("SELECT id, content FROM answers WHERE round_id = ? AND user_id = ?")
                        .params(round.id(), userId)
                        .query((rs, rowNum) -> {
                            Map<String, Object> answer = new LinkedHashMap<>();
                            answer.put("id", rs.getInt("id"));
                            answer.put("content", rs.getString("content"));
                            return answer;
                        })
                        .optional()
                        .orElse(null);
                state.put("myAnswer", myAnswer);
                state.put("answeredCount", count("SELECT COUNT(*) FROM answers WHERE round_id = ?", round.id()));
            }
            case "voting" -> {
                Rows.Round round = currentRound(party);
                List<Map<String, Object>> options = jdbc.sql("""
                        SELECT id, content FROM answers
                        WHERE round_id = ? AND user_id <> ?
                        ORDER BY id
                        """)
                        .params(round.id(), userId)
                        .query((rs, rowNum) -> {
                            Map<String, Object> option = new LinkedHashMap<>();
                            option.put("id", rs.getInt("id"));
                            option.put("content", rs.getString("content"));
                            return option;
                        })
                        .list();
                state.put("voteOptions", options);
                Integer myVoteAnswerId = jdbc.sql("""
                        SELECT v.answer_id FROM votes v
                        JOIN answers a ON a.id = v.answer_id
                        WHERE v.user_id = ? AND a.round_id = ?
                        """)
                        .params(userId, round.id())
                        .query(Integer.class)
                        .optional()
                        .orElse(null);
                if (myVoteAnswerId != null) {
                    Map<String, Object> myVote = new LinkedHashMap<>();
                    myVote.put("answerId", myVoteAnswerId);
                    state.put("myVote", myVote);
                } else {
                    state.put("myVote", null);
                }
                state.put("votedCount", votedCount(party, round));
                state.put("eligibleVoterCount", eligibleVoters(party, round));
            }
            case "ranking" -> {
                state.put("roundScores", roundScores(party, party.currentRound(), players));
                state.put("totalScores", totalScores(party, players));
            }
            case "finished" -> {
                state.put("roundScores", roundScores(party, party.currentRound(), players));
                state.put("totalScores", totalScores(party, players));
            }
            default -> {
                // Lobby: només jugadors i configuració.
            }
        }
        return state;
    }

    private Map<Integer, Integer> roundScores(Rows.Party party, int roundNumber, List<Rows.Player> players) {
        List<Integer> playerIds = players.stream().map(Rows.Player::id).toList();
        Rows.Round round = jdbc.sql("SELECT id, round_number, content FROM rounds WHERE party_id = ? AND round_number = ?")
                .params(party.id(), roundNumber)
                .query((rs, rowNum) -> new Rows.Round(rs.getInt("id"), rs.getInt("round_number"), rs.getString("content")))
                .optional()
                .orElse(null);
        if (round == null) {
            Map<Integer, Integer> zeros = new LinkedHashMap<>();
            playerIds.forEach(id -> zeros.put(id, 0));
            return zeros;
        }
        List<Rows.Answer> answers = jdbc.sql("SELECT id, user_id FROM answers WHERE round_id = ?")
                .param(round.id())
                .query((rs, rowNum) -> new Rows.Answer(rs.getInt("id"), rs.getInt("user_id")))
                .list();
        List<Rows.Vote> votes = jdbc.sql("""
                SELECT v.answer_id, v.user_id FROM votes v
                JOIN answers a ON a.id = v.answer_id
                WHERE a.round_id = ?
                """)
                .param(round.id())
                .query((rs, rowNum) -> new Rows.Vote(rs.getInt("answer_id"), rs.getInt("user_id")))
                .list();
        return ScoreCalculator.roundScores(playerIds, answers, votes);
    }

    private Map<Integer, Integer> totalScores(Rows.Party party, List<Rows.Player> players) {
        Map<Integer, Integer> totals = new LinkedHashMap<>();
        players.forEach(player -> totals.put(player.id(), 0));
        List<Integer> roundNumbers = jdbc.sql("SELECT round_number FROM rounds WHERE party_id = ? ORDER BY round_number")
                .param(party.id())
                .query(Integer.class)
                .list();
        for (Integer roundNumber : roundNumbers) {
            Map<Integer, Integer> scores = roundScores(party, roundNumber, players);
            scores.forEach((playerId, points) -> totals.merge(playerId, points, Integer::sum));
        }
        return totals;
    }

    private static long remainingMs(Instant now, Instant deadline) {
        if (deadline == null) {
            return 0L;
        }
        long millis = Duration.between(now, deadline).toMillis();
        return Math.max(0L, millis);
    }

    private int count(String sql, Object... params) {
        Long value = jdbc.sql(sql).params(params).query(Long.class).single();
        return value == null ? 0 : value.intValue();
    }
}
