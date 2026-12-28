package com.branchlens.api;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.io.IOException;

@RestController
@RequestMapping("/api")
public class AnalysisController {
    private final AnalysisService service;
    public record ErrorBody(String code, String message) {}

    public AnalysisController(AnalysisService service) { this.service = service; }

    @PostMapping(value="/analyze", produces=MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<?> analyze(HttpServletRequest request) {
        try {
            if (request.getContentLengthLong() > SnapshotValidator.MAX_BODY) throw AnalysisException.tooLarge();
            byte[] body = request.getInputStream().readNBytes(SnapshotValidator.MAX_BODY + 1);
            return reply(200, service.analyze(SnapshotValidator.parse(body)));
        } catch (AnalysisException e) {
            return reply(e.status, new ErrorBody(e.code, e.getMessage()));
        } catch (IOException e) {
            return reply(400, new ErrorBody("READ_ERROR","The request could not be read."));
        } catch (RuntimeException e) {
            return reply(500, new ErrorBody("ANALYSIS_ERROR","Unable to analyze this selection. Try fewer files."));
        }
    }

    private ResponseEntity<?> reply(int status,Object body) {
        return ResponseEntity.status(status).header("Cache-Control","no-store").body(body);
    }
}
