package com.branchlens.analysis;

import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static com.branchlens.analysis.RepositoryGraph.*;

class SystemsAnalyzerTest {
    private final RepositoryAnalyzer engine = new RepositoryAnalyzer();

    @Test void groupedGoImportsAreScopedToTheNearestModule() {
        var graph = engine.analyze("local", Map.of(
            "go.mod", "module outer", "app/go.mod", "module example.org/shop\n\ngo 1.21",
            "app/main.go", "package main\n// import \"example.org/shop/fake\"\nimport (\n p \"example.org/shop/cart\"\n \"fmt\"\n)",
            "app/cart/cart.go", "package cart\nfunc Total() int { return 2 }",
            "app/cart/cart_test.go", "package cart", "app/fake/a.go", "package fake"));
        assertEquals(List.of(new Link("module:app/main.go","module:app/cart/cart.go",
                Basis.INFERRED,"package import","app/main.go",4)), edges(graph));
        assertEquals(Problem.UNRESOLVED,graph.issues().getFirst().problem());
    }

    @Test void multiplePackageFilesAreNotArbitrarilyChosen() {
        var graph = engine.analyze("local",Map.of("go.mod","module x","main.go","package main\nimport \"x/lib\"",
                "lib/one.go","package lib","lib/two.go","package lib"));
        assertTrue(edges(graph).isEmpty());
        assertEquals(Problem.AMBIGUOUS,graph.issues().getFirst().problem());
    }

    @Test void rustModulePathsSupportNestedTraversal() {
        var graph = engine.analyze("local",Map.of("Cargo.toml","[package]\nname = \"app\"",
                "src/lib.rs","// mod missing;\npub mod cart;", "src/cart.rs","mod tax;",
                "src/cart/tax/mod.rs","pub fn rate() {}"));
        assertEquals(2,edges(graph).size());
        assertEquals(2,edges(graph).stream().filter(l -> l.path().equals("src/lib.rs")).findFirst().orElseThrow().line());
        assertEquals(2,new DependencyGraph(graph).potentialImpact("module:src/cart/tax/mod.rs")
                .get("module:src/lib.rs").distance());
        assertTrue(graph.issues().isEmpty());
    }

    @Test void overridesAndAmbiguityDoNotBecomeEdges() {
        var graph = engine.analyze("local", Map.of("Cargo.toml","[package]",
                "src/main.rs","#[path=\"custom.rs\"]\nmod a;\nmod b;\nmod c { }",
                "src/a.rs","","src/b.rs","","src/b/mod.rs",""));
        assertTrue(edges(graph).isEmpty());
        assertEquals(List.of(Problem.UNSUPPORTED,Problem.UNSUPPORTED,Problem.AMBIGUOUS),
                graph.issues().stream().map(Issue::problem).toList());
    }

    @Test void missingManifestAndBrokenSourcesHaveExplicitCoverage() {
        var graph = engine.analyze("local", Map.of("main.go","package main", "Cargo.toml","[package]",
                "src/lib.rs","mod broken;", "src/broken.rs","fn ("));
        assertEquals(Coverage.STRUCTURE_ONLY,graph.coverage().get("main.go"));
        assertEquals(Coverage.SKIPPED,graph.coverage().get("src/broken.rs"));
        assertTrue(edges(graph).isEmpty());
    }

    @Test void importsCannotCrossNestedGoModuleBoundaries() {
        var files = Map.of("go.mod","module x", "main.go","package main\nimport \"x/payment\"",
                "payment/go.mod","module y", "payment/pay.go","package pay");
        var graph = engine.analyze("local", files);
        assertTrue(edges(graph).isEmpty());
        assertEquals(Problem.UNRESOLVED,graph.issues().getFirst().problem());
    }

    private static List<Link> edges(RepositoryGraph graph) {
        return graph.links().stream().filter(l -> l.basis()!=Basis.STRUCTURAL).toList();
    }
}
