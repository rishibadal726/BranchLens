package com.branchlens.api;

import com.branchlens.analysis.SummaryProvider;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.core.StreamReadFeature;

import java.io.IOException;
import java.util.*;
import static com.branchlens.api.GeminiSummaryProvider.*;

@RestController
final class ExplanationController {
    private static final JsonMapper JSON = JsonMapper.builder(tools.jackson.core.json.JsonFactory.builder()
            .streamReadConstraints(tools.jackson.core.StreamReadConstraints.builder()
                    .maxTokenCount(36).maxNestingDepth(2).maxNameLength(16).maxStringLength(32).build()).build())
            .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS).build();
    private final GeminiSummaryProvider provider;

    ExplanationController(GeminiSummaryProvider provider) { this.provider = provider; }

    record Answer(String status, String text) {}

    @PostMapping(value="/api/explain", consumes="application/json", produces="application/json")
    ResponseEntity<Answer> explain(HttpServletRequest request) {
        try {
            if (request.getContentLengthLong() > 2048) return reply(413,"invalid","");
            byte[] body = request.getInputStream().readNBytes(2049);
            if (body.length > 2048) return reply(413,"invalid","");
            var input = JSON.readTree(java.nio.charset.StandardCharsets.UTF_8.newDecoder()
                    .decode(java.nio.ByteBuffer.wrap(body)).toString());
            var facts = input.path("facts");
            if (!input.isObject() || !input.propertyNames().equals(Set.of("consent","kind","facts"))
                    || !input.path("consent").isBoolean() || !input.get("consent").booleanValue()
                    || !facts.isArray() || facts.isEmpty() || facts.size()>16)
                return reply(400,"invalid","");
            if (!input.path("kind").isString()) return reply(400,"invalid","");
            var kind = Kind.valueOf(input.get("kind").stringValue());
            var allowed = EnumSet.noneOf(Fact.class);
            for (var fact : facts) {
                if (!fact.isString() || !allowed.add(Fact.valueOf(fact.stringValue())))
                    return reply(400,"invalid","");
            }
            if ((kind == Kind.BRANCH) != allowed.contains(Fact.CHANGES)
                    || (allowed.contains(Fact.NEXT_SERVICE) && !allowed.contains(Fact.SERVICE_EDGE)
                        && !allowed.contains(Fact.EDGE)))
                return reply(400,"invalid","");
            var codes = allowed.stream().map(Enum::name).toList();
            var evidence = new SummaryProvider.Evidence(kind.name(), List.of(String.join(",",codes)));
            String visitor = (String) request.getAttribute(LocalRequestFilter.VISITOR);
            return reply(200,"gemini",provider.explain(evidence, visitor));
        } catch (Unavailable e) {
            // The browser already has the deterministic explanation for this item.
            return reply(200,e.getMessage(),"");
        } catch (RuntimeException | IOException e) {
            return reply(400,"invalid","");
        }
    }

    private ResponseEntity<Answer> reply(int status,String reason,String text) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).body(new Answer(reason,text));
    }
}
