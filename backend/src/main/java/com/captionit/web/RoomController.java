package com.captionit.web;

import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.captionit.auth.AuthContext;
import com.captionit.auth.SessionService;
import com.captionit.service.RoomService;

@RestController
@RequestMapping(path = "/api/rooms", produces = MediaType.APPLICATION_JSON_VALUE)
public class RoomController {

    public record CreateRoomRequest(
            @NotBlank String username,
            @NotNull @Min(1) @Max(20) Integer numRounds,
            @NotNull @Min(2) @Max(12) Integer maxPlayers,
            @NotNull @Min(15) @Max(180) Integer roundTime,
            @NotNull @Min(1) Integer modalityId) {
    }

    public record JoinRoomRequest(
            @NotBlank String code,
            @NotBlank String username) {
    }

    private final RoomService rooms;
    private final SessionService sessions;

    public RoomController(RoomService rooms, SessionService sessions) {
        this.rooms = rooms;
        this.sessions = sessions;
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> create(@Valid @RequestBody CreateRoomRequest request,
            HttpServletRequest httpRequest, HttpServletResponse response) {
        Map<String, Object> state = rooms.createRoom(
                request.username(),
                request.numRounds(),
                request.maxPlayers(),
                request.roundTime(),
                request.modalityId(),
                httpRequest,
                response);
        return ResponseEntity.status(HttpStatus.CREATED).body(state);
    }

    @PostMapping(path = "/join", consumes = MediaType.APPLICATION_JSON_VALUE)
    public Map<String, Object> join(@Valid @RequestBody JoinRoomRequest request, HttpServletRequest httpRequest,
            HttpServletResponse response) {
        return rooms.joinRoom(request.code(), request.username(), httpRequest, response);
    }

    @PostMapping(path = "/leave")
    public ResponseEntity<Void> leave(HttpServletRequest request, HttpServletResponse response) {
        AuthContext auth = sessions.require(request);
        rooms.leaveRoom(auth);
        sessions.clearCookie(response);
        return ResponseEntity.noContent().build();
    }
}
