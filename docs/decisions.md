# BranchLens design decisions

## Goal 2 — A common graph with language-specific evidence

The first public release should accept projects in any language. File structure is the baseline. The engine is ordinary Java 21 and does not depend on Spring controllers, HTTP or GitHub. The Spring application and standalone checkout demo have separate entry points.

### From snapshot to graph

1. `RepositoryAnalyzer.analyze(name, snapshot)` takes a map of relative path labels to text. It sorts paths, indexes folders and files, and records a language from a bounded extension and filename table. Unknown extensions stay visible. Excluded folders, suspicious paths, common secret filenames, missing text and NUL-bearing files receive skipped entries.
2. `ManifestAnalyzer` examines the snapshot after indexing the folders. SnakeYAML composes syntax nodes without constructing user objects. It reads service names, list or map forms of `depends_on`, simple directory build contexts and PostgreSQL image names. npm manifests are checked as JSON. Selected npm declarations and build filenames provide technology evidence. No images, external manifests, packages or build steps are loaded.
3. A `LanguageAnalyzer` selects languages via `supports` and contributes nodes, links and diagnostics for a read-only subset of the snapshot. The first registered analyzer accepting the language handles it. To extend the registry, add detection, implement that interface, register the analyzer and test both confirmed and ambiguous examples.
4. `RepositoryGraph` separates repositories, folders, files, modules, classes and services. IDs include their namespace. Each link records its source, target, basis, relation, path and line. Line 0 means the path itself is evidence. The builder checks endpoint existence and deduplicates evidence records.

| Basis | Example | Traversed as a dependency |
| --- | --- | --- |
| STRUCTURAL | Folder contains a file, file defines a class, service names a build context | No |
| DECLARED | Compose service lists another in depends_on | Yes |
| INFERRED | A source reference or import resolves to a local candidate | Yes |

Coverage is per path. `ANALYZED` means a specialized pass ran successfully, not that all references resolved. `MANIFEST` indicates manifest analysis. `STRUCTURE_ONLY` includes unsupported languages. `SKIPPED` reports exclusions and parse failures. A file can still be present in the tree when its syntax fails. Issues separate skipped paths, unresolved references (including external libraries), ambiguity and unsupported constructs.

### Resolution limits

- The existing JavaParser API remains usable through `JavaAnalyzer.analyze`. The graph adapter uses the same pass. Package-qualified names, explicit imports and same-package types are supported. Duplicate types, conflicting imports and shadowing member types are handled conservatively. Nested declarations, wildcard-only imports, method-call targets, local variable types and full compiler semantics are outside coverage. Up to five distinct evidence entries are kept per type pair.
- Tree-sitter parses syntax locally using bundled native grammars. JavaScript and TypeScript use unique relative filenames or index candidates. Bare packages, path aliases, package exports, transpiler rewrites and computed imports are not resolved. CommonJS detection is syntactic and cannot prove that require is the runtime loader.
- Python uses the repository root for absolute modules and the importing package for relative ones. It checks module files and package initializers. A named from-import resolves the stated module, without inferring the origin of a re-export. There is no interpreter, custom import hook, environment search or symbol table.
- Unsupported files retain structure. Manifest detection is intentionally limited. Filenames indicate tooling, not installed versions. No cross-service runtime traffic is inferred. A missing edge may reflect unsupported syntax or incomplete input.

### Graph algorithms

`DependencyGraph` indexes outgoing and incoming dependency neighbors in sets. Breadth-first search visits each reachable vertex once, records hop count and predecessor, and excludes the starting vertex from its own impact set. Following predecessors reconstructs a shortest path. Potential change impact means reverse reachability, with direct users at one step. Iterative Tarjan uses a stack of DFS frames and a separate active-component stack. Multi-node components and single-node self-loops count as cycles. Each traversal is linear in vertices plus edges.

### Local examples and visual design

[The storefront fixture](../server/fixtures/storefront.json) defines the main snapshot and two local overlays. [StorefrontTest](../server/src/test/java/com/branchlens/analysis/StorefrontTest.java) analyzes all three, precomputes traversal results and checks [the browser data](../client/src/data/storefront.json). After deliberately editing this fixture, regenerate from `server/` with Java 21 selected.

```sh
./mvnw -DrefreshExample=true -Dtest=StorefrontTest test
./mvnw clean verify
```

This small example embeds only authored demonstration text so the browser can show exact evidence. Never use this bundling step for user source. The commit diagram is an illustration of the local history. File counts and line differences are calculated from the actual fixture snapshots. The example layout places the three known services in mockup order. Live repositories use a separate data path and graph layout.

The homepage uses an original SVG, local Inter and Instrument Serif fonts and the supplied ivory, pine, sage, charcoal and gray palette. React Flow powers both graphs. The workspace stacks panels on small screens. The demo and live sessions have distinct hash routes. The external GitHub navigation link opens GitHub’s homepage only when selected.

### Foundation retained

