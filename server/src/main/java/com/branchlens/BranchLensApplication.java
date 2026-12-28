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
        SpringApplication.run(BranchLensApplication.class, args);
    }
}
