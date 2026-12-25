package com.captionit.service;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;

public final class Rows {

    private Rows() {
    }

    public record Party(
            int id,
            int roomId,
            int numRounds,
            int maxPlayers,
            int roundTime,
            int modalityId,
            String status,
            String phase,
            int currentRound,
            Instant roundDeadline,
            Instant voteDeadline,
            Instant rankingDeadline) {

        public Party phase(String newPhase, int round, Instant roundDeadline, Instant voteDeadline, Instant rankingDeadline) {
            return new Party(id, roomId, numRounds, maxPlayers, roundTime, modalityId, status, newPhase, round,
                    roundDeadline, voteDeadline, rankingDeadline);
        }

        public Party status(String newStatus, String newPhase, int round, Instant roundDeadline, Instant voteDeadline,
                Instant rankingDeadline) {
            return new Party(id, roomId, numRounds, maxPlayers, roundTime, modalityId, newStatus, newPhase, round,
                    roundDeadline, voteDeadline, rankingDeadline);
        }
    }

    public record Player(int id, String username, boolean isHost) {
    }

    public record Round(int id, int roundNumber, String content) {
    }

    public record Answer(int id, int userId) {
    }

    public record Vote(int answerId, int userId) {
    }

    public static Party party(ResultSet rs) throws SQLException {
        return new Party(
                rs.getInt("id"),
                rs.getInt("room_id"),
                rs.getInt("num_rounds"),
                rs.getInt("max_players"),
                rs.getInt("round_time"),
                rs.getInt("modality_id"),
                rs.getString("status"),
                rs.getString("phase"),
                rs.getInt("current_round"),
                instant(rs, "round_deadline"),
                instant(rs, "vote_deadline"),
                instant(rs, "ranking_deadline"));
    }

    public static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp timestamp = rs.getTimestamp(column);
        return timestamp == null ? null : timestamp.toInstant();
    }
}
