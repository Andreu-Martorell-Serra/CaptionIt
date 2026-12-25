package com.captionit.auth;

public record AuthContext(
        long sessionId,
        int userId,
        int roomId,
        String username,
        boolean isHost,
        String tokenHash) {
}
