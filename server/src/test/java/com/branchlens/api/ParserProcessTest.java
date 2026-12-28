package com.branchlens.api;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.*;
import static com.branchlens.api.AnalysisApiTest.*;

class ParserProcessTest {
    // Trusted test entry point from the BranchLens test classpath, never from a snapshot.
    public static class Probe {
        public static void main(String[] args) throws Exception {
            String[] request = new String(System.in.readAllBytes(), UTF_8).split("\n");
            if (request[0].equals("wait")) {
                Thread.sleep(60000);
                return;
            }
            if (request[0].equals("memory")) {
                System.out.write(new byte[256 * 1024 * 1024]);
                return;
            }
            if (System.getenv("GEMINI_API_KEY") != null || System.getenv("HOME") != null) System.exit(1);
            if (Runtime.getRuntime().maxMemory() > 192L * 1024 * 1024) System.exit(2);
            try {
                Files.readString(Path.of(request[0]));
                System.exit(3);
            } catch (FileSystemException denied) {
                if (!(denied instanceof AccessDeniedException) && !"Operation not permitted".equals(denied.getReason()))
                    throw denied;
            }
            try {
                Files.writeString(Path.of(request[0] + ".out"), "test");
                System.exit(4);
            } catch (FileSystemException denied) {
                if (!(denied instanceof AccessDeniedException) && !"Operation not permitted".equals(denied.getReason()))
                    throw denied;
            }
            try (var socket = new Socket()) {
                socket.connect(new InetSocketAddress("127.0.0.1", Integer.parseInt(request[1])), 500);
                System.exit(5);
            } catch (SocketException expected) { }
            System.out.print(ProcessHandle.current().pid() + "\n" + System.getProperty("java.io.tmpdir"));
        }
    }

    @Test void sandboxRestrictsFilesNetworkEnvironmentAndHeap() throws Exception {
        Path outside = Files.createTempFile("branchlens-probe-", ".txt");
        try (var socket = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
            byte[] request = (outside + "\n" + socket.getLocalPort()).getBytes(UTF_8);
            String[] reply = new String(ParserProcess.exchange(request, Probe.class), UTF_8).split("\n");
            assertNotEquals(ProcessHandle.current().pid(), Long.parseLong(reply[0]));
            assertTrue(ProcessHandle.of(Long.parseLong(reply[0])).isEmpty());
            assertFalse(Files.exists(Path.of(reply[1])));
            assertFalse(Files.exists(Path.of(outside + ".out")));
        } finally {
            Files.deleteIfExists(outside);
            Files.deleteIfExists(Path.of(outside + ".out"));
        }
    }

    @Test void hardDeadlineReapsWorkerAndReleasesPermit() throws Exception {
        var service = new AnalysisService();
        var timed = CompletableFuture.runAsync(() -> service.withinBudget(
                () -> ParserProcess.exchange("wait".getBytes(UTF_8), Probe.class), 1200));
        ProcessHandle worker = null;
        long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(1);
        while (worker == null && System.nanoTime() < until) {
            worker = ProcessHandle.current().children().filter(h -> h.info().commandLine()
                    .orElse("").contains("branchlens-worker-")).findFirst().orElse(null);
            Thread.sleep(10);
        }
        assertNotNull(worker);
        var failure = assertThrows(CompletionException.class, timed::join);
        assertEquals(504, ((AnalysisException)failure.getCause()).status);
        worker.onExit().get(2, TimeUnit.SECONDS);
        assertFalse(worker.isAlive());
        until = System.nanoTime() + TimeUnit.SECONDS.toNanos(2);
        while (true) {
            try {
                assertEquals(1, service.withinBudget(() -> 1, 1000));
                break;
            } catch (AnalysisException busy) {
                if (busy.status != 429 || System.nanoTime() > until) throw busy;
                Thread.sleep(10);
            }
        }
    }

    @Test void heapExhaustionIsContainedAndResultsAreRepeatable() {
        assertThrows(IOException.class, () -> ParserProcess.exchange("memory".getBytes(UTF_8), Probe.class));
        var input = SnapshotValidator.parse(body(List.of(file("a.js","import './b'"),file("b.js",""))).getBytes(UTF_8));
        var service = new AnalysisService();
        var first = service.analyze(input);
        assertEquals(1,first.routes().get("module:a.js").uses().get("module:b.js").distance());
        assertEquals(first, service.analyze(input));
    }
}
