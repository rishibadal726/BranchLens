package com.branchlens.api;

import java.util.*;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static com.branchlens.api.AnalysisApiTest.*;

class CapacityTest {
    private final AnalysisService service = new AnalysisService();

    static List<Map<String,String>> ring(int count,int bytes) {
        var files=new ArrayList<Map<String,String>>();
        for(int i=0;i<count;i++) {
            String text="import './f"+((i+1)%count)+".js'\nexport function run"+i+"() {}\n//";
            files.add(file("src/f"+i+".js", text+"a".repeat(bytes-text.length())));
        }
        return files;
    }

    @Test void completeRingAtByteAndFileLimit() {
        var bytes=body(ring(128,16384)).getBytes(java.nio.charset.StandardCharsets.UTF_8);
        var result=service.analyze(SnapshotValidator.parse(bytes));
        assertEquals(128,result.graph().coverage().size());
        assertEquals(128,result.cycles().getFirst().size());
        var routes=result.routes().get("module:src/f0.js");
        assertEquals(127,routes.uses().get("module:src/f127.js").distance());
        assertEquals(1,routes.usedBy().get("module:src/f127.js").distance());
        assertFalse(result.partial());
    }

    @Test void rejectsUnsafeNamesAndOverBudgetSelections() {
        for(String path:List.of("third_party/a.ts","x/.docker/config.json","my-credentials.json",
                "package-lock.json","archive.7z","key.tfstate","pkg/site-packages/app.py","app.g.dart")){
            var error=assertThrows(AnalysisException.class,()-> SnapshotValidator.parse(body(List.of(file(path,"text"))).getBytes()));
            assertEquals(400,error.status);
        }
        for(var files:List.of(ring(129,100),ring(128,16385))) {
            assertEquals(413,assertThrows(AnalysisException.class,
                    ()->SnapshotValidator.parse(body(files).getBytes())).status);
        }
    }

    @Test void resolvesJavaAcrossSeparatedGroups() {
        var files=ring(60,100);
        files.addFirst(file("api/Order.java","package api; import db.Store; public class Order { Store store; }"));
        files.add(file("db/Store.java","package db; public class Store {}"));
        var result=service.analyze(SnapshotValidator.parse(body(files).getBytes()));
        assertEquals(1,result.routes().get("class:db.Store").usedBy().get("class:api.Order").distance());
        assertTrue(result.summary().items().get("db/").contains("api/Order.java"));
    }

    // Optional, reproducible warmed measurements without timing-sensitive assertions.
    public static void main(String[] args) {
        var mapper=new JsonMapper();
        var service=new AnalysisService();
        for (int n:List.of(20, 64, 128)) {
            byte[] request=body(ring(n,16384)).getBytes();
            long[] samples = new long[5];
            int responseBytes=0;
            for (int i=-2;i<samples.length;i++) {
                long start=System.nanoTime();
                var result=service.analyze(SnapshotValidator.parse(request));
                responseBytes=mapper.writeValueAsBytes(result).length;
                if(i>=0) samples[i]=(System.nanoTime()-start)/1_000_000;
            }
            Arrays.sort(samples);
            System.out.printf("%d files / %d KiB source, median %d ms, range %d–%d ms, response %d bytes%n",
                    n,n*16,samples[2],samples[0],samples[4],responseBytes);
        }
    }
}
