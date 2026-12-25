package com.captionit.sse;

import java.io.IOException;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import com.captionit.auth.AuthContext;
import com.captionit.config.AppProperties;
import com.captionit.web.ApiException;

/**
 * Hub SSE amb subscripcions autenticades per sala. Els esdeveniments només
 * porten el nom de l'esdeveniment i un objecte buit: mai files, tokens ni
 * dades d'altres sales. Els clients refresquen l'estat amb la seva sessió.
 */
@Component
public class SseHub {

    private static final Logger log = LoggerFactory.getLogger(SseHub.class);
    private static final String EMPTY_DATA = "{}";

    private final AppProperties properties;
    private final Map<Integer, Set<Client>> rooms = new ConcurrentHashMap<>();
    private final AtomicLong sequence = new AtomicLong();
    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(runnable -> {
        Thread thread = new Thread(runnable, "sse-heartbeat");
        thread.setDaemon(true);
        return thread;
    });

    public SseHub(AppProperties properties) {
        this.properties = properties;
    }

    private static final class Client {
        final long id;
        final int userId;
        final SseEmitter emitter;

        Client(long id, int userId, SseEmitter emitter) {
            this.id = id;
            this.userId = userId;
            this.emitter = emitter;
        }
    }

    @PostConstruct
    void startHeartbeat() {
        scheduler.scheduleAtFixedRate(this::heartbeat, 20, 20, TimeUnit.SECONDS);
    }

    @PreDestroy
    void shutdown() {
        scheduler.shutdownNow();
        rooms.values().forEach(clients -> clients.forEach(client -> {
            try {
                client.emitter.complete();
            } catch (Exception ignored) {
                // Tancament durant aturada.
            }
        }));
        rooms.clear();
    }

    public SseEmitter subscribe(AuthContext auth) {
        long existing = rooms.getOrDefault(auth.roomId(), Set.of()).stream()
                .filter(client -> client.userId == auth.userId())
                .count();
        if (existing >= properties.maxSessionsPerUser()) {
            throw ApiException.tooManyRequests("Too many open event streams");
        }

        SseEmitter emitter = new SseEmitter(0L);
        Client client = new Client(sequence.incrementAndGet(), auth.userId(), emitter);
        Set<Client> clients = rooms.computeIfAbsent(auth.roomId(), key -> ConcurrentHashMap.newKeySet());
        clients.add(client);

        Runnable remove = () -> remove(client, auth.roomId(), clients);
        emitter.onCompletion(remove);
        emitter.onTimeout(() -> {
            remove.run();
            emitter.complete();
        });
        emitter.onError(error -> remove.run());

        try {
            emitter.send(SseEmitter.event().name("connected").data(EMPTY_DATA).reconnectTime(3000L));
        } catch (IOException ex) {
            remove.run();
            throw new ApiException(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE, "Event stream unavailable");
        }
        return emitter;
    }

    private void remove(Client client, int roomId, Set<Client> clients) {
        clients.remove(client);
        if (clients.isEmpty()) {
            rooms.remove(roomId, clients);
        }
    }

    /**
     * Publica un esdeveniment mínim després del commit de la transacció activa.
     */
    public void publish(int roomId, String eventName) {
        Runnable action = () -> emit(roomId, eventName);
        if (TransactionSynchronizationManager.isSynchronizationActive()
                && TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    public void publishAndCloseRoom(int roomId) {
        Runnable action = () -> {
            emit(roomId, "room-deleted");
            Set<Client> clients = rooms.remove(roomId);
            if (clients != null) {
                clients.forEach(client -> {
                    try {
                        client.emitter.complete();
                    } catch (Exception ignored) {
                        // Client ja tancat.
                    }
                });
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()
                && TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    public void closeUser(int userId) {
        Runnable action = () -> rooms.values().forEach(clients ->
                clients.removeIf(client -> {
                    if (client.userId == userId) {
                        try {
                            client.emitter.complete();
                        } catch (Exception ignored) {
                            // Client ja tancat.
                        }
                        return true;
                    }
                    return false;
                }));
        if (TransactionSynchronizationManager.isSynchronizationActive()
                && TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    private void emit(int roomId, String eventName) {
        Set<Client> clients = rooms.get(roomId);
        if (clients == null) {
            return;
        }
        for (Client client : clients) {
            try {
                client.emitter.send(SseEmitter.event().name(eventName).data(EMPTY_DATA));
            } catch (Exception ex) {
                remove(client, roomId, clients);
                try {
                    client.emitter.complete();
                } catch (Exception ignored) {
                    // Client ja tancat.
                }
            }
        }
    }

    private void heartbeat() {
        rooms.forEach((roomId, clients) -> {
            for (Client client : clients) {
                try {
                    client.emitter.send(SseEmitter.event().comment("keepalive"));
                } catch (Exception ex) {
                    remove(client, roomId, clients);
                    try {
                        client.emitter.complete();
                    } catch (Exception ignored) {
                        // Client ja tancat.
                    }
                }
            }
        });
    }

    public int subscriberCount(int roomId) {
        Set<Client> clients = rooms.get(roomId);
        return clients == null ? 0 : clients.size();
    }
}
