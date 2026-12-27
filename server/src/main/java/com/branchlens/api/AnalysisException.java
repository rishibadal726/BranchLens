package com.branchlens.api;

public final class AnalysisException extends RuntimeException {
    public final int status;
    public final String code;

    public AnalysisException(int status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    static AnalysisException invalid() {
        return new AnalysisException(400, "INVALID_SNAPSHOT", "Check the repository, commit, unique regular file paths and UTF-8 text.");
    }

    static AnalysisException tooLarge() {
        return new AnalysisException(413, "TOO_LARGE", "Select up to 128 files, 64 KiB each, 2 MiB total and 4 MiB of JSON.");
    }
}
