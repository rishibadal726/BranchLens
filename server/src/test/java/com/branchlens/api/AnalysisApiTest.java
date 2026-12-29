package com.branchlens.api;

import com.branchlens.BranchLensApplication;
import org.junit.jupiter.api.*;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.context.ConfigurableApplicationContext;
import tools.jackson.databind.json.JsonMapper;
import java.net.URI;
import java.net.http.*;
import java.util.*;
import java.util.concurrent.*;
import static org.junit.jupiter.api.Assertions.*;

class AnalysisApiTest {
    static ConfigurableApplicationContext context;
    static URI endpoint;
    static final HttpClient client = HttpClient.newHttpClient();
    static final JsonMapper json = new JsonMapper();
    static final String SHA = "a".repeat(40);

    @BeforeAll static void start() {
        context = new SpringApplicationBuilder(BranchLensApplication.class).run("--server.port=0","--spring.main.banner-mode=off");
        int port = ((WebServerApplicationContext)context).getWebServer().getPort();
        endpoint = URI.create("http://127.0.0.1:"+port+"/api/analyze");
    }
    @AfterAll static void stop() { if (context!=null) context.close(); }

    static Map<String,String> file(String path,String text) {
        return Map.of("path",path,"text",text,"mode","100644");
    }
    static String body(List<?> files) {
        return json.writeValueAsString(Map.of("repository","test/project","revision",SHA,"files",files));
    }
    static String check(String payload,int status) throws Exception {
        var req = HttpRequest.newBuilder(endpoint).header("Content-Type","application/json")
                .POST(HttpRequest.BodyPublishers.ofString(payload)).build();
        var result = client.send(req,HttpResponse.BodyHandlers.ofString());
        assertEquals(status,result.statusCode(),result.body().substring(0,Math.min(180,result.body().length())));
        assertEquals("no-store",result.headers().firstValue("cache-control").orElseThrow());
        if (status!=200) assertTrue(json.readTree(result.body()).has("code"));
        return result.body();
    }

    @Test void multilingualResultIsPinnedAndDoesNotEchoBodies() throws Exception {
        String data = check(body(List.of(file("A.java","class A { B b; }"),file("B.java","class B {}"),
                file("a.ts","import './b.js'"),file("b.js","export const total = 1"),
                file("docs/guide.md","# Guide\nA sentence about purpose."),file("src/lib.rs","// other"),
                file("app.py","# privateMarker for test\ndef checkout(): pass"))),200);
        assertFalse(data.contains("privateMarker"));
        assertFalse(data.contains("sentence about"));
        var result = json.readTree(data);
        assertEquals(SHA,result.get("revision").stringValue());
        assertEquals("STRUCTURE_ONLY",result.at("/graph/coverage/src~1lib.rs").stringValue());
        assertEquals(1,result.at("/routes/class:B/usedBy/class:A/distance").asInt());
        assertEquals("checkout",result.at("/summary/files/app.py/declarations/0/name").stringValue());
        assertEquals(2,result.at("/summary/documentation/line").asInt());
        assertTrue(result.at("/summary/architecture").stringValue().contains("a.ts:1"));
    }

    @Test void fullSelectionResolvesGoAndRustInTheRestrictedWorker() throws Exception {
        var files = new ArrayList<Map<String,String>>();
        files.add(file("go.mod","module shop"));
        files.add(file("Cargo.toml","[package]\nname=\"shop\""));
        files.add(file("main.go","package main\nimport \"shop/p0\""));
        files.add(file("src/lib.rs","pub mod cart;"));
        files.add(file("src/cart.rs","pub fn total() {}"));
        for (int i=0; i<123; i++) {
            String next = i==122 ? "" : "import \"shop/p"+(i+1)+"\"\n";
            files.add(file("p"+i+"/price.go","package price\n"+next+"//"+"x".repeat(16000)));
        }
        var result=json.readTree(check(body(files),200));
        assertFalse(result.get("partial").asBoolean());
        assertEquals(128,result.get("graph").get("coverage").size());
        assertEquals(123,result.at("/routes/module:main.go/uses/module:p122~1price.go/distance").asInt());
        assertEquals(1,result.at("/routes/module:src~1lib.rs/uses/module:src~1cart.rs/distance").asInt());
        assertTrue(result.at("/summary/files/src~1cart.rs/role").stringValue().contains("total"));
    }

    @Test void cyclesAndPartialCoverage() throws Exception {
        var result=json.readTree(check(body(List.of(file("a.js","import './b'; import 'external'"),
                file("b.js","import './a'"),file("Bad.java","class {"))),200));
        assertTrue(result.get("partial").asBoolean());
        assertEquals(2,result.at("/cycles/0").size());
        assertEquals("SKIPPED",result.at("/graph/coverage/Bad.java").stringValue());
    }

    @Test void malformedAndUntrustedData() throws Exception {
        String valid=body(List.of(file("file.go","package p")));
        for (String payload:List.of("{}", "{",valid.replace(SHA,"main"),valid.replace("test/project","https://bad"),
                valid.replace("100644","120000"),valid.replace("100644","160000"),valid.replace("\"text\"","\"url\""),
                valid+"{}",body(List.of()),body(List.of(file("A",""),file("A",""))),
                body(List.of(file("A","\0"))),body(List.of(file("A","-----BEGIN PRIVATE KEY-----")))))
            check(payload,400);
        for(String bad:List.of("../A","/etc/file","C:\\file","src/.env.dev","target/app.js","x.pem","node_modules/index.js","a.png","secret.json"))
            check(body(List.of(file(bad,"x"))),400);
    }

