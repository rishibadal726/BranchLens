package com.branchlens.analysis;

import com.github.javaparser.JavaParser;
import com.github.javaparser.ParserConfiguration;
import com.github.javaparser.ast.CompilationUnit;
import com.github.javaparser.ast.Node;
import com.github.javaparser.ast.body.*;
import com.github.javaparser.ast.expr.ObjectCreationExpr;
import com.github.javaparser.ast.nodeTypes.NodeWithImplements;
import com.github.javaparser.ast.nodeTypes.NodeWithTypeParameters;
import com.github.javaparser.ast.type.ClassOrInterfaceType;
import com.github.javaparser.ast.type.Type;

import java.util.*;

public class JavaAnalyzer implements LanguageAnalyzer {
    private static final int MAX_EVIDENCE_PER_EDGE = 5;

    public record TypeInfo(String id, String path, int line) {}
    public record Evidence(String kind, String path, int line) {}
    public record Edge(String from, String to, List<Evidence> evidence) {}
    public record Result(List<TypeInfo> nodes, List<Edge> edges, List<String> warnings) {}

    private record Declaration(TypeInfo info, CompilationUnit file, TypeDeclaration<?> syntax) {}

    // Paths are labels only. JavaParser receives source text, never a build command.
    public Result analyze(Map<String, String> sources) {
        return analyze(sources, new RepositoryGraph.Builder());
    }

    @Override
    public boolean supports(String language) { return language.equals("Java"); }

    @Override
    public void contribute(Map<String, String> sources, RepositoryGraph.Builder graph) {
        var result = analyze(sources, graph);
        for (var type : result.nodes()) {
            graph.node(new RepositoryGraph.Node("class:" + type.id(), RepositoryGraph.Kind.CLASS,
                    type.id(), type.path(), type.line(), "Java"));
            graph.link("file:" + type.path(), "class:" + type.id(), RepositoryGraph.Basis.STRUCTURAL,
                    "defines", type.path(), type.line());
        }
        for (var edge : result.edges()) {
            for (var proof : edge.evidence()) {
                graph.link("class:" + edge.from(), "class:" + edge.to(), RepositoryGraph.Basis.INFERRED,
                        proof.kind(), proof.path(), proof.line());
            }
        }
    }

    private Result analyze(Map<String, String> sources, RepositoryGraph.Builder graph) {
        var parser = new JavaParser(new ParserConfiguration()
                .setLanguageLevel(ParserConfiguration.LanguageLevel.JAVA_21));
        var index = new LinkedHashMap<String, Declaration>();
        var duplicates = new HashSet<String>();
        var warnings = new ArrayList<String>();

        // Pass 1: collect all names before looking for references between files.
        for (var source : new TreeMap<>(sources).entrySet()) {
            String path = source.getKey();
            var parsed = parser.parse(source.getValue());
            if (!parsed.isSuccessful()) {
                graph.issue(RepositoryGraph.Problem.SKIPPED, path, 0, "Invalid Java syntax");
                warnings.add("Could not parse " + path);
                continue;
            }
            var file = parsed.getResult().orElseThrow();
            for (var type : file.getTypes()) {
                if (type.isAnnotationDeclaration()) continue;
                String id = packagePrefix(file) + type.getNameAsString();
                var info = new TypeInfo(id, path, type.getName().getBegin().orElseThrow().line);
                if (index.putIfAbsent(id, new Declaration(info, file, type)) != null) {
                    graph.issue(RepositoryGraph.Problem.AMBIGUOUS, path, info.line(),
                            "Duplicate " + id + " also in " + index.get(id).info().path());
                    duplicates.add(id);
                    warnings.add("Duplicate type " + id + " in " + path);
                }
            }
        }
        duplicates.forEach(index::remove);

        // Pass 2: group repeated references into one arrow per pair of types.
        var edges = new ArrayList<Edge>();
        for (var source : index.values()) {
            var links = new LinkedHashMap<String, Set<Evidence>>();
            var nestedNames = new HashSet<String>();
            for (var member : source.syntax().getMembers()) {
                if (member instanceof TypeDeclaration<?> nested) nestedNames.add(nested.getNameAsString());
            }
            var references = source.syntax().findAll(ClassOrInterfaceType.class);
            // JavaParser visits parameters before return types. Show evidence in file order.
            references.sort(Comparator.comparing(ref -> ref.getBegin().orElseThrow()));
            for (var ref : references) {
                String kind = referenceKind(ref, source.syntax());
                if (kind == null) continue;
                boolean shadowed = ref.getScope().isEmpty() && nestedNames.contains(ref.getNameAsString());
                String target = shadowed ? null : resolve(ref, source.file());
                if (target == null || duplicates.contains(target) || !index.containsKey(target)) {
                    var problem = target == null || duplicates.contains(target)
                            ? RepositoryGraph.Problem.AMBIGUOUS : RepositoryGraph.Problem.UNRESOLVED;
                    graph.issue(problem, source.info().path(), ref.getBegin().orElseThrow().line, ref.getNameWithScope());
                    continue;
                }
                if (source.info().id().equals(target)) continue;

                var evidence = links.computeIfAbsent(target, key -> new LinkedHashSet<>());
                if (evidence.size() < MAX_EVIDENCE_PER_EDGE) {
                    evidence.add(new Evidence(kind, source.info().path(), ref.getBegin().orElseThrow().line));
                }
            }
            links.forEach((to, evidence) ->
                    edges.add(new Edge(source.info().id(), to, List.copyOf(evidence))));
        }
        var nodes = index.values().stream().map(Declaration::info).toList();
        return new Result(nodes, List.copyOf(edges), List.copyOf(warnings));
    }

