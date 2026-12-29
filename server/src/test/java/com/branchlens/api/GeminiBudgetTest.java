package com.branchlens.api;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;
import java.io.IOException;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.UnaryOperator;
import static com.branchlens.api.GeminiBudget.*;
import static com.branchlens.api.GeminiSummaryProvider.Unavailable;
import static org.junit.jupiter.api.Assertions.*;

class GeminiBudgetTest {
    static class Time extends Clock {
        Instant now = Instant.parse("2026-03-08T07:55:00Z");
        public Instant instant() { return now; }
        public ZoneId getZone() { return ZoneOffset.UTC; }
        public Clock withZone(ZoneId zone) { return Clock.fixed(now, zone); }
        void advance(int seconds) { now = now.plusSeconds(seconds); }
    }

    static class Store implements Ledger {
        State state = new State(true, List.of(), null, Instant.EPOCH);
        public synchronized void update(UnaryOperator<State> change) { state = change.apply(state); }
    }

    final Time clock = new Time();
    final Store storage = new Store();
    final Limits limits = Limits.verified(1000, 10, 50000);
    final GeminiBudget budget = new GeminiBudget(storage, clock, limits);

    static void consume(GeminiBudget b, String visitor) { b.finish(b.reserve(visitor)); }
    static void blocked(GeminiBudget b, String visitor, String reason) {
        assertEquals(reason, assertThrows(Unavailable.class, () -> b.reserve(visitor)).getMessage());
    }

    @Test void publicConfigurationRequiresEveryGate() {
        Map<String,String> settings = Map.of(
                "GEMINI_API_KEY","test-only", "BRANCHLENS_GEMINI_FREE_TIER","true",
                "BRANCHLENS_PUBLIC_GEMINI","true", "BRANCHLENS_GEMINI_RESTRICTED","true",
                "BRANCHLENS_GEMINI_RPD","101","BRANCHLENS_GEMINI_RPM","10","BRANCHLENS_GEMINI_TPM","20000");
        GeminiAccess.Audience eligible = request -> Optional.of("a".repeat(64));
        assertTrue(new GeminiAccess(settings,true,storage,eligible).visitor(null).isPresent());
        assertTrue(new GeminiAccess(settings,true,storage,null).visitor(null).isEmpty());
        assertTrue(new GeminiAccess(settings,true,storage,req -> Optional.of("127.0.0.1")).visitor(null).isEmpty());
        assertFalse(new GeminiAccess(settings,true,null,eligible).visitor(null).isPresent());
        for (var key : settings.keySet()) {
            var missing = new HashMap<>(settings);
            missing.remove(key);
            assertFalse(new GeminiAccess(missing,true,storage,eligible).visitor(null).isPresent(), key);
        }
        assertFalse(new GeminiAccess(Map.of("GEMINI_API_KEY","test"),false,null,null).visitor(null).isPresent());
        assertEquals(new Limits(50,3),limits);
        assertEquals(new Limits(4,1),Limits.verified(9,3,5000));
        assertEquals(new Limits(5,2),Limits.verified(10,2,20000));
        assertThrows(IllegalArgumentException.class,()->Limits.verified(1,1,4096));
        assertThrows(IllegalArgumentException.class,()->Limits.verified(100,3,4095));
    }

    @Test void rollingAndDailyVisitorAndGlobalLimits() {
        consume(budget,"a"); consume(budget,"a");
        blocked(budget,"a","visitor");
        consume(budget,"b");
        clock.advance(59);
        blocked(budget,"c","quota");
        clock.advance(1);
        consume(budget,"a"); consume(budget,"a");
        clock.advance(60);
        consume(budget,"a"); blocked(budget,"a","visitor");
        assertEquals(6,storage.state.attempts().size());
        clock.advance(180);
        consume(budget,"a");
        assertEquals(1,storage.state.attempts().size());
    }

    @Test void exactFiftyAcrossInstancesAndImmediateStop() {
        clock.advance(3600);
        for (int i=0;i<50;i++) {
            consume(new GeminiBudget(storage,clock,limits),"visitor"+i);
            clock.advance(25);
        }
        blocked(budget,"another","daily");
        storage.update(s -> new State(false, s.attempts(), s.owner(), s.until()));
        blocked(budget,"another","disabled");
    }

    @Test void resetIsPacificEvenOnShortDayAndMinuteCrossesMidnight() {
        clock.now = Instant.parse("2026-03-09T06:59:21Z");
        var limited = new GeminiBudget(storage, clock, Limits.verified(2,1,4096));
        consume(limited,"a");
        clock.advance(20);
        blocked(limited,"a","daily");
        clock.advance(19);
        blocked(limited,"a","quota");
        clock.advance(21);
        consume(limited,"a");
    }

    @Test void competingDeploymentsCannotClaimSameSlot() throws Exception {
        try (var threads = Executors.newFixedThreadPool(8)) {
            var tasks = new ArrayList<Future<UUID>>();
            for (int i=0;i<24;i++) tasks.add(threads.submit(() -> {
                try { return new GeminiBudget(storage,clock,limits).reserve("a"); }
                catch (Unavailable busy) { assertEquals("busy",busy.getMessage()); return null; }
            }));
            var winners = new ArrayList<UUID>();
            for (var task:tasks) if (task.get()!=null) winners.add(task.get());
            assertEquals(1,winners.size());
            clock.advance(31);
            UUID next = budget.reserve("b");
            budget.finish(winners.getFirst());
            blocked(budget,"c","busy");
            budget.finish(next);
            assertEquals(2,storage.state.attempts().size());
        }
    }

    // This test file simulates storage surviving replacement instances. Never use
    // the ephemeral Render filesystem as a production ledger.
    @Test void restartDoesNotRestoreBudgetAndMissingStorageFailsClosed(@TempDir Path dir) throws Exception {
        var mapper = new JsonMapper();
        var path = dir.resolve("counts.json");
        Files.write(path,mapper.writeValueAsBytes(storage.state));
        class Disk implements Ledger {
            public void update(UnaryOperator<State> change) {
                synchronized (dir) {
                    try {
                        State old = mapper.readValue(Files.readAllBytes(path),State.class);
                        var next = dir.resolve("pending");
                        Files.write(next,mapper.writeValueAsBytes(change.apply(old)));
                        Files.move(next,path,StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
                    } catch (IOException error) { throw new Unavailable("unavailable"); }
                }
            }
        }
        var one = Limits.verified(2,1,4096);
        new GeminiBudget(new Disk(),clock,one).reserve("a"); // no finish, simulated crash
        clock.advance(120);
        blocked(new GeminiBudget(new Disk(),clock,one),"b","daily");
        Files.delete(path);
        blocked(new GeminiBudget(new Disk(),clock,one),"a","unavailable");
    }
}
