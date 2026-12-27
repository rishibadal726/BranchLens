package com.branchlens.analysis;

import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static com.branchlens.analysis.DependencyGraph.Direction.*;
import static com.branchlens.analysis.RepositoryGraph.*;

class DependencyGraphTest {
    private DependencyGraph graph(String... links) {
        var builder = new Builder();
        for (String id : List.of("a", "b", "c", "d", "e", "f"))
            builder.node(new Node(id, Kind.MODULE, id, id, 1, ""));
        for (String link : links) builder.link(link.substring(0, 1), link.substring(1), Basis.INFERRED, "import", "src", 1);
        builder.link("f", "a", Basis.STRUCTURAL, "contains", "a", 0);
        return new DependencyGraph(builder.build());
    }

    @Test void distinguishesDirectIndirectAndPotentialImpact() {
        var graph = graph("ab", "bc", "cb");
        assertEquals(Set.of("b"), graph.neighbors("a", USES));
        assertEquals(Set.of("a", "c"), graph.neighbors("b", USED_BY));
        assertEquals(2, graph.traverse("a", USES).get("c").distance());
        var impact = graph.potentialImpact("c");
        assertEquals(Set.of("a", "b"), impact.keySet());
        assertEquals(1, impact.get("b").distance());
        assertEquals(2, impact.get("a").distance());
        assertEquals(List.of("c", "b", "a"), graph.shortestPath("c", "a", USED_BY));
        assertEquals(List.of("a", "b", "c"), graph.shortestPath("a", "c", USES));
        assertEquals(Set.of("b","c"), Set.copyOf(graph.cycles().getFirst()));
    }

    @Test void shortestPathSkipsLongerRouteAndUnreachableNodes() {
        var graph = graph("ab","bc","cd","ae","ed");
        assertEquals(List.of("a","e","d"), graph.shortestPath("a","d",USES));
        assertEquals(List.of(), graph.shortestPath("a","f",USES));
        assertEquals(List.of("a"), graph.shortestPath("a","a",USES));
        assertTrue(graph.cycles().isEmpty());
        assertTrue(graph.traverse("missing",USES).isEmpty());
    }

    @Test void tarjanSeparatesOneWayBridgesAndSelfLoops() {
        var graph = graph("ab","ba","bc","cd","dc","ee");
        assertEquals(4, graph.components().size());
        assertEquals(Set.of(Set.of("a","b"), Set.of("c","d"), Set.of("e")),
                new HashSet<>(graph.cycles().stream().map(Set::copyOf).toList()));
        assertTrue(graph.potentialImpact("e").isEmpty());
    }

    @Test void deepGraphDoesNotRequireRecursiveDfs() {
        var builder = new Builder();
        for (int i = 0; i < 12000; i++) {
            builder.node(new Node("" + i, Kind.CLASS, "C", "", 1, ""));
            builder.link("" + i, "" + ((i+1)%12000), Basis.INFERRED, "field", "C", 1);
        }
        assertEquals(12000, new DependencyGraph(builder.build()).cycles().getFirst().size());
    }
}
