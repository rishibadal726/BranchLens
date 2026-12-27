package com.branchlens.model;

import com.branchlens.analysis.DependencyGraph.Visit;
import com.branchlens.analysis.RepositoryGraph;
import com.branchlens.analysis.Summaries;

import java.util.List;
import java.util.Map;

public record AnalysisResult(String repository, String revision, RepositoryGraph graph,
        List<List<String>> cycles, Map<String, Routes> routes,
        Summaries summary, boolean partial) {
    public record Routes(Map<String, Visit> uses, Map<String, Visit> usedBy) {}
}
