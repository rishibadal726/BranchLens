package com.branchlens;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class BranchLensApplication {
    public static void main(String[] args) {
        if (args.length == 1 && args[0].equals("--parser-worker")) {
            com.branchlens.api.ParserWorker.main(args);
            return;
        }
        if (com.branchlens.api.Hosting.ENABLED) {
            System.setProperty("server.address", "0.0.0.0");
            System.setProperty("server.port", System.getenv().getOrDefault("PORT", "10000"));
        }
        System.setProperty("jdk.httpclient.disableRetryConnect", "true");
        System.setProperty("jdk.httpclient.enableAllMethodRetry", "false");
        SpringApplication.run(BranchLensApplication.class, args);
    }
}
