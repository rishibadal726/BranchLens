package com.branchlens.api;

import com.branchlens.model.AnalysisResult;
import com.branchlens.model.Snapshot;
import org.springframework.stereotype.Service;
import java.util.concurrent.*;

@Service
public class AnalysisService {
    // Render Free shares 0.1 CPU. Linux also enforces a separate 5 CPU-second hard limit.
    private static final int SECONDS = Hosting.ENABLED ? 40 : 10;
    private final Semaphore slot = new Semaphore(1);

    public AnalysisResult analyze(Snapshot request) {
        return withinBudget(() -> ParserProcess.analyze(request), SECONDS * 1000L);
    }

    // Keep the permit until the child has been reaped, even if the caller times out.
    <T> T withinBudget(Callable<T> work, long milliseconds) {
        if (!slot.tryAcquire()) throw new AnalysisException(429,"BUSY","Another analysis is running. Try again shortly.");
        var task = new FutureTask<>(work);
        Thread.ofPlatform().daemon().name("branchlens-analysis").start(() -> {
            try { task.run(); }
            finally { slot.release(); }
        });
        try {
            return task.get(milliseconds, TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            task.cancel(true);
            throw new AnalysisException(504,"TIMEOUT","Analysis exceeded " + SECONDS + " seconds. Select fewer files.");
        } catch (InterruptedException e) {
            task.cancel(true);
            Thread.currentThread().interrupt();
            throw new AnalysisException(503,"INTERRUPTED","Analysis was interrupted.");
        } catch (ExecutionException e) {
            if (e.getCause() instanceof AnalysisException expected) throw expected;
            throw new AnalysisException(422,"PARSE_ERROR","This selection could not be processed. Try a smaller subset.");
        }
    }

}
