package com.branchlens.analysis;

import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Pattern;
import org.treesitter.*;
import static com.branchlens.analysis.RepositoryGraph.*;

/** Only local Go module imports and conventional, out-of-line Rust module declarations.
 * No toolchain, dependency downloads, filesystem lookups or macro expansion. */
final class SystemsAnalyzer implements LanguageAnalyzer {
    private static final Pattern MODULE = Pattern.compile("(?m)^\\h*module\\h+([a-zA-Z0-9._~/-]+)\\h*(?://[^\\r\\n]*)?$");
    private record Reference(String path, int line, String target, boolean go) {}

    public boolean supports(String language) { return language.equals("Go") || language.equals("Rust"); }
    public boolean usesManifest(String name) { return name.equals("go.mod") || name.equals("Cargo.toml"); }

    public void contribute(Map<String,String> sources, Builder graph) {
        var packages = new HashMap<String,List<String>>();
        var modules = new HashMap<String,String>();
        var valid = new HashSet<String>();
        var references = new ArrayList<Reference>();
        for (var entry : sources.entrySet()) {
            String path = entry.getKey();
            if (path.equals("go.mod") || path.endsWith("/go.mod")) {
                var match = MODULE.matcher(entry.getValue());
                if (match.find()) {
                    String name = match.group(1);
                    if (!match.find() && !name.endsWith("/")) modules.put(directory(path), name);
                }
                if (modules.containsKey(directory(path))) graph.coverage(path, Coverage.MANIFEST);
                else graph.issue(Problem.UNSUPPORTED, path, 0, "Expected one simple Go module directive");
            } else if (path.endsWith(".go") && !path.endsWith("_test.go")) {
                packages.computeIfAbsent(directory(path), k -> new ArrayList<>()).add(path);
            }
        }
        for (var entry : sources.entrySet()) {
            String path = entry.getKey();
            boolean go = path.endsWith(".go");
            if (usesManifest(path.substring(path.lastIndexOf('/') + 1))) continue;
            String root = nearest(path, sources, go ? "go.mod" : "Cargo.toml");
            if (root == null || (go ? !modules.containsKey(root)
                    : !path.startsWith(root + "src/") || path.startsWith(root+"src/bin/") || !path.endsWith(".rs"))) {
                graph.coverage(path, Coverage.STRUCTURE_ONLY);
                continue;
            }
            try (TSLanguage language = go ? new TreeSitterGo() : new TreeSitterRust();
                 var parser = new TSParser()) {
                if (!parser.setLanguage(language)) throw new IllegalStateException("Incompatible grammar");
                try (var tree = parser.parseString(null, entry.getValue())) {
                    var node = tree.getRootNode();
                    if (node.hasError() || (go && !hasPackage(node))) {
                        graph.issue(Problem.SKIPPED, path, 0, "Invalid or unsupported syntax");
                        continue;
                    }
                    valid.add(path);
                    graph.node(new Node("module:" + path, Kind.MODULE, path.substring(path.lastIndexOf('/')+1),
                            path, 1, go ? "Go" : "Rust"));
                    graph.link("file:" + path, "module:" + path, Basis.STRUCTURAL, "defines", path, 1);
                    byte[] bytes = entry.getValue().getBytes(StandardCharsets.UTF_8);
                    if (go) imports(node, bytes, path, modules.get(root), root, references, graph);
                    else declarations(node, bytes, path, root, references, graph);
                }
            }
        }
        for (var ref : references) {
            var targets = ref.go ? packages.getOrDefault(ref.target, List.of())
                    : List.of(ref.target + ".rs", ref.target + "/mod.rs").stream().filter(sources::containsKey).toList();
            String manifest = ref.go ? "go.mod" : "Cargo.toml";
            if (targets.size() == 1 && valid.contains(targets.getFirst())
                    && nearest(ref.path, sources, manifest).equals(nearest(targets.getFirst(), sources, manifest))) {
                graph.link("module:" + ref.path, "module:" + targets.getFirst(), Basis.INFERRED,
                        ref.go ? "package import" : "mod declaration", ref.path, ref.line);
            } else graph.issue(targets.size() > 1 ? Problem.AMBIGUOUS : Problem.UNRESOLVED,
                    ref.path, ref.line, ref.go ? "No unique selected package file" : "No unique selected module file");
        }
    }

    private static boolean hasPackage(TSNode node) {
        for (int i = 0; i < node.getNamedChildCount(); i++)
            if (node.getNamedChild(i).getType().equals("package_clause")) return true;
        return false;
    }

    private static String directory(String path) { return path.substring(0, path.lastIndexOf('/') + 1); }
    private static String nearest(String path, Map<String,String> sources, String manifest) {
        for (String dir = directory(path); ; dir = directory(dir.substring(0, dir.length()-1))) {
            if (sources.containsKey(dir + manifest)) return dir;
            if (dir.isEmpty()) return null;
        }
    }
    private static String text(TSNode node, byte[] bytes) {
        return new String(bytes, node.getStartByte(), node.getEndByte()-node.getStartByte(), StandardCharsets.UTF_8);
    }

    private static void imports(TSNode node, byte[] bytes, String path, String name, String root,
                                List<Reference> refs, Builder graph) {
        for (int i = 0; i < node.getNamedChildCount(); i++) {
            var child = node.getNamedChild(i);
            if (Set.of("import_declaration", "import_spec_list").contains(child.getType()))
                imports(child, bytes, path, name, root, refs, graph);
            if (!child.getType().equals("import_spec")) continue;
            String literal = text(child.getChildByFieldName("path"), bytes);
            String value = literal.substring(1, literal.length()-1);
            int line = child.getStartPoint().getRow()+1;
            if (value.equals(name)) refs.add(new Reference(path, line, root, true));
            else if (value.startsWith(name + "/"))
                refs.add(new Reference(path, line, root + value.substring(name.length()+1) + "/", true));
            else graph.issue(Problem.UNRESOLVED, path, line, "Import outside the selected Go module");
        }
    }

    private static void declarations(TSNode node, byte[] bytes, String path, String root,
                                     List<Reference> refs, Builder graph) {
        String dir = directory(path);
        if (!path.endsWith("/mod.rs") && !path.equals(root+"src/main.rs") && !path.equals(root+"src/lib.rs"))
            dir = path.substring(0, path.length()-3) + "/";
        boolean attributed = false;
        for (int i = 0; i < node.getNamedChildCount(); i++) {
            var child = node.getNamedChild(i);
            String type = child.getType();
            if (type.endsWith("comment")) continue;
            if (type.equals("attribute_item")) { attributed = true; continue; }
            int line = child.getStartPoint().getRow()+1;
            if (type.equals("mod_item")) {
                String name = text(child.getChildByFieldName("name"), bytes);
                if (attributed || !child.getChildByFieldName("body").isNull() || name.startsWith("r#"))
                    graph.issue(Problem.UNSUPPORTED, path, line, "Attributed, inline or raw module");
                else refs.add(new Reference(path, line, dir + name, false));
            }
            attributed = false;
        }
    }
}
