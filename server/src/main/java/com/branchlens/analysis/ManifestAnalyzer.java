package com.branchlens.analysis;

import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.nodes.*;
import org.yaml.snakeyaml.error.YAMLException;
import tools.jackson.databind.json.JsonMapper;
import java.io.StringReader;
import java.util.*;

import static com.branchlens.analysis.RepositoryGraph.Basis;
import static com.branchlens.analysis.RepositoryGraph.Problem;

final class ManifestAnalyzer {
    private record Entry(String name, Node value, int line) {}
    private static final Map<String, String> PACKAGES = Map.of("react", "React", "vue", "Vue",
            "vite", "Vite", "typescript", "TypeScript", "express", "Express", "next", "Next.js");
    private static final Map<String, String> FILES = Map.of("pom.xml", "Maven", "Dockerfile", "Docker",
            "Cargo.toml", "Cargo", "go.mod", "Go modules", "build.gradle", "Gradle", "build.gradle.kts", "Gradle");

    static boolean supports(String file) {
        return FILES.containsKey(file) || file.equals("package.json") || file.matches("(docker-)?compose\\.ya?ml");
    }

    static void read(String path, String text, Set<String> folders, RepositoryGraph.Builder graph) {
        String file = path.substring(path.lastIndexOf('/') + 1);
        if (FILES.containsKey(file)) {
            graph.technology(FILES.get(file), path, 0);
            return;
        }
        boolean npm = file.equals("package.json");
        try {
            if (npm && !new JsonMapper().readTree(text).isObject()) throw new IllegalArgumentException();
            // Compose syntax nodes only. Never construct objects from YAML tags or follow includes.
            var root = fields(new Yaml().compose(new StringReader(text)));
            if (npm) {
                graph.technology("npm", path, 1);
                for (var section : root) {
                    if (!Set.of("dependencies", "devDependencies", "peerDependencies").contains(section.name())) continue;
                    for (var pkg : fields(section.value())) {
                        if (PACKAGES.containsKey(pkg.name())) graph.technology(PACKAGES.get(pkg.name()), path, pkg.line());
                    }
                }
            } else {
                var services = root.stream().filter(e -> e.name().equals("services")).findFirst().orElseThrow(IllegalArgumentException::new);
                compose(path, fields(services.value()), folders, graph);
                graph.technology("Docker Compose", path, services.line());
            }
            graph.coverage(path, RepositoryGraph.Coverage.MANIFEST);
        } catch (YAMLException | IllegalArgumentException | tools.jackson.core.JacksonException invalid) {
            graph.issue(Problem.SKIPPED, path, 0, "Invalid or unsupported manifest");
        }
    }

    private static List<Entry> fields(Node node) {
        if (!(node instanceof MappingNode mapping)) throw new IllegalArgumentException();
        var entries = new ArrayList<Entry>();
        var seen = new HashSet<String>();
        for (var pair : mapping.getValue()) {
            if (!(pair.getKeyNode() instanceof ScalarNode key) || !seen.add(key.getValue())) {
                throw new IllegalArgumentException();
            }
            entries.add(new Entry(key.getValue(), pair.getValueNode(), key.getStartMark().getLine() + 1));
        }
        return entries;
    }

    private static void compose(String path, List<Entry> services, Set<String> folders, RepositoryGraph.Builder graph) {
        String prefix = "service:" + path + "#";
        var definitions = new LinkedHashMap<Entry, List<Entry>>();
        for (var service : services) definitions.put(service, fields(service.value()));
        for (var service : services) {
            String id = prefix + service.name();
            graph.node(new RepositoryGraph.Node(id, RepositoryGraph.Kind.SERVICE, service.name(), path, service.line(), ""));
            graph.link("file:" + path, id, Basis.STRUCTURAL, "defines", path, service.line());
            for (var field : definitions.get(service)) {
                if (field.name().equals("build") && field.value() instanceof ScalarNode context) {
                    String folder = path.substring(0, path.lastIndexOf('/') + 1)
                            + context.getValue().replaceFirst("^\\./", "").replaceFirst("/$", "") + "/";
                    if (folders.contains(folder)) {
                        graph.link(id, folder, Basis.STRUCTURAL, "build context", path, field.line());
                    } else graph.issue(Problem.UNRESOLVED, path, field.line(), "Build context " + context.getValue());
                }
                if (field.name().equals("image") && field.value() instanceof ScalarNode image
                        && image.getValue().matches("postgres([:@].*)?")) graph.technology("PostgreSQL", path, field.line());
                if (!field.name().equals("depends_on")) continue;
                var targets = new ArrayList<Entry>();
                if (field.value() instanceof SequenceNode items) {
                    for (var item : items.getValue()) {
                        if (item instanceof ScalarNode target) targets.add(new Entry(target.getValue(), item, item.getStartMark().getLine() + 1));
                        else graph.issue(Problem.UNSUPPORTED, path, field.line(), "Unsupported depends_on entry");
                    }
                } else if (field.value() instanceof MappingNode) {
                    try { targets.addAll(fields(field.value())); }
                    catch (IllegalArgumentException ex) { graph.issue(Problem.AMBIGUOUS, path, field.line(), "Invalid depends_on map"); }
                } else graph.issue(Problem.UNSUPPORTED, path, field.line(), "Unsupported depends_on syntax");
                for (var target : targets) {
                    if (services.stream().anyMatch(s -> s.name().equals(target.name()))) {
                        graph.link(id, prefix + target.name(), Basis.DECLARED, "depends on", path, target.line());
                    } else graph.issue(Problem.UNRESOLVED, path, target.line(), target.name());
                }
            }
        }
    }
}
