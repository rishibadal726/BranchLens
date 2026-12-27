package com.branchlens.analysis;

import org.junit.jupiter.api.Test;
import java.util.*;
import static com.branchlens.analysis.RepositoryGraph.*;
import static org.junit.jupiter.api.Assertions.*;

class RepositoryAnalyzerTest {
    @Test void preservesUtf8OffsetsAfterEmojiAndNonAsciiText() {
        var result = analyzer.analyze("unicode", Map.of("a.js","// café 🍀\nimport './b.js'", "b.js",""));
        assertEquals(List.of(new Link("module:a.js","module:b.js",Basis.INFERRED,"import","a.js",2)), dependencies(result));
    }

    @Test void computedImportsAreReportedWithoutExecutingAnything() {
        var result = analyzer.analyze("computed", Map.of("a.ts","import(someFunction());", "someFunction.ts",""));
        assertTrue(dependencies(result).isEmpty());
        assertEquals(Problem.UNSUPPORTED, result.issues().getFirst().problem());
    }

    @Test void conflictsAndNestedTypesMustNotLinkToAnotherFile() {
        var result = analyzer.analyze("java", Map.of(
                "A.java","class A { class B {} B member; }",
                "B.java","class B {}",
                "C.java","import x.B; import y.B; class C { B other; }"));
        assertTrue(dependencies(result).isEmpty());
        assertEquals(2,result.issues().stream().filter(i->i.problem()==Problem.AMBIGUOUS).count());
    }

    private final RepositoryAnalyzer analyzer = new RepositoryAnalyzer();

    @Test void emptySnapshotHasOnlyItsRepository() {
        var graph = analyzer.analyze("empty", Map.of());
        assertEquals(1,graph.nodes().size());
        assertTrue(graph.links().isEmpty());
        assertTrue(graph.coverage().isEmpty());
    }

    @Test void buildContextIsStructuralAndIndependentOfFileOrder() {
        var snapshot = new LinkedHashMap<String,String>();
        snapshot.put("compose.yaml","services:\n  ui:\n    build: ./web\n");
        snapshot.put("web/main.ts","export const version = 1");
        var result = analyzer.analyze("project",snapshot);
        assertEquals(result,analyzer.analyze("project",snapshot.reversed()));
        assertTrue(result.links().contains(new Link("service:compose.yaml#ui","web/",
                Basis.STRUCTURAL,"build context","compose.yaml",3)));
        assertTrue(new DependencyGraph(result).potentialImpact("web/").isEmpty());
    }

    private List<Link> dependencies(RepositoryGraph result) {
        return result.links().stream().filter(e -> e.basis() != Basis.STRUCTURAL).toList();
    }

    @Test void retainsJavaEvidenceAndReportsInvalidAndAmbiguousSources() {
        var graph = analyzer.analyze("java", Map.of("A.java","class A { B b; X x; Missing m; }",
                "B.java","record B() {}", "X.java","class X {}", "Other.java","class X {}", "Bad.java","class {"));
        assertEquals(List.of(new Link("class:A","class:B",Basis.INFERRED,"field","A.java",1)),dependencies(graph));
        assertEquals(Coverage.SKIPPED,graph.coverage().get("Bad.java"));
        assertTrue(graph.issues().stream().anyMatch(issue -> issue.problem()==Problem.AMBIGUOUS && issue.path().equals("A.java")));
        assertTrue(graph.issues().stream().anyMatch(issue -> issue.problem()==Problem.UNRESOLVED && issue.detail().equals("Missing")));
    }

    @Test void scriptImportsHaveExactEvidenceAndIgnoreStringsAndComments() {
        var result = analyzer.analyze("web", Map.of(
                "app.tsx", """
                        // import './absent'
                        const s = "require('./made-up')"
                        import type {
                          Item
                        } from './models'
                        export { x } from './x.js'
                        const ui = <span />
                        """,
                "models/index.ts","export type Item = string",
                "x.js","const y = require('./y');",
                "y.jsx","import('./app');"));
        var edges = dependencies(result);
        assertEquals(4, edges.size());
        assertEquals(new Link("module:app.tsx","module:models/index.ts",Basis.INFERRED,"import","app.tsx",3),edges.getFirst());
        assertEquals(3,new DependencyGraph(result).cycles().getFirst().size());
        assertTrue(result.issues().isEmpty(),result.issues().toString());
    }

