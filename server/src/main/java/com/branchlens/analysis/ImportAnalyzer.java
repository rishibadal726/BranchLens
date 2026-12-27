package com.branchlens.analysis;

import org.treesitter.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import static com.branchlens.analysis.RepositoryGraph.*;

/** Syntax-only import extraction. All resolution is against the supplied snapshot index. */
public final class ImportAnalyzer implements LanguageAnalyzer {
    private static final List<String> EXTENSIONS = List.of(".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".mts", ".cts");
    private record Reference(String name, int line, String kind) {}

    @Override
    public boolean supports(String language) {
        return Set.of("TypeScript", "JavaScript", "Python").contains(language);
    }

    @Override
    public void contribute(Map<String, String> sources, Builder graph) {
        for (var source : sources.entrySet()) {
            String path = source.getKey();
            String language = RepositoryAnalyzer.language(path);
            graph.node(new Node("module:" + path, Kind.MODULE, path.substring(path.lastIndexOf('/') + 1), path, 1, language));
            graph.link("file:" + path, "module:" + path, Basis.STRUCTURAL, "defines", path, 1);
            boolean python = language.equals("Python");
            try (var grammar = grammar(path, language); var parser = new TSParser()) {
                if (!parser.setLanguage(grammar)) throw new IllegalStateException("Incompatible grammar for " + language);
                String code = source.getValue();
                try (var tree = parser.parseString(null, code)) {
                    var root = tree.getRootNode();
                    if (root.hasError()) {
                        graph.issue(Problem.SKIPPED, path, 0, "Invalid or unsupported " + language + " syntax");
                        continue;
                    }
                    for (var ref : references(root, code.getBytes(StandardCharsets.UTF_8), python)) {
                        if (ref.name().isEmpty()) {
                            graph.issue(Problem.UNSUPPORTED, path, ref.line(), "Non-literal or empty " + ref.kind());
                            continue;
                        }
                        var candidates = python ? pythonPaths(path, ref.name()) : scriptPaths(path, ref.name());
                        candidates.retainAll(sources.keySet());
                        if (candidates.size() == 1) {
                            graph.link("module:" + path, "module:" + candidates.iterator().next(),
                                    Basis.INFERRED, ref.kind(), path, ref.line());
                        } else graph.issue(candidates.isEmpty() ? Problem.UNRESOLVED : Problem.AMBIGUOUS,
                                path, ref.line(), ref.name());
                    }
                }
            }
        }
    }

    private static TSLanguage grammar(String path, String language) {
        return switch (language) {
            case "Python" -> new TreeSitterPython();
            case "JavaScript" -> new TreeSitterJavascript();
            default -> path.endsWith(".tsx") ? new TreeSitterTsx() : new TreeSitterTypescript();
        };
    }

    private static List<Reference> references(TSNode root, byte[] bytes, boolean python) {
        var result = new ArrayList<Reference>();
        var pending = new ArrayDeque<TSNode>();
        pending.push(root);
        while (!pending.isEmpty()) {
            var node = pending.pop();
            int line = node.getStartPoint().getRow() + 1;
            if (python && node.getType().equals("import_from_statement")) {
                var module = node.getChildByFieldName("module_name");
                String prefix = text(module, bytes);
                if (!prefix.matches("\\.+")) result.add(new Reference(prefix, line, "from"));
                else pythonNames(node, prefix, bytes, result);
            } else if (python && node.getType().equals("import_statement")) {
                pythonNames(node, "", bytes, result);
            } else if (!python && Set.of("import_statement", "export_statement").contains(node.getType())) {
                var source = node.getChildByFieldName("source");
                if (!source.isNull()) result.add(new Reference(unquote(source, bytes), line,
                        node.getType().equals("export_statement") ? "re-export" : "import"));
            } else if (!python && node.getType().equals("call_expression")) {
                String function = text(node.getChildByFieldName("function"), bytes);
                var args = node.getChildByFieldName("arguments");
                if (Set.of("require", "import").contains(function)) {
                    boolean literal = !args.isNull() && args.getNamedChildCount() == 1
                            && args.getNamedChild(0).getType().equals("string");
                    result.add(new Reference(literal ? unquote(args.getNamedChild(0), bytes) : "", line, function));
                }
            }
            for (int i = node.getNamedChildCount() - 1; i >= 0; i--) pending.push(node.getNamedChild(i));
        }
        return result;
    }

    private static void pythonNames(TSNode node, String prefix, byte[] bytes, List<Reference> result) {
        for (int i = 0; i < node.getNamedChildCount(); i++) {
            if (!"name".equals(node.getFieldNameForNamedChild(i))) continue;
            var child = node.getNamedChild(i);
            if (child.getType().equals("aliased_import")) child = child.getChildByFieldName("name");
            result.add(new Reference(prefix + text(child, bytes), child.getStartPoint().getRow() + 1, "import"));
        }
    }

    private static String text(TSNode node, byte[] bytes) {
        return new String(bytes, node.getStartByte(), node.getEndByte() - node.getStartByte(), StandardCharsets.UTF_8);
    }

    private static String unquote(TSNode literal, byte[] bytes) {
        String value = text(literal, bytes);
        return value.substring(1, value.length() - 1);
    }

    private static String parent(String path) { return path.substring(0, path.lastIndexOf('/') + 1); }

    private static Set<String> pythonPaths(String path, String name) {
        var paths = new LinkedHashSet<String>();
        String directory = "";
        if (name.startsWith(".")) {
            directory = parent(path);
            name = name.substring(1);
            while (name.startsWith(".")) {
                if (directory.isEmpty()) return paths;
                directory = parent(directory.substring(0, directory.length() - 1));
                name = name.substring(1);
            }
            if (directory.isEmpty()) return paths;
        }
        String module = directory + name.replace('.', '/');
        paths.add(module + ".py");
        paths.add(module + "/__init__.py");
        return paths;
    }

    private static Set<String> scriptPaths(String path, String name) {
        var paths = new LinkedHashSet<String>();
        if (!name.startsWith("./") && !name.startsWith("../")) return paths;
        var parts = new ArrayDeque<String>();
        for (String part : (parent(path) + name).split("/")) {
            if (part.equals(".") || part.isEmpty()) continue;
            if (part.equals("..")) {
                if (parts.isEmpty()) return paths;
                parts.removeLast();
            } else parts.addLast(part);
        }
        String base = String.join("/", parts);
        if (EXTENSIONS.stream().anyMatch(base::endsWith)) paths.add(base);
        else for (String ext : EXTENSIONS) {
            paths.add(base + ext);
            paths.add(base + "/index" + ext);
        }
        return paths;
    }
}
