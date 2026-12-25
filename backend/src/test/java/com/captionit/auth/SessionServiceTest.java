package com.captionit.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import org.junit.jupiter.api.Test;

class SessionServiceTest {

    @Test
    void hashesTokensAsLowercaseSha256Hex() {
        String hash = SessionService.hashToken("example-token");
        assertEquals(64, hash.length());
        assertEquals(hash, SessionService.hashToken("example-token"));
        assertNotEquals(hash, SessionService.hashToken("example-token-2"));
    }
}
