package com.branchlens.api;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.stereotype.Component;
import java.time.Clock;
import java.util.Map;
import java.util.Optional;

/** A hosted key alone must never make the model reachable. */
@Component
final class GeminiAccess {
    /** A trusted policy must establish eligibility before returning an opaque visitor ID.
     * No default implementation. Render's forwarded addresses are not proof of eligibility. */
    interface Audience { Optional<String> eligibleVisitor(HttpServletRequest request); }

    private final Audience audience;
    private final String key;
    final GeminiBudget budget;

    @org.springframework.beans.factory.annotation.Autowired
    GeminiAccess(Optional<GeminiBudget.Ledger> durable, Optional<Audience> audience) {
        this(System.getenv(), Hosting.ENABLED, durable.orElse(null), audience.orElse(null));
    }

    GeminiAccess(Map<String,String> env, boolean hosted, GeminiBudget.Ledger durable, Audience audience) {
        this.audience = audience;
        String candidate = env.get("GEMINI_API_KEY");
        boolean enabled = candidate != null && !candidate.isBlank()
                && "true".equalsIgnoreCase(env.get("BRANCHLENS_GEMINI_FREE_TIER"));
        GeminiBudget configured = null;
        if (hosted && enabled && durable != null && audience != null
                && "true".equals(env.get("BRANCHLENS_PUBLIC_GEMINI"))
                && "true".equals(env.get("BRANCHLENS_GEMINI_RESTRICTED"))) {
            try {
                var limits = GeminiBudget.Limits.verified(
                        Integer.parseInt(env.get("BRANCHLENS_GEMINI_RPD")),
                        Integer.parseInt(env.get("BRANCHLENS_GEMINI_RPM")),
                        Integer.parseInt(env.get("BRANCHLENS_GEMINI_TPM")));
                configured = new GeminiBudget(durable, Clock.systemUTC(), limits);
            } catch (IllegalArgumentException invalid) {
                // Keep repository analysis available without disclosing configuration.
            }
        }
        budget = configured;
        key = enabled && (!hosted || configured != null) ? candidate : null;
    }

    Optional<String> visitor(HttpServletRequest request) {
        if (key == null) return Optional.empty();
        if (budget == null) return Optional.of("local");
        try {
            return audience.eligibleVisitor(request).filter(id -> id.matches("[a-f0-9]{64}"));
        } catch (RuntimeException unavailable) {
            return Optional.empty();
        }
    }
    String key() { return key; }
}
