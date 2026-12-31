package com.branchlens.analysis;

import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class SummariesTest {
    @Test void describesOnlySupportedObservations() {
        var files=Map.of("README.md","# Tool\nA tool for organizing invoices.",
                "src/index.js","import './math.js'\nexport function display() {}",
                "src/math.js","export function roundPrice(price) { return Math.round(price) }",
                "db/init.sql","CREATE TABLE invoices (id integer);","misc/other.xyz","?",
                "config.yml","name: unknown");
        var graph=new RepositoryAnalyzer().analyze("sample/invoices",files);
        var summary=Summaries.describe(files,graph);
        assertEquals(2,summary.documentation().line());
        assertTrue(summary.files().get("src/math.js").role().contains("round numeric"));
        assertTrue(summary.files().get("src/math.js").role().contains("src/index.js"));
        assertTrue(summary.files().get("db/init.sql").role().contains("invoices table"));
        assertTrue(summary.files().get("misc/other.xyz").role().contains("does not establish"));
        assertFalse(summary.architecture().contains("database"));
        assertTrue(summary.items().get("src/").contains("2 selected files"));
        var fallback=Summaries.describe(files,graph,evidence->{
            assertFalse(evidence.observations().toString().contains("A tool for organizing invoices."));
            throw new IllegalStateException("unavailable");
        });
        assertEquals(summary,fallback);
    }

    @Test void leadsWithObservedBehaviorAndSeparatesCoverageFromImpact() {
        var files=Map.of("app.py","routes = {'cart': checkout}", "manual.unknown", "notes");
        var summary=Summaries.describe(files,new RepositoryAnalyzer().analyze("sample/routes",files));
        var role=summary.files().get("app.py").role();
        assertTrue(role.startsWith("This file appears to map route names"));
        assertFalse(role.contains("affect"));
        assertFalse(role.contains("entry point"));
        assertFalse(role.contains("does not establish"));
        assertTrue(summary.files().get("manual.unknown").role().contains("Structure mapped"));
    }

    @Test void providerFallsBackToLocalObservations() {
        var evidence=new SummaryProvider.Evidence("file",List.of("A uses B.","A uses B.",""));
        assertEquals("A uses B.",SummaryProvider.withFallback(e->{throw new IllegalStateException();}).explain(evidence));
        assertEquals("A uses B.",SummaryProvider.withFallback(e->" ").explain(evidence));
    }
}