Vite binds to 127.0.0.1 on port 5173. Its development proxy preserves the /api path to Spring Web MVC on port 8080. Goal 3 registers the analysis controller. Maven Wrapper 3.9.11, Java 21, Spring Boot 4.2.1, JavaParser 3.27.1, JUnit 5.13.4 and the npm lockfile keep builds reproducible. Git and Docker ignore local tools, generated output and common secret files.

## Goal 3 — Local full-stack analysis

### Data flow and trust boundary

1. [The browser](../client/src/api/github.ts) accepts a GitHub project URL or `github.com/owner/name` shorthand. It rejects credentials, other hosts, ports, query strings, extra paths and fragments. Requests go to fixed public GitHub REST paths with credentials omitted, no redirects and no cache. The browser verifies the public name, reads branches in pages of 100 and resolves an exact commit and its tree. The Git commit request avoids downloading patches during preview. Current repository description and language byte counts can differ from the selected commit.
2. [Preview](../client/src/components/Preview.tsx) shows a suggested, editable selection with exclusions and sizes. Truncated trees and mismatched identifiers stop import. After confirmation the browser reads pinned files and checks object IDs, byte lengths and UTF-8 text. Goal 3.1 describes the two download paths below. A failed file gets a reason. On rate limit, remaining blob requests stop. Readable files can still form a partial snapshot. Empty selections never reach the API.
3. The browser posts text to the same origin. Vite proxies it during development. For local use Maven can bundle an existing client build into the JAR. Spring binds to loopback and never fetches a supplied URL or writes a checkout. The server validates metadata and treats the claimed revision as caller-supplied. GitHub provenance is checked by the browser. A direct API caller can claim a different origin.
4. The server passes only relative path labels and text to the existing Java engine. Parsing uses static analysis. Goal 4 runs this engine in a dedicated subprocess. Repository installers, builds, tests and annotation processors never run. No database, server-side snapshot cache or source logging was added. The browser retains the selection in memory to show source references. Leaving live mode or refreshing drops that session.

### POST /api/analyze

Send uncompressed UTF-8 `application/json`. The following is a synthetic input example.

```json
{
  "repository": "sample/project",
  "revision": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "files": [
    {"path": "src/A.java", "mode": "100644", "text": "class A { B value; }"},
    {"path": "src/B.java", "mode": "100644", "text": "class B {}"}
  ]
}
```

All fields are required. Duplicate keys and extra fields are rejected. The revision is 40 lowercase hexadecimal digits. Paths must be unique and relative with at most 512 characters and 40 segments. Only regular modes `100644` and `100755` are allowed. Executable permission carries no execution behavior. The browser and server screen common credential filenames and markers, generated and vendor paths, binary content and Git LFS pointers. Git modes exclude symlinks and submodules. These are best-effort filters. Review the selection before submitting.

[Validation](../server/src/main/java/com/branchlens/api/SnapshotValidator.java) enforces 1–128 files, 64 KiB per file, 2 MiB total text and 4 MiB for the whole JSON body including escaping. The body read is bounded even without a Content-Length header. [AnalysisService](../server/src/main/java/com/branchlens/api/AnalysisService.java) allows one job and waits up to 10 seconds. Additional result limits are 1,024 nodes, 5,000 links, 3,000 issues and 40,000 combined traversal visits. These checks bound returned graphs. The Goal 4 worker adds a separate memory budget and hard termination. A timed-out job retains its slot until its worker exits.

A successful HTTP 200 response uses [AnalysisResult](../server/src/main/java/com/branchlens/model/AnalysisResult.java).

| Field | Meaning |
| --- | --- |
| `repository`, `revision` | Snapshot identity, checked against the preview before display |
| `graph` | Nodes, evidence links, technologies, issues and coverage keyed by path |
| `routes[id].uses`, `routes[id].usedBy` | Reachable IDs with BFS distance and predecessor for reconstructing shortest paths and potential impact |
| `cycles` | Groups from Tarjan's strongly connected components, including self-cycles |
| `summary` | Repository and architecture descriptions, optional documentation location and per-file role, possible declarations and comment location. The additive `items` map holds folder and service explanations by graph ID |
| `partial` | Issues in the submitted subset. The browser also considers excluded, unread and unselected paths. Check per-file coverage for unsupported languages. |

Responses carry `Cache-Control: no-store`. [The controller](../server/src/main/java/com/branchlens/api/AnalysisController.java) returns errors such as `{"code":"BUSY","message":"Another analysis is running. Try again shortly."}` without request text or stack traces. Statuses include 400 invalid snapshot, 413 size or graph limit, 415 media type or encoding, 422 analysis failure, 429 busy, 503 interrupted, 504 deadline and 500 unexpected failure. An individual syntax error can instead produce HTTP 200 with a skipped file.

### Interpreting the workspace

