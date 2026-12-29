package com.branchlens.analysis;

import java.util.Map;

/** One pass over the matching files of an in-memory snapshot. Never load or run a project. */
public interface LanguageAnalyzer {
    boolean supports(String language);
    default boolean usesManifest(String name) { return false; }
    void contribute(Map<String, String> sources, RepositoryGraph.Builder graph);
}
