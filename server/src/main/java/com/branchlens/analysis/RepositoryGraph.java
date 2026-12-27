package com.branchlens.analysis;

import java.util.*;

// Paths are snapshot-relative labels. No file system handles or executable objects cross this boundary.
public record RepositoryGraph(List<Node> nodes, List<Link> links, List<Technology> technologies,
                              List<Issue> issues, Map<String, Coverage> coverage) {
    public enum Kind { REPOSITORY, FOLDER, FILE, MODULE, CLASS, SERVICE }
    public enum Basis { STRUCTURAL, DECLARED, INFERRED }
    public enum Coverage { STRUCTURE_ONLY, MANIFEST, ANALYZED, SKIPPED }
    public enum Problem { SKIPPED, UNRESOLVED, AMBIGUOUS, UNSUPPORTED }
    public record Node(String id, Kind kind, String name, String path, int line, String language) {}
    public record Link(String from, String to, Basis basis, String relation, String path, int line) {}
    public record Technology(String name, String path, int line) {}
    public record Issue(Problem problem, String path, int line, String detail) {}

    public static final class Builder {
        private final Map<String, Node> nodes = new LinkedHashMap<>();
        private final Set<Link> links = new LinkedHashSet<>();
        private final Set<Technology> technologies = new LinkedHashSet<>();
        private final Set<Issue> issues = new LinkedHashSet<>();
        private final Map<String, Coverage> coverage = new TreeMap<>();

        public void node(Node node) {
            if (nodes.putIfAbsent(node.id(), node) != null)
                throw new IllegalArgumentException("Duplicate graph ID " + node.id());
        }

        public void link(String from, String to, Basis basis, String relation, String path, int line) {
            links.add(new Link(from, to, basis, relation, path, line));
        }

        public void technology(String name, String path, int line) {
            technologies.add(new Technology(name, path, line));
        }

        public void coverage(String path, Coverage status) { coverage.put(path, status); }

        public void issue(Problem problem, String path, int line, String detail) {
            issues.add(new Issue(problem, path, line, detail));
            if (problem == Problem.SKIPPED) coverage(path, Coverage.SKIPPED);
        }

        public RepositoryGraph build() {
            for (var link : links) {
                if (!nodes.containsKey(link.from()) || !nodes.containsKey(link.to()))
                    throw new IllegalStateException("Missing endpoint for " + link);
            }
            return new RepositoryGraph(List.copyOf(nodes.values()), List.copyOf(links),
                    List.copyOf(technologies), List.copyOf(issues), Collections.unmodifiableMap(new TreeMap<>(coverage)));
        }
    }
}
