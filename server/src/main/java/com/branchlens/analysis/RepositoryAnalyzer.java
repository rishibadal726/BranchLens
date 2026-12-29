package com.branchlens.analysis;

import java.util.*;
import static com.branchlens.analysis.RepositoryGraph.*;

public final class RepositoryAnalyzer {
    private static final Set<String> EXCLUDED = Set.of(".git", "node_modules", "target", "dist",
            "build", ".venv", "vendor", "__pycache__", ".next", "generated");
    private final List<LanguageAnalyzer> analyzers;

    public RepositoryAnalyzer() { this(List.of(new JavaAnalyzer(), new ImportAnalyzer(), new SystemsAnalyzer())); }
    public RepositoryAnalyzer(List<LanguageAnalyzer> analyzers) { this.analyzers = List.copyOf(analyzers); }

    public RepositoryGraph analyze(String name, Map<String, String> snapshot) {
        var graph = new Builder();
        graph.node(new Node("root", Kind.REPOSITORY, name, "", 0, ""));
        var folders = new HashSet<String>();
        var groups = new LinkedHashMap<LanguageAnalyzer, Map<String, String>>();
        var manifests = new TreeMap<String, String>();
        for (var entry : new TreeMap<>(snapshot).entrySet()) {
            String path = entry.getKey();
            String text = entry.getValue();
            var parts = Arrays.asList(path.split("/", -1));
            String file = parts.getLast();
            if (parts.stream().anyMatch(p -> p.isBlank() || p.equals(".") || p.equals("..") || EXCLUDED.contains(p))
                    || path.contains("\\") || file.matches("(?i)\\.env(\\..*)?|.*\\.(pem|key|p12|jks)")
                    || text == null || text.indexOf(0) >= 0) {
                graph.issue(Problem.SKIPPED, path, 0, "Excluded path, missing text or binary content");
                continue;
            }
            String parent = "root";
            String prefix = "";
            for (String part : parts.subList(0, parts.size() - 1)) {
                prefix += part + "/";
                if (folders.add(prefix)) {
                    graph.node(new Node(prefix, Kind.FOLDER, part, prefix, 0, ""));
                    graph.link(parent, prefix, Basis.STRUCTURAL, "contains", prefix, 0);
                }
                parent = prefix;
            }
            String language = language(file);
            graph.node(new Node("file:" + path, Kind.FILE, file, path, 1, language));
            graph.link(parent, "file:" + path, Basis.STRUCTURAL, "contains", path, 0);
            graph.coverage(path, Coverage.STRUCTURE_ONLY);
            if (ManifestAnalyzer.supports(file)) {
                manifests.put(path, text);
                for (var analyzer : analyzers) {
                    if (analyzer.usesManifest(file))
                        groups.computeIfAbsent(analyzer, key -> new TreeMap<>()).put(path, text);
                }
                continue;
            }
            analyzers.stream().filter(a -> a.supports(language)).findFirst().ifPresent(a -> {
                graph.coverage(path, Coverage.ANALYZED);
                groups.computeIfAbsent(a, key -> new TreeMap<>()).put(path, text);
            });
        }
        manifests.forEach((path, text) -> ManifestAnalyzer.read(path, text, folders, graph));
        groups.forEach((analyzer, files) -> analyzer.contribute(Collections.unmodifiableMap(files), graph));
        return graph.build();
    }

    public static String language(String path) {
        String file = path.substring(path.lastIndexOf('/') + 1);
        if (file.equals("Dockerfile")) return "Dockerfile";
        int dot = file.lastIndexOf('.');
        if (dot < 0) return "Unknown";
        return switch (file.substring(dot + 1).toLowerCase(Locale.ROOT)) {
            case "java" -> "Java";
            case "js", "jsx", "mjs", "cjs" -> "JavaScript";
            case "ts", "tsx", "mts", "cts" -> "TypeScript";
            case "py", "pyi" -> "Python";
            case "rs" -> "Rust";
            case "rb" -> "Ruby";
            case "go" -> "Go";
            case "cs" -> "C#";
            case "cpp", "cxx", "cc", "hpp" -> "C++";
            case "c" -> "C";
            case "kt", "kts" -> "Kotlin";
            case "swift" -> "Swift";
            case "php" -> "PHP";
            case "scala" -> "Scala";
            case "dart" -> "Dart";
            case "lua" -> "Lua";
            case "ex", "exs" -> "Elixir";
            case "yaml", "yml" -> "YAML";
            case "sql" -> "SQL";
            case "json" -> "JSON";
            case "html" -> "HTML";
            case "css" -> "CSS";
            case "xml" -> "XML";
            case "md" -> "Markdown";
            case "sh", "bash" -> "Shell";
            default -> "Unknown";
        };
    }
}
