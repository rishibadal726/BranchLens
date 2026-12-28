package com.branchlens.api;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

class HostingTest {
    private static final String HOST = "branchlens-test.onrender.com";

    @Test void requiresExactHttpsAuthorityAndOriginForUploads() {
        assertTrue(Hosting.permitted(HOST, HOST, "https", null, true));
        assertTrue(Hosting.permitted(HOST, HOST, "https", "https://" + HOST, false));
        for (String bad : new String[]{null, "", "http://" + HOST, "null", "https://" + HOST + ".invalid"})
            assertFalse(Hosting.permitted(HOST, HOST, "https", bad, false));
        assertFalse(Hosting.permitted(HOST, HOST, "https,http", "https://" + HOST, false));
        assertFalse(Hosting.permitted(HOST, "other.onrender.com", "https", null, true));
        assertFalse(Hosting.permitted(null, null, "https", null, true));
        assertFalse(Hosting.permitted("localhost", "localhost", "https", null, true));
    }

    @Test void launchFixturesUseNormalValidationAndLimits() {
        var mapper = new JsonMapper();
        for (var input : java.util.List.of(Hosting.sample(), Hosting.ring()))
            assertEquals(input, SnapshotValidator.parse(mapper.writeValueAsBytes(input)));
        var ring = Hosting.ring();
        assertEquals(SnapshotValidator.MAX_FILES,ring.files().size());
        assertEquals(SnapshotValidator.MAX_SOURCE,ring.files().stream().mapToInt(f -> f.text().length()).sum());
    }
}
