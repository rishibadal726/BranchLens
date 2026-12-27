package com.branchlens.analysis;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class Demo {
    static Map<String, String> checkoutSources() throws IOException {
        var sources = new LinkedHashMap<String, String>();
        for (String name : List.of("CheckoutController", "OrderService", "PriceRules")) {
            Path file = Path.of("fixtures", "checkout", name + ".java");
            sources.put(file.toString(), Files.readString(file));
        }
        return sources;
    }

    public static void main(String[] args) throws IOException {
        var result = new JavaAnalyzer().analyze(checkoutSources());
        System.out.printf("%d types, %d direct dependencies, %d warnings%n",
                result.nodes().size(), result.edges().size(), result.warnings().size());
        for (var edge : result.edges()) {
            System.out.println(edge.from() + " -> " + edge.to());
            for (var reason : edge.evidence()) {
                System.out.printf("  %s at %s:%d%n", reason.kind(), reason.path(), reason.line());
            }
        }
        result.warnings().forEach(System.out::println);
    }
}