    @Test void skipsAmbiguityExternalAndOutsideRoot() {
        var result = analyzer.analyze("mixed", Map.of("a.ts","import './b'; import '../b.js'; import 'react';",
                "b.ts","", "b.js","", "invalid.js","const = ;"));
        assertEquals(0,dependencies(result).size());
        assertEquals(1,result.issues().stream().filter(i -> i.problem()==Problem.AMBIGUOUS).count());
        assertEquals(2,result.issues().stream().filter(i -> i.problem()==Problem.UNRESOLVED).count());
        assertEquals(Coverage.SKIPPED,result.coverage().get("invalid.js"));
    }

    @Test void pythonPackagesAndAliases() {
        var result = analyzer.analyze("python", Map.of("pkg/app.py", """
                # import bogus
                s = 'import imaginary'
                import util as u, things
                from . import rules
                from .rules import check
                from pkg.child.model import Item
                """, "util.py","", "things/__init__.py","", "pkg/rules.py","", "pkg/child/model.py",""));
        assertEquals(5,dependencies(result).size(),result.toString());
        assertTrue(result.issues().isEmpty());
        assertEquals(Set.of("module:util.py","module:things/__init__.py","module:pkg/rules.py","module:pkg/child/model.py"),
                new DependencyGraph(result).neighbors("module:pkg/app.py",DependencyGraph.Direction.USES));
    }

    @Test void manifestStatementsAreDeclaredAndIsolatedAcrossLanguages() {
        var result = analyzer.analyze("acme", Map.of(
                "compose.yaml","""
                        services:
                          web:
                            depends_on: [api]
                          api:
                            depends_on:
                              db: {condition: service_started}
                              absent: {}
                          db:
                            image: postgres:17
                        """,
                "web/package.json","{\"dependencies\":{\"react\":\"19\"}}", "web/index.ts","",
                "api/app.py","", "api/Cart.java","class Cart {}", "db/init.sql",""));
        assertEquals(2,dependencies(result).size());
        assertTrue(dependencies(result).stream().allMatch(edge -> edge.basis()==Basis.DECLARED));
        assertEquals(List.of(3,6),dependencies(result).stream().map(Link::line).toList());
        assertEquals("absent",result.issues().getFirst().detail());
        assertEquals(Set.of("Docker Compose","PostgreSQL","React","npm"),
                new HashSet<>(result.technologies().stream().map(Technology::name).toList()));
        assertEquals(3,Collections.frequency(result.coverage().values(),Coverage.ANALYZED));
    }

    @Test void unsupportedLanguagesRetainStructureWithoutInventedEdges() {
        var result = analyzer.analyze("fallback",Map.of("src/lib.rs","use util;", "src/util.rs","", "other.xyz",""));
        assertEquals(5,result.nodes().size());
        assertTrue(result.coverage().values().stream().allMatch(c -> c==Coverage.STRUCTURE_ONLY));
        assertEquals("Rust",RepositoryAnalyzer.language("lib.rs"));
        assertEquals("Unknown",RepositoryAnalyzer.language("other.xyz"));
        assertTrue(dependencies(result).isEmpty());
    }

    @Test void handlesUnsafePathsBinaryAndInvalidManifestWithoutReadingDisk() {
        var result = analyzer.analyze("skip",Map.of("a/.env","x", "out.bin","\0", "node_modules/a.js","", "../secret.py","",
                "compose.yaml","services: [", "package.json","not json"));
        assertEquals(1,result.nodes().stream().filter(n -> n.kind()==Kind.REPOSITORY).count());
        assertEquals(6,result.issues().size());
        assertTrue(result.coverage().values().stream().allMatch(c -> c==Coverage.SKIPPED));
        assertTrue(dependencies(result).isEmpty());
    }
}
