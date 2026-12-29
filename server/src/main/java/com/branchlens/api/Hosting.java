package com.branchlens.api;

import com.branchlens.model.Snapshot;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.ApplicationArguments;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicLong;

/** The container starts locked on every boot. Checks use authored inputs only. */
@Component
public final class Hosting implements ApplicationRunner {
    public static final boolean ENABLED = "true".equals(System.getenv("BRANCHLENS_HOSTED"))
            || System.getenv("RENDER") != null;
    static final String HOST = System.getenv("RENDER_EXTERNAL_HOSTNAME");
    static final boolean RELEASE = ENABLED && "true".equals(System.getenv("BRANCHLENS_PUBLIC_ANALYSIS"));
    static volatile boolean ready;
    private final AnalysisService service;

    Hosting(AnalysisService service) { this.service = service; }

    static boolean permitted(String expected, String host, String protocol, String origin, boolean read) {
        return expected != null && expected.matches("[a-z0-9][a-z0-9-]{0,62}\\.onrender\\.com")
                && expected.equals(host) && "https".equals(protocol)
                && (read || ("https://" + expected).equals(origin));
    }

    @Override public void run(ApplicationArguments args) {
        if (!ENABLED) return;
        String step = "worker";
        var peak = new AtomicLong();
        var monitor = Executors.newSingleThreadScheduledExecutor();
        monitor.scheduleAtFixedRate(() -> {
            var parent = ProcessHandle.current();
            long total = rss(parent) + parent.children().mapToLong(Hosting::rss).sum();
            peak.accumulateAndGet(total, Math::max);
        }, 0, 100, TimeUnit.MILLISECONDS);
        try {
            verifyTermination();
            step = "languages";
            long start = System.nanoTime();
            var result = service.analyze(sample());
            for (String id : List.of("class:A","module:a.py","module:a.ts","module:cmd/main.go","module:src/lib.rs"))
                if (result.routes().get(id).uses().isEmpty()) throw new IllegalStateException();
            if (result.graph().coverage().size() != 13 || result.partial()) throw new IllegalStateException();
            System.out.println("Launch checks: worker, termination and languages passed in "
                    + (System.nanoTime()-start)/1_000_000 + " ms");
            if (!RELEASE) {
                // Run the full capacity test on the locked staging deploy, not every cold start.
                step = "capacity";
                start = System.nanoTime();
                var mapper = new JsonMapper();
                var full = service.analyze(SnapshotValidator.parse(mapper.writeValueAsBytes(ring())));
                if (full.partial() || full.cycles().getFirst().size() != 128) throw new IllegalStateException();
                int bytes = mapper.writeValueAsBytes(full).length;
                System.out.println("Launch checks: 128 files / 2 MiB passed in "
                        + (System.nanoTime()-start)/1_000_000 + " ms, response bytes=" + bytes);
            }
            step = "host";
            if (!permitted(HOST, HOST, "https", "https://" + HOST, false)) throw new IllegalStateException();
            ready = RELEASE;
            System.out.println("Launch checks passed. Public access=" + ready);
        } catch (Exception failure) {
            System.out.println("Launch blocked at " + step
                    + (failure instanceof AnalysisException e ? " " + e.code : ""));
        } finally {
            monitor.shutdownNow();
            System.out.println("Launch check sampled combined RSS KiB=" + peak.get());
        }
    }

    private static long rss(ProcessHandle process) {
        try (var lines = Files.lines(Path.of("/proc", Long.toString(process.pid()), "status"))) {
            return lines.filter(s -> s.startsWith("VmRSS:"))
                    .mapToLong(s -> Long.parseLong(s.split("\\s+")[1])).findFirst().orElse(0);
        } catch (Exception gone) { return 0; }
    }

    private static void verifyTermination() throws Exception {
        var command = new ProcessBuilder("/opt/branchlens/worker", "--wait-test");
        command.environment().clear();
        Process child = command.start();
        try {
            for (int i=0; i<30 && child.getInputStream().available()==0; i++) {
                if (child.waitFor(100, TimeUnit.MILLISECONDS)) break;
            }
            if (!child.isAlive()) {
                System.out.println("Launch guard exit=" + child.exitValue());
                throw new IllegalStateException();
            }
            // Read the readiness byte first. destroyForcibly also closes the pipes.
            if (child.getInputStream().available()==0 || child.getInputStream().read() != '1')
                throw new IllegalStateException();
            child.destroyForcibly();
            if (!child.waitFor(2, TimeUnit.SECONDS) || child.exitValue() != 137)
                throw new IllegalStateException();
        } finally {
            if (child.isAlive()) child.destroyForcibly();
        }
    }

    private static Snapshot.File file(String name, String source) {
        return new Snapshot.File(name, source, "100644");
    }

    static Snapshot sample() {
        return new Snapshot("test/sample","a".repeat(40), List.of(
                file("A.java","class A { B b; }"), file("B.java","class B {}"),
                file("a.ts","import './b.js'"), file("b.js","export const b=1"),
                file("a.py","import b"), file("b.py","b=1"), file("app.rs","fn main() {}"),
                file("go.mod","module shop"), file("cmd/main.go","package main\nimport \"shop/cart\""),
                file("cart/cart.go","package cart"), file("Cargo.toml","[package]\nname=\"shop\""),
                file("src/lib.rs","mod totals;"), file("src/totals.rs","pub fn sum() {}")));
    }

    static Snapshot ring() {
        var files = new ArrayList<Snapshot.File>();
        for (int i=0; i<128; i++) {
            String prefix = "import './f" + ((i+1)%128) + ".js'\nexport function run" + i + "() {}\n//";
            files.add(file("src/f" + i + ".js", prefix + "a".repeat(16384-prefix.length())));
        }
        return new Snapshot("test/sample","b".repeat(40),files);
    }
}
