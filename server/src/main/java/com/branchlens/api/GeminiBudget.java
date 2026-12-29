package com.branchlens.api;

import java.time.*;
import java.util.*;
import java.util.function.UnaryOperator;
import static com.branchlens.api.GeminiSummaryProvider.Unavailable;

/** One atomic reservation before transport. Never refund a failure, disconnect or timeout. */
final class GeminiBudget {
    private static final ZoneId PACIFIC = ZoneId.of("America/Los_Angeles");
    // Fixed, ASCII-only prompt and facts, plus framing and output headroom.
    static final int TOKEN_RESERVE = 4096;
    record Limits(int daily, int minute) {
        static Limits verified(int rpd, int rpm, int tpm) {
            if (rpd < 2 || rpm < 1 || tpm < TOKEN_RESERVE) throw new IllegalArgumentException();
            return new Limits(Math.min(50, rpd / 2), Math.min(3, Math.min(rpm, tpm / TOKEN_RESERVE)));
        }
    }

    record Attempt(Instant at, String visitor) {}
    record State(boolean enabled, List<Attempt> attempts, UUID owner, Instant until) {
        State { attempts = List.copyOf(attempts); }
    }

    /** Must serialize writers across deployments and commit before returning.
     * Missing, disabled, stale or unreadable state must fail closed, never reset to zero. */
    interface Ledger {
        void update(UnaryOperator<State> change);
    }

    private final Ledger ledger;
    private final Clock clock;
    private final Limits limits;

    GeminiBudget(Ledger ledger, Clock clock, Limits limits) {
        this.ledger = Objects.requireNonNull(ledger);
        this.clock = clock;
        this.limits = limits;
    }

    UUID reserve(String visitor) {
        if (visitor == null || visitor.isBlank()) throw new Unavailable("disabled");
        UUID id = UUID.randomUUID();
        ledger.update(previous -> {
            if (!previous.enabled()) throw new Unavailable("disabled");
            Instant now = clock.instant();
            var today = now.atZone(PACIFIC).toLocalDate();
            var start = today.atStartOfDay(PACIFIC).toInstant();
            var tomorrow = today.plusDays(1).atStartOfDay(PACIFIC).toInstant();
            // Avoid dispatching an attempt across the provider's reset boundary.
            if (!now.plusSeconds(30).isBefore(tomorrow)) throw new Unavailable("daily");
            if (previous.until().isAfter(now)) throw new Unavailable("busy");
            int day = 0, minute = 0, userDay = 0, userMinute = 0;
            var retained = new ArrayList<Attempt>();
            for (var attempt : previous.attempts()) {
                if (attempt.at().isAfter(now)) throw new Unavailable("unavailable");
                boolean same = attempt.visitor().equals(visitor);
                boolean inDay = !attempt.at().isBefore(start);
                boolean recent = attempt.at().isAfter(now.minusSeconds(60));
                if (inDay || recent) retained.add(attempt);
                if (inDay) { day++; if (same) userDay++; }
                if (recent) { minute++; if (same) userMinute++; }
            }
            if (day >= limits.daily()) throw new Unavailable("daily");
            if (userDay >= 5 || userMinute >= 2) throw new Unavailable("visitor");
            if (minute >= limits.minute()) throw new Unavailable("quota");
            retained.add(new Attempt(now, visitor));
            // A crashed instance cannot hold the slot indefinitely. HTTP deadline is 12s.
            return new State(true, retained, id, now.plusSeconds(30));
        });
        return id;
    }

    void finish(UUID id) {
        ledger.update(s -> id.equals(s.owner()) ? new State(s.enabled(), s.attempts(), null, Instant.EPOCH) : s);
    }
}
