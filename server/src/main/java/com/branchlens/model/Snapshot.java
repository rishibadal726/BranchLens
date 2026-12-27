package com.branchlens.model;

import java.util.List;

public record Snapshot(String repository, String revision, List<File> files) {
    public record File(String path, String text, String mode) {}
}
