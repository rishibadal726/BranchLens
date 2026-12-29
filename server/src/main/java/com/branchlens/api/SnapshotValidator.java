package com.branchlens.api;

import com.branchlens.model.Snapshot;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.core.JacksonException;
import tools.jackson.core.StreamReadFeature;

import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Pattern;

final class SnapshotValidator {
    static final int MAX_FILES = 128;
    static final int MAX_SOURCE = 2 * 1024 * 1024;
    static final int MAX_BODY = 4 * 1024 * 1024;
    private static final JsonMapper JSON = JsonMapper.builder(tools.jackson.core.json.JsonFactory.builder()
            .streamReadConstraints(tools.jackson.core.StreamReadConstraints.builder()
                    .maxNestingDepth(5).maxTokenCount(2048).maxNameLength(64).maxNumberLength(32).build())
            .build())
            .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS).build();
    private static final Set<String> EXCLUDED = Set.of(".git",".hg",".svn","node_modules","target","dist",
            "build","out",".venv","venv","vendor","__pycache__",".next","generated","coverage",
            ".gradle",".idea",".ssh",".aws",".gnupg","bower_components",".cache","__generated__", "deps", "third_party", ".tox",
            ".nuxt", ".output", ".yarn", ".pnpm-store", ".mypy_cache", "site-packages", ".terraform",
            ".kube", ".docker", ".config", ".secrets", ".credentials", "obj", "pods", ".pnpm", ".turbo", ".parcel-cache", ".pytest_cache", "htmlcov", "deriveddata", ".mvn-cache");
    private static final Pattern BLOCKED = Pattern.compile(
            "(?i)(.*\\.env\\..*|\\.env(\\..*)?|.*\\.env|\\.npmrc|\\.pypirc|\\.netrc|\\.git-credentials|id_(rsa|dsa|ecdsa|ed25519).*"
            + "|(secrets?|credentials?|passwords?|tokens?|service.account)([._-].*)?|.*\\.min\\.(js|css)|.*\\.generated\\..*"
            + "|.*[._-](?:secrets?|credentials?|passwords?|tokens?)(?:[._-].*)?|.*\\.tfstate(?:\\..*)?|\\.envrc|\\.authinfo|\\.htpasswd"
            + "|.*firebase-adminsdk.*\\.json|.*service[-_]?account.*\\.json|\\.ds_store|\\.htaccess|\\.yarnrc.*|.*\\.(kdbx|gpg|p8|p7b|cer|mobileprovision|dmg|iso|parquet|npz|npy|pt|onnx|safetensors|dylib|tsbuildinfo|bundle\\.js)|package-lock\\.json|yarn\\.lock|pnpm-lock\\.yaml|.*\\.g\\.(cs|dart)|.*\\.pb\\.go|.*\\.(7z|rar|tar|zst|bmp|tiff?|avif|flac|avi|mkv|webm|o|a|whl|pyz|apk)"
            + "|.*\\.(pem|key|p12|pfx|jks|der|keystore|crt|zip|gz|tgz|xz|bz2|jar|class|war|exe|bin|dll|so|dylib|wasm|pyc|woff2?|ttf|eot|otf|png|jpe?g|gif|webp|ico|pdf|mp[34]|mov|wav|sqlite|db|map))");
    private static final Pattern GENERATED = Pattern.compile(
            "(?i)@generated\\b|code generated\\b.*do not edit|auto[- ]generated.*do not edit");
    private static final Pattern SECRET = Pattern.compile(
            "AQ\\.[\\w-]{20,}|-----BEGIN [ A-Z0-9]*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{30,}|(?:AKIA|ASIA)[0-9A-Z]{16}"
            + "|AIza[\\w-]{35}|sk-(?:proj-|ant-)?[\\w-]{24,}|xox[baprs]-[\\w-]{12,}"
            + "|(?i:bearer[ \\t]+[\\w.-]{16,}|[a-z]{2,12}://[^\\s/:@]{1,80}:[^\\s/@]{1,128}@"
            + "|\\b(?:[a-z0-9_-]{1,40}[_-])?(?:api[_-]?key|access[_-]?token|password|client[_-]?secret|private[_-]?key)\\b[\"']?[ \\t]{0,16}[:=][ \\t]{0,16}[\"']?[\\w+./=-]{8,})");

    static Snapshot parse(byte[] bytes) {
        if (bytes.length > MAX_BODY) throw AnalysisException.tooLarge();
        try {
            var decoded = StandardCharsets.UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(bytes));
            JsonNode root = JSON.readTree(decoded.toString());
            checkObject(root, Set.of("repository","revision","files"));
            String repo = string(root, "repository");
            String sha = string(root, "revision");
            if (!repo.matches("[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?/(?!\\.{1,2}$)[a-zA-Z0-9_.-]{1,100}")
                    || !sha.matches("[a-f0-9]{40}")) throw AnalysisException.invalid();
            var input = root.path("files");
            if (!input.isArray() || input.isEmpty()) throw AnalysisException.invalid();
            if (input.size() > MAX_FILES) throw AnalysisException.tooLarge();
            var seen = new HashSet<String>();
            var files = new ArrayList<Snapshot.File>();
            int total = 0;
            for (var item : input) {
                checkObject(item, Set.of("path","text","mode"));
                String path = string(item, "path");
                String mode = string(item, "mode");
                String text = string(item, "text");
                if (text.length() > 65536) throw AnalysisException.tooLarge();
                if (!seen.add(path) || !safePath(path) || !Set.of("100644","100755").contains(mode)
                        || !StandardCharsets.UTF_8.newEncoder().canEncode(text)
                        || text.chars().anyMatch(c -> c >= 127 && c <= 159 || c < 32 && c != 9 && c != 10 && c != 13 && c != 12)
                        || GENERATED.matcher(text.substring(0,Math.min(512,text.length()))).find()
                        || SECRET.matcher(text).find() || text.startsWith("version https://git-lfs.github.com/spec/"))
                    throw AnalysisException.invalid();
                int size = text.getBytes(StandardCharsets.UTF_8).length;
                total += size;
                if (size > 65536 || total > MAX_SOURCE) throw AnalysisException.tooLarge();
                files.add(new Snapshot.File(path, text, mode));
            }
            for (String path : seen) {
                for (int i=path.indexOf('/'); i>=0; i=path.indexOf('/', i+1))
                    if (seen.contains(path.substring(0,i))) throw AnalysisException.invalid();
            }
            return new Snapshot(repo,sha,List.copyOf(files));
        } catch (JacksonException | java.nio.charset.CharacterCodingException ex) {
            throw AnalysisException.invalid();
        }
    }

    private static void checkObject(JsonNode node, Set<String> allowed) {
        if (node == null || !node.isObject() || !allowed.equals(node.propertyNames())) throw AnalysisException.invalid();
    }

    private static String string(JsonNode node, String key) {
        if (!node.path(key).isString()) throw AnalysisException.invalid();
        return node.get(key).stringValue();
    }

    private static boolean safePath(String path) {
        if (path.length() > 512 || SECRET.matcher(path).find() || path.indexOf('\\')>=0 || path.contains(":")
                || path.matches(".*(?:%[0-9a-fA-F]{2}|[\\u202a-\\u202e\\u2066-\\u2069]).*")
                || path.chars().anyMatch(Character::isISOControl) || !StandardCharsets.UTF_8.newEncoder().canEncode(path)) return false;
        String[] parts = path.split("/",-1);
        if (parts.length > 40) return false;
        for (String part : parts) {
            if (part.endsWith(".") || part.equals("__proto__") || part.isBlank() || part.equals(".") || part.equals("..") || !part.equals(part.strip())
                    || EXCLUDED.contains(part.toLowerCase(Locale.ROOT)) || BLOCKED.matcher(part).matches()) return false;
        }
        return true;
    }
}
