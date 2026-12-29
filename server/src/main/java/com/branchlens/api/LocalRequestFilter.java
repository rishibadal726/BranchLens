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

/** No client IP identity is inferred from proxy headers. Use an instance-wide budget. */
@Component
@Order(1)
final class LocalRequestFilter extends OncePerRequestFilter {
    static final String VISITOR = LocalRequestFilter.class.getName() + ".visitor";
    private final GeminiAccess access;

    LocalRequestFilter(GeminiAccess access) { this.access = access; }

    private final Semaphore uploads = new Semaphore(1);
    private final Semaphore explanations = new Semaphore(2);
    private final Window analysisBudget = new Window(Hosting.ENABLED ? 8 : 30);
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
        res.setHeader("X-Frame-Options","DENY");
        res.setHeader("Permissions-Policy","camera=(), microphone=(), geolocation=(), payment=(), usb=()");
        res.setHeader("Cross-Origin-Resource-Policy","same-origin");
        res.setHeader("Cross-Origin-Opener-Policy","same-origin");
        if (Hosting.ENABLED) res.setHeader("Strict-Transport-Security","max-age=31536000");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; "
                + "object-src 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
                + "connect-src 'self' https://api.github.com https://raw.githubusercontent.com");
        String path = req.getServletPath();
        if (req.getHeader("Transfer-Encoding") != null && Hosting.ENABLED) {
            reject(res,400,"INVALID_REQUEST","Send a bounded request.");
            return;
        }
        boolean read = "GET".equals(req.getMethod()) || "HEAD".equals(req.getMethod());
        if (read && "/api/health".equals(path) && path.equals(req.getRequestURI())) {
            res.setHeader("Cache-Control","no-store");
            res.setContentType("application/json");
            if (Hosting.RELEASE && !Hosting.ready) res.setStatus(503);
            res.getWriter().write(Hosting.ENABLED && !Hosting.ready ? "{\"status\":\"locked\"}" : "{\"status\":\"ok\"}");
            return;
        }
        if (Hosting.ENABLED) {
            res.setHeader("Cache-Control","no-store");
            if (!Hosting.permitted(Hosting.HOST, single(req,"Host"), single(req,"X-Forwarded-Proto"),
                    single(req,"Origin"), read) || "cross-site".equals(req.getHeader("Sec-Fetch-Site")) && !read) {
                reject(res,403,"ORIGIN","Open BranchLens at its HTTPS address.");
                return;
            }
            if (!read && !"/api/analyze".equals(path)) {
                var visitor = "/api/explain".equals(path) && "POST".equals(req.getMethod())
                        && "same-origin".equals(single(req,"Sec-Fetch-Site"))
                        ? access.visitor(req) : java.util.Optional.<String>empty();
                if (visitor.isEmpty()) {
                    reject(res,403,"DISABLED","This endpoint is disabled.");
                    return;
                }
                req.setAttribute(VISITOR, visitor.get());
            }
            if (!Hosting.ready) {
                res.setHeader("Retry-After","15");
                reject(res,503,"LOCKED","BranchLens is waiting for its safety checks. Please try again later.");
                return;
            }
            if (!read && req.getContentLengthLong() <= 0) {
                reject(res,411,"LENGTH","A known request length is required.");
                return;
            }
        }
        if (read && "/api/features".equals(path) && path.equals(req.getRequestURI())
                && req.getQueryString() == null) {
            res.setHeader("Cache-Control","no-store");
            res.setContentType("application/json");
            res.getWriter().write("{\"gemini\":" + access.visitor(req).isPresent() + "}");
            return;
        }
        if (!path.startsWith("/api/") && ("GET".equals(req.getMethod()) || "HEAD".equals(req.getMethod()))) {
            chain.doFilter(req,res);
            return;
        }
        res.setHeader("Cache-Control", "no-store");
        String host = req.getHeader("Host");
        String origin = req.getHeader("Origin");
        if (!Hosting.ENABLED && (!"127.0.0.1".equals(req.getRemoteAddr()) || !"127.0.0.1".equals(req.getLocalAddr())
                || host == null || !host.matches("(127\\.0\\.0\\.1|localhost)(:[0-9]{1,5})?")
                || (origin != null && !origin.equals("http://" + host))
                || "cross-site".equals(req.getHeader("Sec-Fetch-Site"))
                || Collections.list(req.getHeaderNames()).stream().anyMatch(h ->
                    h.equalsIgnoreCase("Forwarded") || h.regionMatches(true,0,"X-Forwarded-",0,12)))) {
            reject(res,403,"LOCAL_ONLY","Open BranchLens directly on localhost.");
            return;
        }
        if (!Set.of("/api/analyze","/api/explain").contains(path) || !"POST".equals(req.getMethod())
                || req.getQueryString() != null || !path.equals(req.getRequestURI())) {
            reject(res,400,"INVALID_REQUEST","Use the JSON endpoint.");
            return;
        }
        if (single(req,"Content-Type") == null || !req.getContentType().split(";",2)[0].trim().equalsIgnoreCase("application/json")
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

    private static String single(HttpServletRequest req, String name) {
        var values = Collections.list(req.getHeaders(name));
        return values.size() == 1 ? values.getFirst() : null;
    }

    private static void reject(HttpServletResponse res,int status,String code,String message) throws IOException {
        res.setStatus(status);
        res.setContentType("application/json");
        res.getWriter().write("{\"code\":\""+code+"\",\"message\":\""+message+"\"}");
    }
}
