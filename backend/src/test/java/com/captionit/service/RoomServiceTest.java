package com.captionit.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;

import com.captionit.web.ApiException;

class RoomServiceTest {

    @Test
    void trimsValidUsername() {
        assertEquals("Andreu", RoomService.validateUsername("  Andreu  "));
    }

    @Test
    void rejectsBlankOrTooLongUsername() {
        assertThrows(ApiException.class, () -> RoomService.validateUsername("   "));
        assertThrows(ApiException.class, () -> RoomService.validateUsername("a".repeat(33)));
    }

    @Test
    void rejectsControlCharactersAndAngleBrackets() {
        assertThrows(ApiException.class, () -> RoomService.validateUsername("bad\u0000name"));
        assertThrows(ApiException.class, () -> RoomService.validateUsername("<script>"));
    }
}
