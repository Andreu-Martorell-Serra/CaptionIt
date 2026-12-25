package com.captionit.web;

import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.captionit.auth.AuthContext;
import com.captionit.auth.SessionService;
import com.captionit.service.GameService;

@RestController
@RequestMapping(path = "/api", produces = MediaType.APPLICATION_JSON_VALUE)
public class GameController {

    public record AnswerRequest(@NotNull @Size(max = 255) String content) {
    }

    public record VoteRequest(@NotNull @Positive Integer answerId) {
    }

    private final GameService game;
    private final SessionService sessions;

    public GameController(GameService game, SessionService sessions) {
        this.game = game;
        this.sessions = sessions;
    }

    @GetMapping("/health")
    public Map<String, String> health() {
        return Map.of("status", "ok");
    }

    @GetMapping("/state")
    public Map<String, Object> state(HttpServletRequest request) {
        AuthContext auth = sessions.require(request);
        return game.state(auth.roomId(), auth.userId());
    }

    @PostMapping(path = "/game/start")
    public Map<String, Object> start(HttpServletRequest request) {
        return game.startGame(sessions.require(request));
    }

    @PostMapping(path = "/game/answer", consumes = MediaType.APPLICATION_JSON_VALUE)
    public Map<String, Object> answer(@Valid @RequestBody AnswerRequest request, HttpServletRequest httpRequest) {
        return game.submitAnswer(sessions.require(httpRequest), request.content());
    }

    @PostMapping(path = "/game/vote", consumes = MediaType.APPLICATION_JSON_VALUE)
    public Map<String, Object> vote(@Valid @RequestBody VoteRequest request, HttpServletRequest httpRequest) {
        return game.submitVote(sessions.require(httpRequest), request.answerId());
    }
}
