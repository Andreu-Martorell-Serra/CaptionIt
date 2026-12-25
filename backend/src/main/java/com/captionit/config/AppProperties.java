package com.captionit.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Configuració pròpia de l'API. Els valors es poden sobreescriure amb
 * variables d'entorn estàndard de Spring Boot (APP_COOKIE_SECURE,
 * APP_COOKIE_PATH, APP_TRUST_PROXY, APP_SESSION_MAX_AGE_SECONDS, ...).
 */
@ConfigurationProperties(prefix = "app")
public record AppProperties(
        String cookieName,
        String cookiePath,
        boolean cookieSecure,
        long sessionMaxAgeSeconds,
        boolean trustProxy,
        int bodyLimitBytes,
        int voteSeconds,
        int rankingSeconds,
        int startCountdownSeconds,
        int maxSessionsPerUser,
        int maxRequestsPerMinute,
        int maxJoinRequestsPerMinute) {
}
