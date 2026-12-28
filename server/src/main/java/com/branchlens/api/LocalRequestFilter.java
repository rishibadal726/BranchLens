package com.branchlens.api;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Collections;
import java.util.Set;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;

/** Local app only. Do not trust forwarded addresses or expose a shared key behind a proxy. */
@Component
@Order(1)
final class LocalRequestFilter extends OncePerRequestFilter {
    private final Semaphore uploads = new Semaphore(1);
    private final Semaphore explanations = new Semaphore(2);
    private final Window analysisBudget = new Window(30);
    private final Window explanationBudget = new Window(20);

    static final class Window {
        private final int limit;
        private long start = System.nanoTime();
        private int count;

        Window(int limit) { this.limit = limit; }

        synchronized boolean take() {
            long now = System.nanoTime();
            if (now - start >= TimeUnit.MINUTES.toNanos(1)) {
                start = now;
                count = 0;
            }
            if (count >= limit) return false;
            count++;
            return true;
        }
    }

    @Override protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; "
                + "object-src 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
                + "connect-src 'self' https://api.github.com https://raw.githubusercontent.com");
        String path = req.getServletPath();
        if (!path.startsWith("/api/") && ("GET".equals(req.getMethod()) || "HEAD".equals(req.getMethod()))) {
            chain.doFilter(req,res);
            return;
        }
        res.setHeader("Cache-Control", "no-store");
        String host = req.getHeader("Host");
        String origin = req.getHeader("Origin");
        if (!"127.0.0.1".equals(req.getRemoteAddr()) || !"127.0.0.1".equals(req.getLocalAddr())
                || host == null || !host.matches("(127\\.0\\.0\\.1|localhost)(:[0-9]{1,5})?")
                || (origin != null && !origin.equals("http://" + host))
                || "cross-site".equals(req.getHeader("Sec-Fetch-Site"))
                || Collections.list(req.getHeaderNames()).stream().anyMatch(h ->
                    h.equalsIgnoreCase("Forwarded") || h.regionMatches(true,0,"X-Forwarded-",0,12))) {
            reject(res,403,"LOCAL_ONLY","Open BranchLens directly on localhost.");
            return;
        }
        if (!Set.of("/api/analyze","/api/explain").contains(path) || !"POST".equals(req.getMethod())
                || req.getQueryString() != null || !path.equals(req.getRequestURI())) {
            reject(res,400,"INVALID_REQUEST","Use the local JSON endpoint.");
            return;
        }
        if (req.getContentType() == null || !req.getContentType().split(";",2)[0].trim().equalsIgnoreCase("application/json")
                || req.getHeader("Content-Encoding") != null) {
            reject(res,415,"CONTENT_TYPE","Send uncompressed application/json.");
            return;
        }
        boolean analysis = path.equals("/api/analyze");
        var gate = analysis ? uploads : explanations;
        var budget = analysis ? analysisBudget : explanationBudget;
        if (!budget.take()) {
            res.setHeader("Retry-After","60");
            reject(res,429,"BUSY","Request limit reached. Try again in a minute.");
            return;
        }
        if (!gate.tryAcquire()) {
            res.setHeader("Retry-After","1");
            reject(res,429,"BUSY","Another request is running. Try again shortly.");
            return;
        }
        try {
            chain.doFilter(req,res);
        } finally {
            gate.release();
        }
    }

    private static void reject(HttpServletResponse res,int status,String code,String message) throws IOException {
        res.setStatus(status);
        res.setContentType("application/json");
        res.getWriter().write("{\"code\":\""+code+"\",\"message\":\""+message+"\"}");
    }
}
