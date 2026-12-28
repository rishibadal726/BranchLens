package com.branchlens.api;

import com.branchlens.analysis.*;
import com.branchlens.model.AnalysisResult;
import com.branchlens.model.Snapshot;
import tools.jackson.databind.json.JsonMapper;
import java.util.*;

/** One snapshot per JVM. stdout is exclusively the bounded JSON result channel. */
public final class ParserWorker {
    public static void main(String[] args) {
        try {
            var json = new JsonMapper();
            Snapshot request = json.readValue(System.in, Snapshot.class);
            json.writeValue(System.out, process(request));
        } catch (AnalysisException limit) {
            System.exit(13);
        } catch (Throwable failure) {
            System.exit(14);
        }
    }

    private static AnalysisResult process(Snapshot request) {
        var sources = new TreeMap<String,String>();
        for (var file : request.files()) sources.put(file.path(),file.text());
        var graph = new RepositoryAnalyzer().analyze(request.repository(),sources);
        if (graph.nodes().size()>1024 || graph.links().size()>5000 || graph.issues().size()>3000)
            throw new AnalysisException(413,"GRAPH_LIMIT","Too many declarations or references. Choose a smaller subset.");
        var dependencies = new DependencyGraph(graph);
        var routes = new LinkedHashMap<String,AnalysisResult.Routes>();
        int visits = 0;
        for (var node : graph.nodes()) {
            if (node.kind() == RepositoryGraph.Kind.FOLDER || node.kind() == RepositoryGraph.Kind.REPOSITORY) continue;
            var uses = dependencies.traverse(node.id(),DependencyGraph.Direction.USES);
            var impact = dependencies.potentialImpact(node.id());
            visits += uses.size() + impact.size();
            if (visits > 40000) throw new AnalysisException(413,"GRAPH_LIMIT","Too many connected types. Choose fewer files.");
            routes.put(node.id(),new AnalysisResult.Routes(uses,impact));
        }
        var cycles = dependencies.cycles();
        return new AnalysisResult(request.repository(),request.revision(),graph,cycles,routes,
                Summaries.describe(sources, graph), !graph.issues().isEmpty());
    }
}