    private static String packagePrefix(CompilationUnit file) {
        return file.getPackageDeclaration().map(p -> p.getNameAsString() + ".").orElse("");
    }

    private static String resolve(ClassOrInterfaceType ref, CompilationUnit file) {
        if (ref.getScope().isPresent()) return ref.getNameWithScope();
        String name = ref.getNameAsString();
        var imports = file.getImports().stream()
                .filter(i -> !i.isAsterisk() && !i.isStatic())
                .filter(i -> i.getName().getIdentifier().equals(name))
                .map(i -> i.getNameAsString()).distinct().toList();
        return switch (imports.size()) {
            case 0 -> packagePrefix(file) + name;
            case 1 -> imports.getFirst();
            default -> null; // Conflicting imports. Do not guess.
        };
    }

    private static String referenceKind(ClassOrInterfaceType ref, TypeDeclaration<?> owner) {
        Node parent = ref.getParentNode().orElseThrow();
        // In "shop.PriceRules", only the complete name is a reference.
        if (parent instanceof ClassOrInterfaceType outer && outer.getScope().orElse(null) == ref) {
            return null;
        }
        if (!belongsToOwner(ref, owner)) return null;

        // For arrays and generic arguments, look at the enclosing type's use.
        Node type = ref;
        while (type.getParentNode().orElseThrow() instanceof Type enclosing) type = enclosing;
        Node use = type.getParentNode().orElseThrow();
        if (use instanceof VariableDeclarator v && v.getParentNode().orElseThrow() instanceof FieldDeclaration) {
            return "field";
        }
        if (use instanceof Parameter) return "parameter";
        if (use instanceof MethodDeclaration method && method.getType() == type) return "return";
        if (use instanceof ObjectCreationExpr creation && creation.getType() == type) return "new";
        if (use instanceof ClassOrInterfaceDeclaration c && c.getExtendedTypes().contains(type)) {
            return "extends";
        }
        if (use instanceof NodeWithImplements<?> c && c.getImplementedTypes().contains(type)) {
            return "implements";
        }
        return null;
    }

    // Skip nested classes and names like T in Box<T> that hide a real class named T.
    private static boolean belongsToOwner(ClassOrInterfaceType ref, TypeDeclaration<?> owner) {
        Node node = ref;
        while (node != owner) {
            node = node.getParentNode().orElseThrow();
            if (node instanceof TypeDeclaration<?> && node != owner) return false;
            if (node instanceof BodyDeclaration<?> && node.getParentNode().orElse(null) instanceof ObjectCreationExpr) {
                return false;
            }
            if (ref.getScope().isEmpty() && node instanceof NodeWithTypeParameters<?> generic) {
                for (var parameter : generic.getTypeParameters()) {
                    if (parameter.getNameAsString().equals(ref.getNameAsString())) return false;
                }
            }
        }
        return true;
    }
}
