package com.branchlens.analysis;

import java.util.List;
import java.util.Objects;

/** A provider receives only short, item-specific observations. No snapshot or file bodies. */
@FunctionalInterface
public interface SummaryProvider {
    record Evidence(String kind, List<String> observations) {
        public Evidence {
            observations = observations.stream().filter(Objects::nonNull).filter(s -> !s.isBlank())
                    .distinct().limit(5).toList();
        }
    }

    String explain(Evidence evidence);

    SummaryProvider LOCAL = evidence -> String.join(" ", evidence.observations());

    static SummaryProvider withFallback(SummaryProvider preferred) {
        return evidence -> {
            try {
                String result = preferred.explain(evidence);
                if (result != null && !result.isBlank()) return result;
            } catch (RuntimeException ignored) {
                // Do not include provider diagnostics or submitted content in logs.
            }
            return LOCAL.explain(evidence);
        };
    }
}
