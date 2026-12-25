package com.captionit.web;

import java.io.IOException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import com.captionit.config.AppProperties;

/**
 * Rate limit en memòria per IP darrere del proxy de confiança:
 * - 60 peticions/minut per a crear sala o unir-s'hi (POST /api/rooms*).
 * - 600 peticions/minut per a la resta de l'API.
 * Les finestres són fixades de 60 segons. Els events SSE només compten en
 * connectar, no mentre el stream és obert.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class RateLimitFilter extends OncePerRequestFilter {

    private static final Pattern IP_CHARS = Pattern.compile("[0-9A-Fa-f:.,\\-]{2,64}");
    private static final long WINDOW_MS = 60_000L;
    private static final int MAX_BUCKETS = 20_000;

    private record Bucket(long windowStart, int count) {
    }

    private final AppProperties properties;
    private final ConcurrentHashMap<String, Bucket> buckets = new ConcurrentHashMap<>();

    public RateLimitFilter(AppProperties properties) {
        this.properties = properties;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String path = request.getRequestURI();
        String ctx = request.getContextPath();
        boolean apiPath = path.equals(ctx + "/api") || path.startsWith(ctx + "/api/");
        if (!apiPath) {
            chain.doFilter(request, response);
            return;
        }

        String ip = clientIp(request);
        String relative = path.substring(ctx.length());
        boolean joinGroup = "/api/rooms".equals(relative)
                || relative.startsWith("/api/rooms/join");
        int limit = joinGroup ? properties.maxJoinRequestsPerMinute() : properties.maxRequestsPerMinute();
        String key = (joinGroup ? "join|" : "api|") + ip;

        if (!allow(key, limit)) {
            response.setStatus(429);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setHeader("Retry-After", "60");
            response.setHeader("Cache-Control", "no-store");
            response.getWriter().write("{\"error\":\"Too many requests\"}");
            return;
        }
        chain.doFilter(request, response);
    }

    private boolean allow(String key, int limit) {
        long now = System.currentTimeMillis();
        if (buckets.size() > MAX_BUCKETS) {
            buckets.entrySet().removeIf(e -> now - e.getValue().windowStart() > 2 * WINDOW_MS);
        }
        final boolean[] allowed = {false};
        buckets.compute(key, (k, current) -> {
            if (current == null || now - current.windowStart() >= WINDOW_MS) {
                allowed[0] = true;
                return new Bucket(now, 1);
            }
            if (current.count() < limit) {
                allowed[0] = true;
                return new Bucket(current.windowStart(), current.count() + 1);
            }
            return current;
        });
        return allowed[0];
    }

    private String clientIp(HttpServletRequest request) {
        if (properties.trustProxy()) {
            String realIp = sanitize(request.getHeader("X-Real-IP"));
            if (realIp != null) {
                return realIp;
            }
            String forwarded = request.getHeader("X-Forwarded-For");
            if (forwarded != null) {
                String first = sanitize(forwarded.split(",")[0]);
                if (first != null) {
                    return first;
                }
            }
        }
        String remote = request.getRemoteAddr();
        return remote != null ? remote : "unknown";
    }

    private static String sanitize(String header) {
        if (header == null || header.isBlank()) {
            return null;
        }
        String value = header.trim();
        return IP_CHARS.matcher(value).matches() ? value : null;
    }
}