- [Summaries](../server/src/main/java/com/branchlens/analysis/Summaries.java) use the selected tree, technology markers and evidence links. The browser quotes a short documentation or comment excerpt using its location. Declarations use bounded line patterns and filename roles are hints. Documentation may be stale. The details panel aggregates selected folder contents, crossing relationships and potential impact. Unselected files have path information only.
- Architecture prioritizes Compose services, then resolved code relationships, then a structural tree. Six children or components are shown per page. The dependency graph starts with up to 18 nodes and can show a selected shortest path. Both views keep structural membership separate from dependency traversal.
- [Comparisons](../client/src/pages/LiveBranches.tsx) use two pinned revisions and GitHub's three-dot comparison. Changes run from their common ancestor to the comparison tip. Only returned parents create lines in the diagram, which shows up to ten commits. Additional pages, absent file lists, the 300-file boundary and short commit lists trigger incomplete-result messaging. Counts cover returned files. Missing or filtered patches have no fabricated diff. Import and configuration line changes are hints. Potential impact uses the labeled analyzed snapshot, which may differ from the compared tips.
- [JSON export](../client/src/api/report.ts) explicitly selects repository, revision, language counts, graph metadata, paths, identifiers, evidence locations, coverage, cycles and issue categories. It omits file bodies, documentation, comments, patch text and free-form issue details. Names and paths are still visible. Share links contain only `#share?repo=owner%2Fname&rev=<sha>`. Opening one validates the fragment locally, asks before contacting GitHub and repeats public repository, commit and selection checks.

## Goal 3.1 — Capacity and explanations

### Selecting and reading a repository

**Select all** includes every eligible path at this revision across result pages and search filters. The folder picker adds or removes an entire subtree and leaves unrelated choices alone. Its first 200 matches can be narrowed with search. Individual checkboxes remain independent. **Select top matches** replaces the selection with a suggestion that fits count and byte budgets, prioritizing root documentation, manifests and source. The preview identifies oversize selections before downloading bodies.

