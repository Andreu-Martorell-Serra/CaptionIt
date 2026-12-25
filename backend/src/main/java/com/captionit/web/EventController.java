package com.captionit.web;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import com.captionit.auth.AuthContext;
import com.captionit.auth.SessionService;
import com.captionit.sse.SseHub;

@RestController
@RequestMapping(path = "/api")
public class EventController {

    private final SessionService sessions;
    private final SseHub hub;

    public EventController(SessionService sessions, SseHub hub) {
        this.sessions = sessions;
        this.hub = hub;
    }

    @GetMapping(path = "/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter events(HttpServletRequest request) {
        AuthContext auth = sessions.require(request);
        return hub.subscribe(auth);
    }
}
