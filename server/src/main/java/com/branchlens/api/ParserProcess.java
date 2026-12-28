package com.branchlens.api;

import com.branchlens.model.AnalysisResult;
import com.branchlens.model.Snapshot;
import tools.jackson.databind.json.JsonMapper;

import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;

/** No repository paths, secrets or source on the command line, in files or in diagnostics. */
final class ParserProcess {
    private static final JsonMapper JSON = new JsonMapper();
    private static final int MAX_RESULT = 16 * 1024 * 1024;

    static AnalysisResult analyze(Snapshot input) throws Exception {
        try {
            byte[] response = exchange(JSON.writeValueAsBytes(input), ParserWorker.class);
            var result = JSON.readValue(response, AnalysisResult.class);
            if (!input.repository().equals(result.repository()) || !input.revision().equals(result.revision()))
                throw new IOException();
            return result;
        } catch (IOException failure) {
            throw new AnalysisException(503, "WORKER", "The restricted parser could not start or finish. Try a smaller selection or retry later.");
        }
    }

    static byte[] exchange(byte[] input, Class<?> entry) throws Exception {
        Path scratch = Files.createTempDirectory("branchlens-worker-").toRealPath();
        try {
            ProcessBuilder builder = command(scratch, entry);
            builder.environment().clear();
            builder.environment().put("LANG", "en_US.UTF-8");
            builder.environment().put("MALLOC_ARENA_MAX", "2");
            builder.directory(scratch.toFile()).redirectError(ProcessBuilder.Redirect.DISCARD);
            Process child = builder.start();
            Thread shutdown = new Thread(child::destroyForcibly, "stop-parser");
            // Pipe IO can block in native code. The supervising thread stays interruptible.
            var transfer = new FutureTask<byte[]>(() -> {
                try (var out = child.getOutputStream()) { out.write(input); }
                try (var in = child.getInputStream()) {
                    byte[] bytes = in.readNBytes(MAX_RESULT + 1);
                    if (bytes.length > MAX_RESULT) child.destroyForcibly();
                    return bytes;
                }
            });
            try {
                Runtime.getRuntime().addShutdownHook(shutdown);
                Thread.ofPlatform().daemon().name("parser-pipes").start(transfer);
                int exit = child.waitFor();
                byte[] response = transfer.get();
                if (exit == 13 || response.length > MAX_RESULT)
                    throw new AnalysisException(413, "GRAPH_LIMIT", "Too many declarations or references. Choose fewer files.");
                if (exit != 0) throw new IOException();
                return response;
            } finally {
                if (child.isAlive()) child.destroyForcibly();
                child.onExit().join();
                transfer.cancel(true);
                try { Runtime.getRuntime().removeShutdownHook(shutdown); }
                catch (IllegalStateException shuttingDown) { /* JVM is already stopping. */ }
            }
        } finally {
            // Tree-sitter unpacks its own native libraries here. Never follow links.
            try (var paths = Files.walk(scratch)) {
                for (Path path : paths.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(path);
            }
        }
    }

    private static ProcessBuilder command(Path scratch, Class<?> entry) throws IOException {
        if ("Linux".equals(System.getProperty("os.name"))) {
            return new ProcessBuilder("/opt/branchlens/worker", "java",
                    "-Xms12m", "-Xmx64m", "-Xss512k",
                    "-XX:CompressedClassSpaceSize=32m", "-XX:MaxMetaspaceSize=64m", "-XX:MaxDirectMemorySize=8m",
                    "-XX:ReservedCodeCacheSize=24m", "-XX:ActiveProcessorCount=1", "-XX:+UseSerialGC",
                    "-XX:TieredStopAtLevel=1", "-XX:+DisableAttachMechanism", "-XX:-UsePerfData",
                    "-XX:-CreateCoredumpOnCrash", "-XX:+ExitOnOutOfMemoryError", "-XX:ErrorFile=/dev/null",
                    "-Dtree-sitter-lib=/opt/branchlens/grammars",
                    "-Djava.io.tmpdir=" + scratch, "-Duser.home=" + scratch,
                    "-cp", "/opt/branchlens/classes:/opt/branchlens/lib/*", ParserWorker.class.getName());
        }
        var jdk = Path.of(System.getProperty("java.home")).toRealPath();
        var java = jdk.resolve("bin/java");
        var args = new ArrayList<>(List.of(java.toString(), "-Xmx192m", "-Xss512k",
                "-XX:MaxMetaspaceSize=96m", "-XX:MaxDirectMemorySize=16m", "-XX:ReservedCodeCacheSize=32m",
                "-XX:ActiveProcessorCount=2", "-XX:+UseSerialGC", "-XX:+TieredCompilation", "-XX:TieredStopAtLevel=1",
                "-XX:+DisableAttachMechanism", "-XX:-UsePerfData", "-XX:-CreateCoredumpOnCrash",
                "-XX:+ExitOnOutOfMemoryError", "-XX:ErrorFile=/dev/null", "-Djava.io.tmpdir=" + scratch,
                "-Duser.home=" + scratch, "-Djava.awt.headless=true"));
        var profile = new StringBuilder("""
                (version 1)
                (deny default)
                (allow sysctl-read file-read-metadata)
                (allow mach-lookup (global-name "com.apple.system.opendirectoryd.libinfo")
                                   (global-name "com.apple.system.notification_center"))
                (allow file-read* file-map-executable (literal "/") (subpath "/System") (subpath "/usr/lib")
                  (subpath "/private/var/db/timezone") (literal "/dev/random") (literal "/dev/urandom"))
                (allow file-read* file-write* (literal "/dev/null"))
                """);
        profile.append("(allow process-exec (literal ").append(quote(java)).append("))\n");
        profile.append("(allow file-read* file-map-executable (subpath ").append(quote(jdk)).append("))\n");
        profile.append("(allow file-read* file-write* file-map-executable (subpath ").append(quote(scratch)).append("))\n");
        String cp = System.getProperty("surefire.test.class.path", System.getProperty("java.class.path"));
        var entries = new StringJoiner(File.pathSeparator);
        for (String part : cp.split(File.pathSeparator)) {
            Path path = Path.of(part).toAbsolutePath().normalize();
            if (!Files.exists(path)) continue;
            path = path.toRealPath();
            entries.add(path.toString());
            profile.append("(allow file-read* (subpath ").append(quote(path)).append("))\n");
        }
        if (ParserProcess.class.getResource("ParserProcess.class").getProtocol().equals("jar")) {
            args.addAll(List.of("-jar", entries.toString(), "--parser-worker"));
        } else {
            args.addAll(List.of("-cp", entries.toString(), entry.getName()));
        }
        // Fail closed on hosts without this macOS sandbox. Never silently run an unrestricted JVM.
        args.addAll(0, List.of("/usr/bin/sandbox-exec", "-p", profile.toString()));
        return new ProcessBuilder(args);
    }

    private static String quote(Path path) {
        return "\"" + path.toString().replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }
}