    @Test void independentByteAndCountLimits() throws Exception {
        check(body(List.of(file("a","é".repeat(32768)))),200);
        check(body(List.of(file("a","é".repeat(32769)))),413);
        check(body(java.util.stream.IntStream.range(0,33).mapToObj(i->file("a"+i,"a".repeat(65536))).toList()),413);
        check(body(java.util.stream.IntStream.range(0,129).mapToObj(i->file("a"+i,"")).toList()),413);
        check(" ".repeat(4 * 1024 * 1024 + 1),413);
    }

    @Test void explanationRequiresConsentAndRejectsFreeText() throws Exception {
        for (String payload : List.of(
                "{\"kind\":\"FILE\",\"facts\":[\"USES\"],\"consent\":false}",
                "{\"kind\":\"FILE\",\"facts\":[\"secret text\"],\"consent\":true}",
                "{\"kind\":\"FILE\",\"facts\":[\"USES\"],\"source\":\"private\",\"consent\":true}",
                "{\"kind\":\"FILE\",\"facts\":[],\"consent\":true}"," ".repeat(2049))) {
            var request = HttpRequest.newBuilder(endpoint.resolve("/api/explain"))
                    .header("Content-Type","application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(payload)).build();
            var result = client.send(request,HttpResponse.BodyHandlers.ofString());
            assertEquals(payload.length()>2048 ? 413 : 400,result.statusCode());
            assertEquals("invalid",json.readTree(result.body()).get("status").stringValue());
            assertEquals("no-store",result.headers().firstValue("Cache-Control").orElseThrow());
        }
    }

    @Test void rejectsDisguisedPathsCredentialsAndComplexJson() throws Exception {
        for (String path : List.of("a/%2e%2e/b","file\u202Etxt","a/.. ","a/.git./b","__proto__",
                ".turbo/app.ts","app-firebase-adminsdk-user.json","model.safetensors","build.tsbuildinfo"))
            assertEquals(400, assertThrows(AnalysisException.class, () ->
                    SnapshotValidator.parse(body(List.of(file(path,"text"))).getBytes(java.nio.charset.StandardCharsets.UTF_8))).status);
        for (String marker : List.of("AIza"+"x".repeat(35), "access_token = '"+ "p".repeat(14)+"'",
                "https://test:"+"a".repeat(12)+"@example.invalid","xoxb-"+"a".repeat(20),"\u0090")) {
            var failure = assertThrows(AnalysisException.class, () -> SnapshotValidator.parse(
                    body(List.of(file("test.ts",marker))).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
            assertEquals(400, failure.status);
            String response = failure.getMessage();
            assertFalse(response.contains(marker));
        }
        for (String payload : List.of("[".repeat(5000)+"]".repeat(5000), "{\"files\":[],\"files\":[]}",
                body(List.of(file("file","hello"),file("file/child","world")))))
            assertEquals(400,assertThrows(AnalysisException.class, () -> SnapshotValidator.parse(
                    payload.getBytes(java.nio.charset.StandardCharsets.UTF_8))).status);
    }

    @Test void strictConsentAndExplanationInput() throws Exception {
        String valid = "{\"kind\":\"FILE\",\"facts\":[\"USES\"],\"consent\":true}";
        for (var payload : List.of(valid.replace("true","\"true\""),
                valid.replace("\"USES\"","\"USES\",\"USES\""),valid.replace("\"FILE\"","{}"),
                valid.replace("\"USES\"","[\"USES\"]"),valid.replace("\"USES\"","\"CHANGES\""),
                valid.replace("true","true,\"consent\":true"),valid+"{}")) {
            var req = HttpRequest.newBuilder(endpoint.resolve("/api/explain"))
                    .header("Content-Type","application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(payload)).build();
            var reply = client.send(req,HttpResponse.BodyHandlers.ofString());
            assertEquals(400,reply.statusCode());
            assertEquals("DENY",reply.headers().firstValue("X-Frame-Options").orElseThrow());
            assertTrue(reply.headers().firstValue("Access-Control-Allow-Origin").isEmpty());
        }
        for (var file : List.of(file("app.env.backup","text"),file("file","AQ." + "x".repeat(33))))
            assertThrows(AnalysisException.class,()-> SnapshotValidator.parse(body(List.of(file)).getBytes()));
    }

    @Test void restrictsOriginsAndForwardingBeforeProcessing() throws Exception {
        for (var endpointPath : List.of("/api/analyze","/api/explain")) {
            for (var header : List.of("Origin","X-Forwarded-For","Forwarded")) {
                var req = HttpRequest.newBuilder(endpoint.resolve(endpointPath))
                        .header(header,"https://untrusted.invalid").header("Content-Type","application/json")
                        .POST(HttpRequest.BodyPublishers.ofString("privateMarker")).build();
                var reply = client.send(req,HttpResponse.BodyHandlers.ofString());
                assertEquals(403,reply.statusCode());
                assertFalse(reply.body().contains("privateMarker"));
                assertEquals("no-store",reply.headers().firstValue("Cache-Control").orElseThrow());
            }
        }
    }

    @Test void busyParserAndDeadline() throws Exception {
        var service=new AnalysisService();
        var release=new CountDownLatch(1);
        try {
            var timeout=assertThrows(AnalysisException.class,()->service.withinBudget(()->{
                while(release.getCount()!=0) {
                    try { release.await(); } catch (InterruptedException ignored) { /* emulate a slow parser */ }
                }
                return 1;
            },100));
            assertEquals(504,timeout.status);
            assertEquals(429,assertThrows(AnalysisException.class,()->service.withinBudget(()->1,500)).status);
        } finally {release.countDown();}
    }
}