We investigated [GitHub's commit-specific archives](https://docs.github.com/en/repositories/working-with-files/using-files/downloading-source-code-archives). A ZIP probe for octocat/Hello-World at `7fd1a60b01f91b314f59955a4e4d4e80d8edf11d` returned HTTP 200 from codeload, but its access-control header authorized only `https://render.githubusercontent.com`. A loopback browser could read the same revision's raw README. Using the archive would also transfer excluded contents and require decompression limits. We kept downloads in the browser. No archive extraction, additional server fetches or proxy services were added.

- For up to 12 selected files, use sequential REST blobs with SHA and size checks. Over 12, fetch up to four raw files concurrently from `raw.githubusercontent.com` using the verified public name, full commit and separately encoded path segments. The threshold keeps the existing small-selection flow available. Raw reads reduce REST quota use, but still need an HTTP request per distinct file body.
- Read raw bytes into a buffer sized by the pinned tree entry. Cancel on overflow. Match the length and the Git blob ID using the browser's built-in digest over Git's blob header and bytes. Reject mismatches, decoding failures, credential markers and common generated headers. Group identical blob IDs and sizes to reuse a download. Reject redirects and omit credentials. Both paths honor cancellation and use per-request timeouts.
- A rate limit stops subsequent groups. The active group can finish. Report unread files separately, with retry guidance when the browser can read the response headers. Partial analysis uses the remaining validated files. If every file fails, no analysis request is sent.
- Submit one bounded snapshot after reading the groups. The server builds one repository index and computes graph links, BFS routes, cycles and summaries once. An import can reference a file in the first or last group. Unread and unselected paths cannot supply dependency evidence.
- The 4 MiB request limit applies to encoded JSON, including escaping. Tomcat can [discard up to 5 MiB of rejected request data](https://tomcat.apache.org/tomcat-11.0-doc/config/http.html) so a client just above the limit can receive the structured 413 error. This does not raise the analysis budget.

### Measuring the limits

[CapacityTest](../server/src/test/java/com/branchlens/api/CapacityTest.java) generates JavaScript files of 16 KiB each, connected in a ring. Each file has one import, a function and padding. Every module can reach every other module in both directions. The run used Java 21 with a 256 MiB heap, two warmups and five measured runs per size. Times include JSON validation, static parsing, graph algorithms, summaries and JSON serialization. Network, rendering and JVM startup are excluded.

| Files | Text | Median | Range | Response bytes |
| ---: | ---: | ---: | ---: | ---: |
| 20 | 320 KiB | 24 ms | 23–25 ms | 89,811 |
| 64 | 1 MiB | 72 ms | 71–72 ms | 820,475 |
| 128 | 2 MiB | 144 ms | 143–146 ms | 3,225,717 |

At 128 modules the ring already needs 32,512 forward and reverse visits. The response grows faster than the input. We chose the largest tested point as the local ceiling and kept independent graph limits and the 10-second deadline. Dense declarations or unusually complex syntax can still exceed these budgets. These measurements describe one workload on this Mac, not a throughput guarantee. The browser test also measured a peak of four concurrent reads.

To repeat from `server/` with Java 21 selected on macOS, run the following commands. Only BranchLens test code runs.

```sh
./mvnw test-compile dependency:build-classpath -Dmdep.outputFile=target/benchmark-classpath
java -Xmx256m -cp "target/classes:target/test-classes:$(cat target/benchmark-classpath)" com.branchlens.api.CapacityTest
```

### Context and reuse

[SourceNotes](../server/src/main/java/com/branchlens/analysis/SourceNotes.java) extracts bounded declaration and behavior hints, including route annotations, JSX elements, SQL objects and simple data operations. Hints never add graph edges. [Summaries](../server/src/main/java/com/branchlens/analysis/Summaries.java) combines these with configuration, direct references, dependents and folder boundaries. It distinguishes explicit declarations from possible behavior. Unsupported files can have descriptive clues such as SQL declarations while retaining structure-only dependency coverage. README and comment excerpts resolve in memory from source locations. Text patterns can miss constructs or match strings and comments. Sparse evidence gets a short limitation.

The Java [SummaryProvider](../server/src/main/java/com/branchlens/analysis/SummaryProvider.java) receives an item kind and at most five distinct observations. The default is local and deterministic. An optional provider can be passed to the Java summary generator. Empty output or failure falls back to the local observations. Goal 3.1 used only the local provider. The original observations include names and paths and remain local in Goal 3.2.

The bundled example regenerates with the same Java summary writer used by live analysis. Both branch views use [ChangeSummary](../client/src/components/ChangeSummary.tsx) on available changed lines, counts and the selected dependency graph. It describes visible changes and potential effects. Missing patches cannot establish why code changed. No diff is sent to another service.

The active tab reuses readable files at the same repository and commit. An unchanged successful path set reuses the whole analysis, including explanations. Changing paths regenerates the graph and summaries. One comparison is retained per active result and revision pair until replaced or refreshed. Returning home or reloading discards the live session. Shared links still require confirmation and public validation.

## Goal 3.2 — Optional Gemini explanations

### Evidence and consent

The default analysis endpoint, parser, dependency graph and local summaries are unchanged. Both the storefront and live workspaces show the evidence-based explanation first. [Analysis](../client/src/components/Analysis.tsx) offers **Explain with Gemini** when it has observations beyond language, membership or incomplete coverage. A dialog describes Google's role and asks for confirmation per item. Nothing is sent to Google during import, navigation or export.

[The browser](../client/src/api/explanations.ts) derives a small set of categories from the selected component, declarations, documentation hints, configuration, dependency direction, cycles and visible edits. It keeps names in a separate lookup table. For instance, the storefront API has a build folder, a declared dependency and a dependent. Google sees placeholders such as `[uses]` and `[users]`. The browser substitutes `db` and `web` after validation and renders the paragraph as plain text. Source, comments, diff text, repository names, paths, revisions and arbitrary user messages have no field in the model request. Repository instructions cannot become prompt text. Categories can miss behavior or misinterpret a source pattern. Readers can check the evidence and switch to the original analysis.

### POST /api/explain

[ExplanationController](../server/src/main/java/com/branchlens/api/ExplanationController.java) accepts up to 2,048 bytes of JSON with exactly these fields.

```json
{"consent":true,"kind":"SERVICE","facts":["BUILD","DECLARED","USERS"]}
```

The server checks affirmative consent, a known kind and 1–16 allowlisted fact codes. Malformed or unknown fields return HTTP 400 and oversized bodies return 413. [GeminiSummaryProvider](../server/src/main/java/com/branchlens/api/GeminiSummaryProvider.java) implements the existing SummaryProvider contract and builds its own sentences from validated codes. It never forwards the local generator's prose. An HTTP 200 reply contains `status` and `text`. Only `gemini` carries generated text. For `disabled`, `quota`, `timeout`, `busy` or `unavailable`, the browser retains its existing local text. Responses specify `Cache-Control: no-store`.

The [Gemini Interactions API](https://aistudio.google.com/docs/text-generation) receives one stateless request with [storage disabled](https://aistudio.google.com/docs/interactions-overview#data-storage-retention), a fixed HTTPS destination, no redirects, no tools and a 640-token output budget. Only completed text is eligible. Unknown placeholders, malformed output, links and oversized paragraphs are rejected. Raw provider error bodies are discarded. A 12-second deadline, one concurrent generation and a one-minute cooldown after HTTP 429 limit repeated attempts. No automated retries or model changes occur.

The server reads `GEMINI_API_KEY` only with `BRANCHLENS_GEMINI_FREE_TIER=true` and uses a request header. This second variable confirms the operator checked [project billing](https://aistudio.google.com/docs/billing). A key alone cannot establish the tier. Use only a free project without billing. [Google lists Gemini 3.5 Flash-Lite](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) with free-tier input and output and may use that data for product improvement. The server cannot prevent charges if someone misrepresents a billed project as free. See [local setup](../README.md#optional-gemini-integration).

### Reuse and layout

A browser WeakMap associates up to 256 requests or results with each immutable analysis snapshot. A component ID or comparison pair identifies the selected item. A change of revision or selection produces a different analysis object. Returning to an item restores the preferred explanation. Failed requests are removed. No AI text is written to the source snapshot, share URL, JSON report or persistent storage.

**Analysis** precedes the explanation. **View source code** opens the source viewer, with comments and declaration locations in **Supporting evidence**. Live links still target the exact commit and line. Height-aware sizing keeps the desktop hero, navigation and illustration together. Desktop workspaces use the available viewport height with independent scrolling for files, expanded summaries, details and comparisons. Smaller screens retain a natural reading order and page scrolling.

## Goal 4 — Quality and safety

### Local startup and request boundaries

[The launcher](../start) builds only BranchLens. It checks a loopback port before starting, uses the macOS JDK and drops the Gemini environment names from the build environment. After packaging, it reads up to 16 KiB of a regular, user-owned, non-symlink root `.env` file. Only literal `GEMINI_API_KEY` and `BRANCHLENS_GEMINI_FREE_TIER` settings can reach the server. The launcher never evaluates shell expressions. See [startup instructions](../README.md#local-setup).

[LocalRequestFilter](../server/src/main/java/com/branchlens/api/LocalRequestFilter.java) requires local connections, loopback hosts, matching browser origins when supplied, canonical POST paths and uncompressed JSON. It rejects forwarded requests and cross-site browser requests. The packaged frontend restricts scripts to its own origin, outbound browser connections to itself and the two GitHub hosts, and disallows framing. The server uses bounded Tomcat connections and threads, a 10-second connection timeout, static error messages and no request body or access logging.

Per-process fixed one-minute windows admit 30 analysis requests and 20 explanation requests. One analysis upload and two explanation requests can be in flight. Busy or exhausted callers get HTTP 429 with a retry interval. Snapshot validation checks strict JSON, token and nesting limits, exact commit format, regular modes, path conflicts, disguised traversal, binary markers, generated files and credential patterns. Content screening can miss unusual encodings or flag harmless examples. The API validates submitted data shapes and cannot independently establish GitHub provenance. Only the browser contacts GitHub.

### Restricted analysis process

[ParserProcess](../server/src/main/java/com/branchlens/api/ParserProcess.java) creates one fresh Java 21 process per accepted snapshot. [ParserWorker](../server/src/main/java/com/branchlens/api/ParserWorker.java) runs the existing static analyzers, graph algorithms and deterministic summaries. The application invokes a fixed Java entry point with trusted classpath locations. Snapshot paths stay in JSON on stdin. Responses use a 16 MiB bounded stdout pipe. Diagnostics are discarded. The server verifies repository and revision on receipt.

The macOS sandbox denies operations by default. It allows the JVM to read its runtime, application classpath and necessary system resources, with a private scratch directory for native parser libraries. It denies network access and spawning child processes. The worker receives only a locale variable. It has a 192 MiB heap, 96 MiB metaspace cap, 16 MiB direct buffer cap, 32 MiB code cache, 512 KiB stacks and a two-processor JVM sizing hint. The parent interrupts the supervisor at 10 seconds, forcibly destroys the child, waits for exit and deletes its scratch directory before releasing the slot. The launcher refuses unsupported systems. There is no unrestricted parser fallback.

### GitHub and Gemini

The browser accepts the documented GitHub URL and the existing `github.com/owner/repo` shorthand. Requests always use fixed HTTPS origins, omit credentials and reject redirects. Checked branch names, commit identifiers, tree entries, comparison metadata and language counts keep malformed responses out of the UI. Both REST and raw downloads verify the Git blob ID against the pinned tree. Decoded JSON limits are 128 KiB for a blob, 24 MiB for a tree, 8 MiB for comparisons and 1 MiB for other metadata. Oversized responses stop cleanly. Patches above 65,536 characters are omitted. A single filtered patch list feeds both rendering and explanations. Stable priority buckets replace sorting the full tree and the preview reuses filtered lists and byte totals while downloads progress.

Gemini retains per-item consent and the fixed vocabulary described above. The server caches up to 128 successful placeholder paragraphs by exact server-authored prompt for its process lifetime. Identical observation sets can reuse wording across items. The browser restores local names. New upstream requests have a separate six-per-minute limit and a 64 KiB response ceiling. Local explanations remain available on failures. Google lists [free-tier input and output](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite). The operator must verify project billing and keep the key local.

### Public launch gate

This is a local macOS implementation. The sandbox runs under the user's identity. JVM memory settings do not cap all native allocations, and JVM processor sizing is not a CPU quota. Public hosting requires an independently restricted worker identity, enforced whole-process resource and storage limits, denied egress, and host-specific termination and cleanup tests. Recheck public input budgets, slow uploads, proxy trust, rate limiting and multi-user load on the selected host. Keep Gemini disabled on public instances until shared-key authorization and quota isolation are designed and verified. The current local request filter cannot secure a public reverse proxy. Review [measurements and verification](progress.md#goal-4--quality-and-safety) before making a launch decision.

## Goal 5 — Render hosting

[BranchLens](https://branchlens-9r3c.onrender.com/) runs in Oregon. Use **one Free Docker web service** from GitHub `main`. No second worker service, persistent storage or paid add-ons. The parser is a child process in the same container. The multi-stage image builds React once with Node 22 and compiles Java 21 with the checksum-pinned Maven Wrapper. Spring Boot serves the built UI and API together. The final image includes the expanded application classes, runtime jars, native grammars and Linux guard. The build context uses a file allowlist. No Git history, local installation or environment file is needed.

### Release controls

- Render supplies [PORT and RENDER_EXTERNAL_HOSTNAME](https://render.com/docs/environment-variables). Listen on all container interfaces in hosted mode only. Keep the [health check](https://render.com/docs/health-checks) independent of external APIs. The verification deployment returns HTTP 200 with status `locked` for health, and denies the site and uploads. Review launch logs and check actual proxy behavior before authorizing a release. In release mode health returns 503 until the worker, termination, language and hostname checks pass. The service never falls back to an unrestricted process or publishes a demo on failure.
- Require the exact generated hostname, a single HTTPS proxy protocol and matching HTTPS Origin on uploads. Do not infer identity from forwarded addresses. These checks limit cross-site browser use. A scripted client can supply headers, so a shared budget of eight attempts per minute and one active upload apply even if the client changes IP headers. The existing JSON, file, graph, socket and thread limits remain. There is no per-person fairness guarantee. A slow upload can hold the single slot until it completes or times out.
- The non-root container requests UID 10001. Render supplied group 0 for a numeric UID with no account record. The final image defines a dedicated non-login account and primary group 10001. The launcher drops capabilities before sandboxing and refuses root user or group membership. No privileged helper or group change is required. Each disposable JVM has its own enforced restrictions under that UID. The [native launcher](../deploy/worker.c) requires Landlock ABI 3+, no new privileges and a seccomp allowlist. File access is limited to runtime resources, randomness and the null device. No repository writes, network sockets, process forks or access to parent process memory are allowed. The worker receives no environment secrets. It tests denied access before parsing and dies if its parent exits. Exit 123 indicates missing or blocked Landlock, 124 a blocked seccomp load and 125 another guard failure. During the startup probe guard assertions report a line number from the matching revision of `deploy/worker.c`.
- Budget 144 MiB heap for Spring and 64 MiB for parsing. Linux additionally limits worker data to 192 MiB, virtual address space to 768 MiB, CPU to five seconds, open descriptors to 96 and file growth and core dumps to zero. Address space includes reserved mappings and is different from resident RAM. The container memory limit covers the service and worker together. The local 10-second deadline was too short under CPU throttling. Use 40 seconds of elapsed time for hosted parsing, then forcibly terminate and reap the worker. The UI checks readiness before uploading and never automatically retries a source POST.
- Keep automatic deploys off. Test each new build in locked mode with `BRANCHLENS_PUBLIC_ANALYSIS=false` and verify the 128-file check before releasing the same revision. Keep Gemini off the service entirely. Public access to a shared key would require authorization, user-specific quotas and an enforceable spending limit. Local opt-in and fallback behavior are unchanged.

[Render Free](https://render.com/docs/free) includes 750 shared instance hours per month. Check workspace usage for the [Hobby bandwidth allowance](https://render.com/docs/outbound-bandwidth) and [build minutes](https://render.com/docs/build-pipeline). Without a payment method, exhausted allowances can suspend service or prevent new builds. The filesystem is ephemeral. Restarting loses transient counters and in-flight work. The local macOS command remains `./start`.

## Goal 5.1 — Public explanations

### Release decision

Public Gemini remains disabled. Local opt-in still works. [Google's price list](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) shows free input and output for the pinned model. [The additional terms](https://ai.google.dev/gemini-api/terms) restrict availability to supported regions and professional or business use. They require paid services for clients available in the EEA, Switzerland and the UK and restrict applications directed toward or likely accessed by under-18s. The open website has no verified eligibility policy. A consent checkbox cannot establish eligibility. Do not activate this globally. No regional or age data is currently collected.

The [active quota page](https://aistudio.google.com/rate-limit) is project-specific. There is no verified production RPD, RPM or TPM for this release. Public use is capped at **zero**. A second key in the same project would share project limits. [Google rate limits](https://aistudio.google.com/docs/rate-limits) reset the daily request count at midnight Pacific. [Monthly spending controls](https://aistudio.google.com/docs/billing) do not enforce the requested daily half-quota or per-visitor limits.

[Render Free storage](https://render.com/docs/free) is ephemeral. A local file, Redis without persistence or a Java counter could lose reservations. No new service was added. One option for review is [Cloudflare D1 Free](https://developers.cloudflare.com/d1/platform/pricing/), which rejects over-limit operations. Before use it would require explicit approval, isolation to a dedicated account or database, narrowly scoped credentials, verified transactional updates under concurrent deployments, deletion and recovery policy, and testing of limits and billing. The service must refuse generation if it cannot verify a reservation. No reset on unavailable or corrupt storage. Storage alone would not address the audience restrictions.

### Enforced boundaries

- The hosted UI reads `GET /api/features` once per page when needed. It defaults to hidden on errors. Only explicit opt-in can submit `POST /api/explain`. Without authorization, the hosted filter rejects the request before reading its body. Public availability requires **both** a server-side audience policy and an atomic shared ledger. Neither is installed. No request header can install one. The existing domain, HTTPS, origin, JSON and size checks remain in force. Gemini additionally requires same-origin fetch metadata.
- The access policy must verify eligibility and supply an opaque 64-hex pseudonym. It must never accept user-provided identifiers directly. The current release ignores client IP headers for identity. Matching host, origin and protocol demonstrate expected routing, not a trustworthy visitor identifier. A future policy must verify trusted ingress, minimize identifying information and keep a stable, keyed pseudonym across refreshes, restarts and midnight for rolling limits. Anonymous visitor controls are secondary to the global budget.
- The budget code needs an atomic read, check and committed write before each new outbound attempt, across all service instances. It retains the current Pacific day's timestamps and anonymous visitor buckets, plus any previous-day attempts still in the rolling minute. The test store is isolated from production. The global daily cap is `min(50, floor(RPD / 2))`. The rolling minute cap is `min(3, RPM, floor(TPM / 4096))`. Below one permitted attempt the feature stays disabled. The visitor caps are 5 daily and 2 per minute, also subject to the global limits. A single 30-second reservation lease covers the 12-second HTTP deadline. Failed attempts still count. New reservations stop for the last 30 seconds of the day to avoid dispatch across midnight. The local-only mode retains its separate six-generations-per-minute safeguard.
- The [Gemini provider](../server/src/main/java/com/branchlens/api/GeminiSummaryProvider.java) accepts enumerated evidence only. It canonicalizes up to 16 observations, limits input JSON to 2 KiB, the server-authored outbound request to 3,072 bytes and output to 384 tokens. A 4,096-token reservation is a conservative budget estimate. Check actual token usage before any future activation. Only the official HTTPS Interactions endpoint is used in production. No redirects, application retries, model switching, paid context caching or tools. Interactions use `store=false`. [Google may still use and review free-tier content](https://ai.google.dev/gemini-api/terms). Never send sensitive data.
- Normalized observations, the pinned model and prompt version identify shared cache entries. Only successful validated templates are cached for up to one hour, at most 128 entries. Matching requests share an in-flight result. Output must be completed plain text with known placeholders, at most 1,100 characters in a 64 KiB response. The viewer substitutes names locally, identifies Gemini text and preserves the original analysis. It never feeds generated text into the graph, exports or the parser. Checks reduce unsafe replies but cannot verify every factual claim.

### Operations

1. Keep `BRANCHLENS_PUBLIC_GEMINI` unset or false. Never use the local development key for the website. After a separate eligibility and storage decision, prepare a dedicated unbilled project. Verify [Free billing status](https://aistudio.google.com/docs/billing) and [restrict the key to the Gemini API only](https://aistudio.google.com/docs/api-key). Record the displayed model quotas. Do not enable billing to obtain access.
2. Only after verification, a future operator would enter `GEMINI_API_KEY` directly in the existing Render service's Environment settings. Never send it through chat, CLI arguments or source files. The other checks are `BRANCHLENS_GEMINI_FREE_TIER=true`, `BRANCHLENS_GEMINI_RESTRICTED=true` and verified numeric `BRANCHLENS_GEMINI_RPD`, `BRANCHLENS_GEMINI_RPM` and `BRANCHLENS_GEMINI_TPM`. Do not set these on the current service. [Render forwards Docker environment values as build arguments](https://render.com/docs/docker). The Dockerfile declares no secret arguments and the client never reads the key. Keep the parser environment empty of credentials.
3. Monitor AI Studio usage and Render's deploy status, aggregate HTTP errors and memory. Never log prompts, response bodies, IPs, visitor keys or credentials. For a future enabled instance, turn off new reservations in shared state immediately. Revoke a suspected compromised key in AI Studio immediately. Set `BRANCHLENS_PUBLIC_GEMINI=false` in Render and redeploy. An environment edit alone is not instantaneous. Confirm the feature flag is false and normal analysis still works.
4. For rollback, use the Render service's Events page and select the last known working build recorded before the release. Check environment settings, the health endpoint, a small example and the disabled Gemini state. See [Render rollbacks](https://render.com/docs/rollbacks). A rollback does not revoke exposed keys.

## Goal 6 — Local enhancements

### Two kinds of comparison

The browser keeps all GitHub traffic on the existing public, unauthenticated client. [GitHub’s comparison](https://docs.github.com/en/pull-requests/reference/branches) reports the patch since the common ancestor. The new snapshot view compares the two actual eligible trees by path, blob ID and mode. A folder changes when a descendant changes. Folder additions and removals refer to eligible contents only. Raw tree moves appear as a removal and addition. Only GitHub-reported renames carry a previous name.

The [pull request API](https://docs.github.com/en/rest/pulls/pulls) supplies the title, body, state and change list. The browser requests ten recent proposals on demand or accepts a positive number. It reads the first 100 files once and checks base, head and total again because that endpoint accepts a number rather than an immutable revision. A moving PR is rejected. Missing forks, deleted commits, rate limits and large responses can prevent further inspection. React renders descriptions as text. The existing secret and path screens apply to patch display. No PR body, title or patch goes to the parser or model.

Both selected tips come from the same verified public workspace. For PRs, impact starts at the listed paths, including both sides of renames. A PR's tip comparison can include changes to its base since branching. For branch and commit comparisons the starting paths come from the direct tree difference. The preview builds a common list of up to 128 paths, with 2 MiB per side, prioritizing changes. Unread, excluded and unselected files can leave gaps. The user confirms before any additional analysis upload. Jobs run sequentially under the existing parser limits.

### Evidence and performance

- Each snapshot has its own index. Compare links by endpoints, relation, evidence kind and referring path, ignoring line shifts. Collapse repeated occurrences, retaining one line for inspection. Compare service identities, declared dependencies, build contexts and inferred references. Retained links are limited to changed components. Link changes reflect visibility in the two selections, which can differ from actual edits.
- Trace reverse breadth-first paths in both snapshots. For each component outside the changes, keep a shortest witness, preferring the newer snapshot for ties. Each hop links to evidence at its own revision. No simulation of runtime or prediction of failure.
- Reuse verified file text only for a matching repository, path, blob ID and size. Keep one comparison result per active workspace in browser memory. Reuse the same pinned pair and selected paths across modes, recomputing impact for the relevant changed paths. The pair cache contains tree metadata, graphs and routes without file bodies. Refreshing discards the workspace. No storage service or new API endpoint.
- Index incident edges once for explanations. Cache node and cycle lookups in Dependencies. Defer large file-tree searches and reuse folder entries. The heatmap counts distinct other files per direction, excludes structural links, marks cycle membership and measures physical lines and UTF-8 bytes of decoded text. A final line terminator adds no extra line. Positive values use thirds of the current maximum with a separate zero color. Neither runtime complexity nor quality is measured.

### Language boundaries

Two pinned grammars use the existing Tree-sitter runtime and the same disposable worker. Go 0.25.0 handles import syntax, including groups and aliases. Resolution needs a simple unquoted module directive in the nearest selected go.mod. Standard libraries, workspaces, replacements, build constraints and symbol resolution are outside scope. Only a unique selected non-test target is linked. Missing package files can make the selection incomplete.

Rust 0.24.0 handles external module declarations under a selected Cargo.toml and conventional src directory. Roots, mod.rs and nested stem directories use different lookup rules. The analyzer skips attributed and inline declarations, src/bin targets and ambiguous files. It does not evaluate Cargo, conditional compilation, macros, use paths or crate membership. These are syntactic references even when a module is not built. Missing context falls back to structure. The Linux boot check now exercises both native grammars before accepting uploads.

No change to the hosting plan, parser permissions, API quotas, Gemini consent or credentials. Public Gemini stays disabled. The fallback requires no key.

## Goal 6.1 — Usability refinements

- Start comparisons at the repository’s default branch. Use the active feature branch as the comparison. If GitHub hasn’t returned the default branch yet, offer more branches or an explicit base choice. Preserve manual swaps. Label the storefront’s authored history separately from GitHub commits.
- Recommendations run after file safety checks. Omit empty files, most hidden files and routine repository metadata by default. Keep useful configuration such as workflow YAML. These preferences do not relax the safety checks. The user can add eligible files, change folders or cancel. Fetching the file list never authorizes sending source.
- Keep preview actions outside a single scrollable body. Progress indicates the current operation, with counts only when known. A separate summary dialog keeps the map at its current size. Remember only the guide dismissal in session storage.
- For selections of more than six files with folders and no declared services, group code references by the immediate child containing each endpoint. Drop self-links within the same group and draw one arrow per directed pair. Opening a folder reveals its internal references. The details panel retains individual source locations. Containment uses a separate parent-to-child tree. Projects without resolved references start there.
- Use graph relationships for impact and avoid suggesting affected components without evidence. Compare both snapshots on request. Only use workspace references in a change summary when the workspace matches a comparison endpoint.
- Show a short passage from the selected README in the browser. Source highlighting uses text tokens and skips very long lines. No HTML evaluation, remote assets, new parser permissions or changes to Gemini access. The public social card is a screenshot of the bundled demo with hosted settings.
