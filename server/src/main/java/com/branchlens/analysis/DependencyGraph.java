package com.branchlens.analysis;

import java.util.*;

public final class DependencyGraph {
    public enum Direction { USES, USED_BY }
    public record Visit(String id, int distance, String predecessor) {}

    private final Map<String, Set<String>> forward = new LinkedHashMap<>();
    private final Map<String, Set<String>> reverse = new LinkedHashMap<>();

    public DependencyGraph(RepositoryGraph graph) {
        for (var node : graph.nodes()) {
            forward.put(node.id(), new LinkedHashSet<>());
            reverse.put(node.id(), new LinkedHashSet<>());
        }
        for (var edge : graph.links()) {
            if (edge.basis() == RepositoryGraph.Basis.STRUCTURAL) continue;
            forward.get(edge.from()).add(edge.to());
            reverse.get(edge.to()).add(edge.from());
        }
    }

    public Set<String> neighbors(String id, Direction direction) {
        var index = direction == Direction.USES ? forward : reverse;
        return Collections.unmodifiableSet(index.getOrDefault(id, Set.of()));
    }

    // The first visit gives the shortest path in an unweighted graph.
    public Map<String, Visit> traverse(String start, Direction direction) {
        if (!forward.containsKey(start)) return Map.of();
        var visits = new LinkedHashMap<String, Visit>();
        var queue = new ArrayDeque<String>();
        visits.put(start, new Visit(start, 0, null));
        queue.add(start);
        while (!queue.isEmpty()) {
            String here = queue.remove();
            for (var next : neighbors(here, direction)) {
                if (visits.containsKey(next)) continue;
                visits.put(next, new Visit(next, visits.get(here).distance() + 1, here));
                queue.add(next);
            }
        }
        visits.remove(start);
        return Collections.unmodifiableMap(visits);
    }

    public List<String> shortestPath(String start, String end, Direction direction) {
        if (start.equals(end) && forward.containsKey(start)) return List.of(start);
        var visits = traverse(start, direction);
        if (!visits.containsKey(end)) return List.of();
        var path = new ArrayDeque<String>();
        for (String id = end; !id.equals(start); id = visits.get(id).predecessor()) path.addFirst(id);
        path.addFirst(start);
        return List.copyOf(path);
    }

    public Map<String, Visit> potentialImpact(String changed) { return traverse(changed, Direction.USED_BY); }

    // Iterative Tarjan: DFS frames and the stack of unassigned vertices have distinct lifetimes.
    public List<List<String>> components() {
        record Frame(String id, Iterator<String> remaining) {}
        var index = new HashMap<String, Integer>();
        var low = new HashMap<String, Integer>();
        var active = new HashSet<String>();
        var stack = new ArrayDeque<String>();
        var frames = new ArrayDeque<Frame>();
        var groups = new ArrayList<List<String>>();
        for (String root : forward.keySet()) {
            if (index.containsKey(root)) continue;
            frames.push(new Frame(root, forward.get(root).iterator()));
            while (!frames.isEmpty()) {
                var frame = frames.peek();
                String id = frame.id();
                if (!index.containsKey(id)) {
                    index.put(id, index.size());
                    low.put(id, index.get(id));
                    stack.push(id);
                    active.add(id);
                }
                if (frame.remaining().hasNext()) {
                    String next = frame.remaining().next();
                    if (!index.containsKey(next)) frames.push(new Frame(next, forward.get(next).iterator()));
                    else if (active.contains(next)) low.merge(id, index.get(next), Math::min);
                    continue;
                }
                frames.pop();
                if (!frames.isEmpty()) low.merge(frames.peek().id(), low.get(id), Math::min);
                if (!low.get(id).equals(index.get(id))) continue;
                var component = new ArrayList<String>();
                String member;
                do {
                    member = stack.pop();
                    active.remove(member);
                    component.add(member);
                } while (!member.equals(id));
                groups.add(List.copyOf(component));
            }
        }
        return List.copyOf(groups);
    }

    public List<List<String>> cycles() {
        return components().stream().filter(group -> group.size() > 1
                || forward.get(group.getFirst()).contains(group.getFirst())).toList();
    }
}
