package com.branchlens.api;

import com.branchlens.analysis.*;
import com.branchlens.model.AnalysisResult;
import com.branchlens.model.Snapshot;
import org.springframework.stereotype.Service;
import java.util.*;
import java.util.concurrent.*;

@Service
public class AnalysisService {
    private final Semaphore slot = new Semaphore(1);
    private final RepositoryAnalyzer analyzer = new RepositoryAnalyzer();

    public AnalysisResult analyze(Snapshot request) {
        return withinBudget(() -> process(request), 10_000);
    }

    // Only the worker releases the permit. An interrupted native parser may still be busy.
    <T> T withinBudget(Callable<T> work, long milliseconds) {
        if (!slot.tryAcquire()) throw new AnalysisException(429,"BUSY","Another analysis is running. Try again shortly.");
        var task = new FutureTask<>(work);
        Thread.ofPlatform().daemon().name("branchlens-analysis").start(() -> {
            try { task.run(); }
            finally { slot.release(); }
        });
        try {
            return task.get(milliseconds, TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            task.cancel(true);
            throw new AnalysisException(504,"TIMEOUT","Analysis exceeded 10 seconds. Select fewer files.");
        } catch (InterruptedException e) {
            task.cancel(true);
            Thread.currentThread().interrupt();
            throw new AnalysisException(503,"INTERRUPTED","Analysis was interrupted.");
        } catch (ExecutionException e) {
            if (e.getCause() instanceof AnalysisException expected) throw expected;
            throw new AnalysisException(422,"PARSE_ERROR","This selection could not be processed. Try a smaller subset.");
        }
    }

    private AnalysisResult process(Snapshot request) {
        var sources = new TreeMap<String,String>();
        for (var file : request.files()) sources.put(file.path(),file.text());
        var graph = analyzer.analyze(request.repository(),sources);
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
