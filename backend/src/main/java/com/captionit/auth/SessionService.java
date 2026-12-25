package com.captionit.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.captionit.config.AppProperties;
import com.captionit.web.ApiException;

/**
 * Sessiions per jugador amb cookie HttpOnly/Secure/SameSite=Lax. A la base de
 * dades només es desa el hash SHA-256 del token; el token en clar només viatja
 * a la cookie del navegador.
 */
@Service
public class SessionService {

    private final JdbcClient jdbc;
    private final AppProperties properties;
    private final SecureRandom secureRandom = new SecureRandom();

    public SessionService(JdbcClient jdbc, AppProperties properties) {
        this.jdbc = jdbc;
        this.properties = properties;
    }

    public String newToken() {
        byte[] bytes = new byte[32];
        secureRandom.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    public static String hashToken(String token) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 not available", ex);
        }
    }

    public String cookieToken(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        String name = properties.cookieName();
        for (Cookie cookie : cookies) {
            if (name.equals(cookie.getName())) {
                String value = cookie.getValue();
                if (value != null && !value.isBlank() && value.length() <= 128) {
                    return value;
                }
            }
        }
        return null;
    }

    public Optional<AuthContext> resolve(HttpServletRequest request) {
        String token = cookieToken(request);
        if (token == null) {
            return Optional.empty();
        }
        String hash = hashToken(token);
        return jdbc.sql("""
                SELECT s.id AS session_id, s.user_id, s.room_id, p.username, p.is_host, s.token_hash
                FROM sessions s
                JOIN players p ON p.id = s.user_id AND p.room_id = s.room_id
                JOIN rooms r ON r.id = s.room_id
                WHERE s.token_hash = ? AND s.expires_at > now()
                """)
                .param(hash)
                .query((rs, rowNum) -> new AuthContext(
                        rs.getLong("session_id"),
                        rs.getInt("user_id"),
                        rs.getInt("room_id"),
                        rs.getString("username"),
                        rs.getBoolean("is_host"),
                        rs.getString("token_hash").trim()))
                .optional();
    }

    public AuthContext require(HttpServletRequest request) {
        return resolve(request).orElseThrow(ApiException::unauthorized);
    }

    public void createSession(HttpServletResponse response, int userId, int roomId) {
        String token = newToken();
        Instant expiresAt = Instant.now().plusSeconds(properties.sessionMaxAgeSeconds());
        jdbc.sql("INSERT INTO sessions (token_hash, user_id, room_id, expires_at) VALUES (?, ?, ?, ?)")
                .params(hashToken(token), userId, roomId, Timestamp.from(expiresAt))
                .update();

        ResponseCookie cookie = ResponseCookie.from(properties.cookieName(), token)
                .httpOnly(true)
                .secure(properties.cookieSecure())
                .sameSite("Lax")
                .path(properties.cookiePath())
                .maxAge(Duration.ofSeconds(properties.sessionMaxAgeSeconds()))
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    public void clearCookie(HttpServletResponse response) {
        ResponseCookie cookie = ResponseCookie.from(properties.cookieName(), "")
                .httpOnly(true)
                .secure(properties.cookieSecure())
                .sameSite("Lax")
                .path(properties.cookiePath())
                .maxAge(Duration.ZERO)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    /**
     * Neteja periòdica de sessions caducades, jugadors orfes i sales buides.
     */
    @Scheduled(fixedDelay = 3_600_000L, initialDelay = 60_000L)
    @Transactional
    public void cleanupExpiredSessions() {
        jdbc.sql("DELETE FROM sessions WHERE expires_at <= now()").update();
        jdbc.sql("DELETE FROM players p WHERE NOT EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = p.id)").update();
        List<Integer> hostlessRooms = jdbc.sql("""
                SELECT r.id FROM rooms r
                WHERE EXISTS (SELECT 1 FROM players p WHERE p.room_id = r.id)
                  AND NOT EXISTS (SELECT 1 FROM players h WHERE h.room_id = r.id AND h.is_host)
                """).query(Integer.class).list();
        for (Integer roomId : hostlessRooms) {
            jdbc.sql("""
                    UPDATE players SET is_host = true
                    WHERE id = (SELECT min(id) FROM players WHERE room_id = ?)
                      AND room_id = ?
                    """).params(roomId, roomId).update();
        }
        jdbc.sql("DELETE FROM rooms r WHERE NOT EXISTS (SELECT 1 FROM players p WHERE p.room_id = r.id)").update();
    }
}
