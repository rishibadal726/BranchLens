package com.branchlens.analysis;

import org.junit.jupiter.api.Test;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;
import java.nio.file.*;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

class StorefrontTest {
    record Routes(Map<String, DependencyGraph.Visit> uses, Map<String, DependencyGraph.Visit> usedBy) {}
    record Example(Map<String,String> files, RepositoryGraph graph, List<List<String>> cycles,
                   Map<String, Routes> routes, Summaries summary) {}

    // Only the bundled, authored demonstration text is included in this offline fixture.
    @Test void browserExamplesMatchAnalysis() throws Exception {
        var mapper = new JsonMapper();
        Map<String, Map<String,String>> changes = mapper.readValue(
                Files.readString(Path.of("fixtures/storefront.json")), new TypeReference<>() {});
        var snapshots = new LinkedHashMap<String,Example>();
        for (var branch : changes.entrySet()) {
            var files = new TreeMap<>(changes.get("main"));
            files.putAll(branch.getValue());
            var graph = new RepositoryAnalyzer().analyze("acme/storefront", files);
            var dependencies = new DependencyGraph(graph);
            var routes = new TreeMap<String,Routes>();
            for (var node : graph.nodes()) {
                if (node.kind() == RepositoryGraph.Kind.MODULE || node.kind() == RepositoryGraph.Kind.SERVICE) {
                    routes.put(node.id(), new Routes(dependencies.traverse(node.id(), DependencyGraph.Direction.USES),
                            dependencies.potentialImpact(node.id())));
                }
            }
            var summary=Summaries.describe(files,graph);
            assertTrue(summary.files().get("compose.yaml").role().contains("web depends on api"));
            assertTrue(summary.items().get("api/").contains("build api"));
            assertTrue(summary.files().get("api/cart.py").role().contains("api/app.py"));
            assertEquals(1, dependencies.cycles().size());
            assertEquals(2, routes.get("module:api/pricing.py").usedBy().get("module:api/app.py").distance());
            assertTrue(graph.issues().stream().allMatch(i -> i.problem()==RepositoryGraph.Problem.UNRESOLVED));
            snapshots.put(branch.getKey(), new Example(files,graph,dependencies.cycles(),routes,Summaries.describe(files,graph)));
        }
        var target = Path.of("../client/src/data/storefront.json");
        String json = mapper.writerWithDefaultPrettyPrinter().writeValueAsString(snapshots) + "\n";
        if (Boolean.getBoolean("refreshExample")) Files.writeString(target, json);
        assertEquals(json, Files.readString(target), "Regenerate with ./mvnw -DrefreshExample=true -Dtest=StorefrontTest test");
    }
}
