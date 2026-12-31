# BranchLens progress

| Goal | Status |
| --- | --- |
| 1. Foundation | Complete |
| 2. Core & UI/UX | Complete with local examples |
| 3. MVP | Complete locally through Goal 3.2. Live Gemini checked during Goal 4. |
| 4. Quality & safety | Complete. See the later Linux and Render verification below. |
| 5. Public launch | Live through Goal 5.1 with public Gemini disabled |
| 6. Enhancements | Implemented and tested locally. See the release checks below. |
| 6.1. Usability refinements | Local review build verified. Awaiting approval. |

## Goal 1 — Foundation

Initialized local Git on `main`. No commits or remotes. Added the React and Spring Web starters, Vite proxy, missing wrapper launcher, project folders, ignore files and documentation. The existing engine, demo, checkout fixture and Java tests were unchanged.

Verified on Apple Silicon macOS with Java 21.0.13.1, Maven 3.9.11, Node.js 22.21.0, npm 10.9.4 and Git 2.50.1. See the [README](../README.md) for terminal setup.

| Where | Command or check | Result |
| --- | --- | --- |
| `server/` | `./mvnw test` before setup and `./mvnw clean verify` after setup | 7 tests passed in each run. No failures, errors or skips. Executable JAR built. |
| `server/` | `./mvnw -q compile exec:java` | 3 types, 2 direct dependencies, 0 warnings. |
| `server/` | `./mvnw spring-boot:run` and `java -jar target/branchlens-0.1.0-SNAPSHOT.jar` | Both started separately on port 8080 and answered HTTP requests. |
| `client/` | `npm ci` and `npm run build` | Clean install, TypeScript check and Vite build passed. |
| `client/` | `npm run dev` and `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort` | Chrome rendered the starter in development and from the built files. |
| Local HTTP | `GET /api/goal1-check` on ports 5173 and 8080 | Both returned Spring's expected JSON 404 with the same path. |
| Project root | `git status --short --branch` and `git check-ignore` | Local repository confirmed. Generated files, local tools and sample secret paths were ignored. |

All local test servers were stopped. The Windows wrapper was restored from the matching Apache distribution but was not run on macOS. Docker packaging, live repository ingestion and public deployment were outside this check.

## Goal 2 — Core development and UI/UX

The first release now targets repository structure in any language. Java remains the backend. Java, JavaScript, TypeScript and Python have specialized dependency passes. [Design decisions](decisions.md) describe the evidence rules, graph model and exact coverage.

### Delivered

- Added a language registry, snapshot index, manifest inspection, issue and coverage reporting, and a graph with distinct structural, declared and inferred relationships. Extended the JavaParser adapter without changing the original tests or checkout fixtures.
- Added adjacency lists, forward and reverse BFS, shortest paths, potential impact and iterative Tarjan cycle detection.
- Built the responsive homepage, local preview, example workspace, source references, searchable tree, two React Flow graphs, three example branches and expandable line differences. Added keyboard controls, reduced motion, loading, error, empty and unsupported states.
- Generated example results from authored text using the Java engine. The main snapshot has 14 files, 3 services, 11 dependency links and one two-module cycle. The search branch reports the external imports `react` and `dataclasses` as unresolved locally.

### Verification

| Check | Outcome |
| --- | --- |
| Original Java baseline | All 7 existing tests passed before edits and after integration. |
| `server/ · ./mvnw clean verify` | 24 passed, 0 failures, 0 errors, 0 skipped. Includes 12 repository tests, 4 graph tests, 1 storefront consistency test and the original 7. Built the executable Spring Boot JAR. |
| `server/ · ./mvnw -q compile exec:java` | The original checkout demo still shows 3 types, 2 dependencies and 0 warnings. |
| Packaged JAR on a temporary loopback port | Startup and shutdown passed. An unmapped request to /api/analyze returned 404 as expected. |
| `client/ · npm run build` | TypeScript and the Vite production build passed. A non-blocking Vite warning concerns a “use no memo” directive in React Flow’s transitive compiler runtime. |
| `client/ · npm run test:ui` | Production preview passed in Chrome at widths of 1440, 820, 390 and 320 pixels. Verified navigation, URL handling, source lines, folder search, selection, direction, cycles, shortest paths, pointer and keyboard panning, zoom, fit, branch controls, diffs and empty states. A simulated interrupted workspace load displayed the recovery screen. |
| Accessibility and layout | 10 axe-core scans per width, 40 total, with no violations reported by the selected WCAG A and AA rules. Checked reduced motion, keyboard operation and horizontal overflow. Reviewed rendered screens against the mockups. |

Browser checks used local data. No analyzed project was built or run. No commit, push, remote, credentials, database, API endpoint or deployment was added.

### Goal 2 limitations

The example commit history and service layout are authored for this fixture. Deep analysis is partial and static. Unknown languages retain structural coverage. Native parser portability beyond this Mac, other browsers, physical touch devices and screen-reader behavior remain unverified. Automated checks do not establish full accessibility compliance.

## Goal 3 — Local full-stack MVP

### Delivered

- Connected public URL preview, branch and commit resolution, editable file selection and bounded text transfer in [the browser](../client/src/api/). The approved homepage and independent example remain available.
- Added [POST /api/analyze](decisions.md#post-apianalyze) with request models, validation, structured failures, a service adapter and deterministic summaries. The existing graph engine remains separate from Spring. Maven includes an available Vite build for a single local application.
- Added live Overview, Dependencies and Branches views. Graphs use evidence from selected files. Source references point to the pinned commit. Branch comparisons use actual commits, counts and available patches. Added source-free JSON export and revision-only share links with confirmation.
- Added [API tests](../server/src/test/java/com/branchlens/api/AnalysisApiTest.java), [controlled browser integration tests](../client/tests/integration.mjs) and [optional public smoke checks](../client/tests/github-live.mjs). The old placeholder URL check now uses a simulated unavailable repository. The bundled example retains its own tests and data.

### Verification on macOS

| Check | Outcome |
| --- | --- |
| Java 21 and Maven Wrapper | All 24 original tests passed before integration. Final `./mvnw clean verify` passed 29 of 29 with zero errors, failures or skips. The packaged JAR served the client and API on 127.0.0.1:8183. The checkout demo still ran. |
| Five API tests | Verified multilingual and structural coverage, evidence and summary references, partial results, cycles, invalid requests and paths, byte/count limits, no echoed file bodies, worker admission and deadline behavior. |
| `npm run build` | TypeScript and Vite passed. The existing React Flow compiler runtime directive warning remains non-blocking. |
| Bundled example | The production preview passed navigation, source, graph, branch, offline and recovery checks. 40 axe scans reported no violations under the selected rules. |
| `npm run test:integration` | A Chrome browser used controlled GitHub responses with the real packaged Spring server. Verified consent before reading files, exclusions, partial failures, repository and architecture evidence, folder counts, source lines, paths, cycles, comparison hints, export, share revalidation and changing a selection at the same SHA. Invalid input, rate limit, failed network, inaccessible repository, truncated tree, empty repository and oversize files were handled. |
| Layout and accessibility | Preview, Overview, Dependencies and Branches added 16 clean axe scans. Both browser suites ran at widths of 1440, 820, 390 and 320 pixels. Checked overflow, keyboard operation, reduced motion and rendered views against the supplied designs. |

### Actual GitHub requests

The following selections passed through Chrome, GitHub REST, the local API and the workspace. Each row covers selected files only. Identifiers are abbreviated here. The app uses full commit IDs.

| Public repository | Commit | Observed result |
| --- | --- | --- |
| octocat/Hello-World | `7fd1a60b01` | README structure and a real comparison to `b1b3f97238` with one changed file, +1 and −1. |
| spring-guides/gs-rest-service | `331517b6d0` | Greeting and GreetingController analyzed. Two local type-reference records. |
| fastapi/full-stack-fastapi-template | `7578e890e3` | Python and TSX analyzed, package manifest detected. No local link resolved among those three files. |
| sindresorhus/slugify | `99b35c2b0d` | JavaScript analyzed and package manifest detected. No local link resolved in the selection. |
| rust-lang/rustlings | `a9a8c703bf` | Cargo filename evidence and Rust structure-only coverage. |

All five passed during development. In the last repeat, the first four passed and GitHub returned HTTP 403 with zero remaining requests while listing Rustlings branches. The app showed a retry time and stopped before analysis. The last live test command therefore exited unsuccessfully. The final controlled Rust structure-only regression passed. GitHub quotas are shared with other unauthenticated use from the same network.

### Boundaries and next goal

- Results depend on the selected files and available GitHub data. A path, import or declaration cannot establish developer intent or runtime behavior. GitHub's current language figures may differ from a pinned selection. Large trees and comparisons have documented limits.
- Name and content exclusions are heuristic. The deadline cannot forcibly terminate a native parser. Local use only. Isolation, public-facing safeguards and deployment remain pending.
- Automated Chrome checks do not establish full accessibility compliance. Other browsers, physical mobile hardware, screen readers and parser portability outside this Mac remain unverified.
- No analyzed code, dependencies, builds or tests were executed. No authentication, database, push or deployment was added. Goal 4 awaits a separate request.

## Goal 3.1 — MVP refinement

### Changes

- Upgraded the preview to select all eligible files, add or remove entire folders, and refine individual choices. The UI reports counts, progress, exclusions and over-limit selections. The limits are 128 files, 64 KiB per file, 2 MiB of text and 4 MiB encoded JSON.
- Added bounded raw downloads for larger selections, Git blob identity checks, reuse of duplicate content and one repository-wide analysis. Archive investigation, graph limits and reproducible performance measurements are in [decisions](decisions.md#goal-31--capacity-and-explanations).
- Expanded the deterministic Java summaries, regenerated all three storefront snapshots from the authored fixture, and shared repository and change explanations across demo and live views. The same selection reuses the current results. The graph stays ivory under a dark system preference.
- Kept the existing POST contract and added folder and service descriptions in `summary.items`. No new endpoint, account, storage service, AI provider, API key or deployment.

### Verification

| Check | Outcome |
| --- | --- |
| Existing Java baseline | 29/29 passed before edits. The existing request-boundary test now checks the new limits. The storefront consistency test also checks generated explanations. |
| Final `./mvnw clean verify` | 34 passed, zero failures, errors or skips. Five new tests cover the 128-file ring, unsafe paths and size limits, Java references across groups, evidence-based summaries and fallback behavior. Packaged JAR started on temporary port 8184. |
| Request limits | Reproduced an intermittent connection reset on an oversized upload. Adjusted Tomcat's bounded discard setting. Five consecutive 4 MiB + 1 byte requests returned structured HTTP 413 errors afterward. |
| Performance | 128 JavaScript modules, 2 MiB source and 32,512 visits completed in a median 144 ms in the documented in-process benchmark. A separate repeat measured 142 ms. No network or rendering time is included. |
| `npm run build` and packaged browser suites | TypeScript and Vite passed with the existing directive warning. Production demo and full-stack integration checks passed at 1440, 820, 390 and 320 pixels. All 56 axe scans reported zero violations for the selected rules. Checked the new summary controls, evidence, graph navigation, comparisons, sharing, export and offline recovery. |
| `npm run test:capacity` | A controlled GitHub tree and real API verified 128 files, a peak of four concurrent reads, one POST, a 127-step forward path, reverse traversal, a single cycle and no repeat fetch or POST for an unchanged selection. Checked selected folders, individual files, filtered Select all, excluded entries, count and byte overflow, and a light graph in dark mode. A simulated 429 stopped after the current group. Overlong and mismatched bodies were skipped. |
| Live GitHub | Select all on spring-guides/gs-rest-service at `331517b6d0d187f470523a4386d3ad915cdd5408` submitted all 53 eligible files with five REST calls, 36 distinct raw downloads and one local POST. Six Java files received specialized analysis, 47 paths received structural coverage and two dependency evidence records were found. The final repeat had no unread files. |

Explanations are static interpretations. Their specificity depends on declarations, configuration, documentation, selected neighbors and available patches. Repositories beyond the tested limits require a subset. Network quotas, native parser isolation, other browsers and physical device testing remain limitations. The existing process on port 8183 was left alone. The temporary instance was stopped. Goal 4 remains pending.

## Goal 3.2 — Gemini and UI refinements

Optional Gemini assistance now covers the repository and architecture overview, services, folders, files, dependency components and branch comparisons. Each request requires consent. Only predefined evidence categories leave the local application. Local analysis, the offline storefront and graph algorithms remain independent. [Free-tier setup](../README.md#optional-gemini-integration) and the [API contract](decisions.md#post-apiexplain) document the two environment variables and limitations.

Restored **Analysis**, added **View source code** and moved comment and declaration references into **Supporting evidence**. The homepage uses viewport height to size the existing design. Workspace panels can scroll independently on desktop.

### Verification

| Check | Result |
| --- | --- |
| Java 21 and Maven Wrapper | All 34 existing tests passed before changes. Final `./mvnw clean verify` passed 42 tests with zero failures, errors or skips. Eight additional tests cover request validation, consent, a local mock of the Google protocol, missing keys, malformed output, injection attempts, errors, timeouts and quota cooldown. |
| Production build | TypeScript, Vite and the Spring Boot JAR passed. Vite retained a non-blocking dependency directive warning. Verified the packaged app on temporary port 8185. |
| Chrome workspace and integration suites | Desktop, tablet and mobile widths of 1440, 820, 390 and 320 pixels passed. The 44 demo and 16 integration axe scans reported zero violations for the selected rules. Verified keyboard controls, consent dialog, source viewer, exact GitHub lines, dependency navigation, comparisons, export, sharing and offline recovery. |
| `npm run test:refinements` | Homepage and all three demo tabs fit nine desktop viewports, including 1024×600, 1280×640 and 1920×910. Verified cancellation, placeholder replacement, returning to a cached explanation, local toggling, branch and project facts and quota fallback. The test waits for graph visibility before interacting. |
| Capacity and GitHub | The 128-file, cross-batch, quota and size checks passed. A real public import of `octocat/Hello-World` at `7fd1a60b01f91b314f59955a4e4d4e80d8edf11d` returned structure-only README coverage. The branch comparison reported one changed file, one addition and one deletion. |
| Data handling | A synthetic environment marker with the free-tier confirmation off yielded a disabled response. No marker or matching key signatures appeared in checked source, compiled assets, build/test reports or server logs. The controlled import verified that repository text stays out of explanation requests and that the export omits generated prose, credential fields and source. |

At Goal 3.2 verification time, no local Gemini API key was available. Tests used loopback HTTP responses and browser mocks. Actual Google access, latency, wording and factual quality remain unverified. A bounded set of categories can omit detail, and generated text can still contain errors. Responsive tests used Chrome viewport emulation. Goal 4 remains pending.

## Goal 4 — Quality and safety

Local changes build on `4a3e6fe`. The [macOS launcher](../start) reads the two optional Gemini settings after the build. [Request checks and parser isolation](decisions.md#goal-4--quality-and-safety) protect the API. Both GitHub download methods verify content against the pinned tree. The preview avoids repeated sorting and filtering. The branch view reuses screened patches. The approved homepage, typography, graph controls, Analysis, View source code and Supporting evidence remain in place.

### Verification on this Mac

| Check | Observed result |
| --- | --- |
| Java and production builds | 42 original tests passed before changes. Final `./mvnw clean verify` passed 49 tests with zero skips, failures or errors. TypeScript and Vite built successfully with the existing React compiler directive warning. Ran the packaged JAR. |
| Parser and input boundary | Verified Java, JavaScript, TypeScript, Python and structural fallback, ambiguous references, malformed Java, cycles, exact dependency edges and repeatable results. Direct tests covered untrusted origins, forwarded requests, malformed and deeply nested JSON, conflicting paths, secrets, exclusions, byte and file limits. |
| Worker | A trusted test probe in the same sandbox failed to read or write outside its scratch area or connect to a listening local socket. It had a separate PID, restricted environment and bounded heap. A sleeping probe was killed using a 1.2-second test deadline. A separate heap exhaustion probe exited. Later jobs succeeded. No worker scratch directories remained after verification. Production uses 10 seconds. |
| Request limits | A burst of five full-size analysis requests returned one 200 and four 429 responses. With Gemini disabled, 20 valid explanation requests returned local fallback and the 21st returned 429. Invalid origin and host returned 403. Encoded uploads returned 415. |
| Dependencies | `npm audit --json` reported zero known vulnerabilities. OSV batch queries for the resolved Maven coordinates returned zero matches for 45 runtime artifacts and 53 including test scope. This is a point-in-time advisory check. Build plugins, the JDK and OS were outside the dependency scan. |
| Gemini | Loopback mocks covered timeout, quotas, oversized and unsafe responses, reuse, rate limits and fallback. With the existing free-tier confirmation, one opt-in request from the bundled example returned a Gemini paragraph. It correctly described the API build folder, declared database dependency and possible effect on the web service. The model's other outputs and the account billing state were not independently verified. |
| Local startup and secrets | Verified `./start --port 8194` with the existing ignored settings and `./start --local-only --port 8194` with Gemini disabled. Port 8183 was already occupied and produced the expected message. Exercised missing file, quoted settings, shell syntax and symlink handling. Restricted the existing local file to mode 600, preserving its contents. Scanned source, built files, test and server output and locally reachable Git objects for the configured key. No matches. |
| Chrome | Demo, integration, capacity and refinement suites passed. The 44 demo and 16 integration axe scans reported zero violations for the selected rules at widths 1440, 820, 390 and 320. Verified keyboard navigation, focus, error and empty states, source lines, graph controls, comparisons, share and export. Nine desktop viewports from 1024×600 to 1920×1080 fit the homepage and three workspace views. The integration suite now initializes axe before navigation to preserve the packaged content security policy. |
| Repository workflows | Controlled fixtures covered truncation, wrong repository, invalid branch, duplicate tree path, tampered blob, offline recovery, quota handling, partial results, selection reuse and 128 files with at most four simultaneous reads. The real public `octocat/Hello-World` README at `7fd1a60b01f91b314f59955a4e4d4e80d8edf11d` showed structural coverage. GitHub comparison returned one changed file with one added and one removed line. |

### Packaged API measurements

The loopback HTTP client sent synthetic 16 KiB JavaScript modules in a ring to `POST /api/analyze`. Each size used a warm-up request and three measured requests, each with a new worker. Timing includes upload, validation, process startup, analysis, serialization and response transfer. Each response contained the full cycle and all expected reachable modules from the first file. Resident memory came from periodic macOS `ps` samples of the worker process.

| Files | Input text | Median | Range | Highest sampled worker RSS |
| ---: | ---: | ---: | ---: | ---: |
| 20 | 320 KiB | 341 ms | 334–348 ms | 80.5 MiB |
| 64 | 1 MiB | 456 ms | 456–461 ms | 85.2 MiB |
| 128 | 2 MiB | 642 ms | 636–655 ms | 95.8 MiB |

The selection limits remain 128 files, 64 KiB each, 2 MiB total and 4 MiB encoded. Samples can miss short peaks. These figures describe one local machine and fixture. They exclude GitHub download time, browser rendering and the parent server's memory.

### Remaining launch requirements

The macOS sandbox is host-specific and uses the current account. Whole-process native memory, CPU and disk quotas still need host enforcement. Public proxy policy, per-user quotas, production load, additional browsers and physical devices remain unverified. Keep the app local and keep the shared Gemini key out of public instances. Goal 5 can begin with host evaluation when authorized. Public deployment requires the [launch checks](decisions.md#public-launch-gate).

## Goal 5 — Launch verification

The release candidate packages React with Java 21 and starts with public access locked. Local startup is still `./start`. The hosted build explains where selected text goes, checks readiness before upload, links to this project and hides Gemini. The layout, illustration and file limits are unchanged.

### Local verification

- Production Vite and Maven builds succeeded. All 49 original JUnit tests and two hosted-policy and fixture tests passed. Mocked Gemini responses, quotas, timeouts, missing credentials and local fallback were included.
- Chrome passed nine desktop fit checks, 44 demo and 16 integrated axe checks, the 128-file selection suite and error-state fixtures. Browser checks included mobile and tablet viewport emulation, keyboard controls, graph traversal, source references, sharing and source-free exports. Physical devices and other browsers were not tested.
- All five live GitHub samples passed locally, including Java, Python, TypeScript, JavaScript and Rust structure. Comparing two pinned octocat/Hello-World commits returned one changed file, one addition and one deletion.
- Linux ARM64 Docker ran with 0.1 CPU, 488 MiB RAM and no extra swap. The original ten-second deadline expired on the mixed-language fixture. With the hosted budget the restricted worker passed the termination and language checks. The 128-file, 2 MiB JavaScript cycle took 46.6 seconds including validation and serialization. The result was 3,225,715 bytes. The highest combined server and worker RSS sampled at 100 ms intervals was 211,860 KiB (about 207 MiB). RSS can double-count shared mappings and miss brief peaks. This is a fixture measurement, not a guarantee for every selection.
- Locked health returned HTTP 200 and uploads returned 503. The staged files, production client, packaged application, image settings and test logs were checked for credentials. No local key was included. No live Gemini requests were needed.

To repeat the capped release-mode simulation, use Docker Desktop on a machine with Landlock ABI 3+ and seccomp support. This example exposes only a loopback port with simulated proxy headers. Run the smoke test against a fresh container. Stop it with `docker stop branchlens-check`.

```sh
docker build -t branchlens-check .
docker run --rm -d --name branchlens-check --cpus=0.1 --memory=488m --memory-swap=488m \
  -p 127.0.0.1:8196:10000 -e RENDER_EXTERNAL_HOSTNAME=branchlens-test.onrender.com \
  -e BRANCHLENS_PUBLIC_ANALYSIS=true branchlens-check
python3 deploy/smoke.py
```

The local tests cannot establish the host kernel policy, proxy behavior or public performance. The hosting checks below were run separately.

The loopback release simulation passed again after a container restart. Two simultaneous maximum-size submissions returned 200 and 429 in 43.39 seconds. Oversized bodies, invalid requests, shared quota limits with varying forwarded headers, Gemini denial, wrong origins and post-load health passed. Chrome loaded the Docker UI through simulated HTTPS headers and verified the example, source heading, dependencies and branches with Gemini hidden.

### Render verification

Render created a single Free Docker web service named BranchLens in Oregon. Automatic deploys are off. The locked deployment initially refused to run because the runtime assigned group 0. An attempted group switch did not work on the host. The released image instead defines a non-login user and group in the image and requests no capabilities. A separate native allocation failure at maximum size was resolved by reserving more space for native memory within the existing limit, reducing the worker heap from 96 MiB to 64 MiB. File and graph limits stayed unchanged.

- The final image passed the Docker startup checks with all capabilities dropped. Simulated group 0 still failed closed. Under the capped Docker release simulation a concurrent pair returned 200 and 429 in 44.89 seconds. Quota and input checks passed again.
- With public access **disabled**, Render built and ran revision `ea6159e`. The production guard tested file and socket denials, then the parent verified forced termination. The mixed-language fixture passed in 8.2 seconds and the 128-file cycle passed in 21.3 seconds. Sampled combined RSS reached 206,376 KiB (about 202 MiB). These samples describe this launch check only.
- The HTTPS health endpoint returned `locked`. The homepage and same-origin analysis returned 503, a cross-origin request returned 403 and the Gemini endpoint returned 403. No Gemini key was configured. Release uses the same commit with a separate Render environment setting. The checked-in blueprint always defaults to a locked deployment.

### Goal 5 result

**Launched** at [BranchLens](https://branchlens-9r3c.onrender.com/) on the verified `ea6159e` application revision. The only release setting changed was `BRANCHLENS_PUBLIC_ANALYSIS=true`. The new instance repeated its worker safety checks before becoming ready. [Health](https://branchlens-9r3c.onrender.com/api/health) returned HTTP 200 and status `ok`. Invalid JSON snapshots returned 400, cross-origin uploads returned 403 and public Gemini calls returned 403.

Chrome checked the HTTPS homepage, demo, source heading, dependency view and branch view at 1280×720 and 390×844. Live imports of [Hello-World](https://github.com/octocat/Hello-World) and [gs-rest-service](https://github.com/spring-guides/gs-rest-service) passed. The latter resolved two connections between selected Java files. Exported revisions and share links matched both commits. The README source reference matched the pinned GitHub revision. Hello-World comparison returned one changed file, +1 and −1. No imported project code was run.

Expected hosting cost is $0 per month within the [free allowances](https://render.com/docs/free). No paid service or public Gemini credential was added. Cold starts, shared upload quotas, GitHub throttling, heuristic screening and incomplete static analysis still apply. Production traffic at scale, long-running reliability, physical devices and other browsers remain unverified. No public load test was run. Repeat the locked verification on future runtime, image or hosting changes.

## Goal 5.1 — Security review

**Public Gemini is disabled.** The effective public allowance is zero. No dedicated unbilled Google project or project-specific quotas were confirmed. No production key was entered and no real Gemini requests were made. The prospective limits, opt-in requirements, storage decision and emergency shutdown procedure are in [the security decisions](decisions.md#goal-51--public-explanations).

### Review and remediation

The review followed the [Appwrite security checklist](https://appwrite.io/blog/post/vibe-coding-security-best-practices) and [OWASP API risks](https://owasp.org/API-Security/editions/2023/en/0x11-t10/). It covered the React rendering and fetch paths, Spring filters and controllers, model transport, worker launcher, Docker build and Render settings. Testing used controlled local fixtures and mocks. No public penetration or load testing.

| Area | Findings and action |
| --- | --- |
| Access and API abuse | The existing local quota did not survive restarts. Added a shared reservation contract, tested the policy with simulated persistence and kept public access blocked without trusted eligibility and durable storage. No IP-header authentication. |
| XSS, CSRF and CORS | Retained React text rendering, CSP, no cross-origin API grant and explicit origin checks. Added framing, permissions, cross-origin isolation headers and hosted HSTS. Enforced same-origin fetch metadata on hosted Gemini. |
| Input, credentials and logs | Tightened UTF-8, JSON depth, token limits, duplicate observations, environment backup names and key detection. Disabled multipart processing, bounded request headers and suppressed low-level malformed HTTP request diagnostics that can include input. Application failures return generic messages. |
| Model safety | The old cache used prompt order, had no time limit and returned busy for simultaneous duplicates. Added canonicalization, expiry, shared generation, output and step validation, bounded generation and clear fallback messages. The previous output check could overlook non-text steps. |
| Network, paths and execution | Browser GitHub requests remain pinned and verified. The server accepts no user-specified target. The Linux guard, macOS sandbox, worker deadlines, clean child environment, path screening and graph limits remain in place. No repository code was run. |
| Dependencies and artifacts | npm audit reported no known advisories. OSV returned no matches for 53 resolved Maven dependencies including 45 runtime artifacts. A local pattern and exact-value check covered 149 historical Git blobs, current files, frontend output, application jar, build/runtime logs and all 10 local Docker image layers. No matching secret was found. No frontend source maps were emitted. |

### Verification

- Java 21 and Vite production builds passed. **62 JUnit tests passed**, including all 51 existing tests. New cases cover missing settings, limits, rolling windows, Pacific reset, race handling, interrupted reservations, store failure, restart simulation, cache expiry, concurrent deduplication, unsafe outputs and failed/timeout accounting.
- Chrome passed the nine desktop sizing checks, 44 example and 16 integrated accessibility scans, mocked consent, local fallback, dependency exploration, branch comparisons, source links, export and capacity suites. Keyboard testing caught a focus regression in a nested button label. The final tests passed with the label directly on the button. Browser suites were run sequentially after parallel runs produced a graph visibility timeout.
- The Linux container ran locally at 0.1 CPU and 488 MiB with all Docker capabilities dropped. A synthetic key and configuration flags could not activate hosted Gemini. The 128-file concurrency test returned 200 and 429 in 41.4 seconds. The combined RSS sample during startup was 193,812 KiB. Input limits, spoofed headers, disabled endpoint and recovery checks passed. Repeat using the Goal 5 Docker commands and `node client/tests/hosted-gemini.mjs` while that container runs. The browser test mocks eligibility and Gemini responses on loopback only.
- These are point-in-time checks. The dependency scans did not cover all OS packages, native components or Maven plugins. Pattern scans cannot prove absence of every secret. The local image scan does not inspect Render's internal build cache. No real provider, durable cloud ledger, trusted visitor identity, long-term traffic or global eligibility control was verified. No additional service was provisioned.

## Goal 6 — Enhancements

The starting checkout passed both production builds and all 62 Java tests. The blueprint's branch patch view, existing reverse traversal, parser worker and source viewer supplied the starting point. No student feedback was available in the project. Priorities came from the requested tasks and review of the current interface. No commit, push or deployment was made.

### Local results

| Check | Observed result |
| --- | --- |
| Java 21 and Maven | All 69 tests passed, zero skips or failures. Six grammar tests and a restricted-worker API test extend the original 62. The large fixture includes 128 files, a 123-hop Go path and a Rust module. |
| React and TypeScript | Production build passed with the existing nonfatal React compiler directive warning. Desktop fit passed at nine sizes. |
| Browser behavior | Chrome passed the example, live-workspace simulation, selection capacity, refinements and enhancement suites. Axe reported zero violations in 44 example, 16 simulated GitHub and 12 new heatmap, impact and storefront checks. The new checks used widths of 1280, 820, 360 and 320 pixels. Keyboard tests included opening the heatmap and choosing a file. |
| PR and snapshot evidence | Controlled fixtures covered a moving PR, invalid IDs, API throttling, incomplete results, text-only description rendering, renames, folder diffs, service changes, link filtering and pinned line evidence. One changed module had one direct and one indirect dependent. The impact view reproduced both paths. |
| Request reuse | Two seven-file snapshots needed 11 blob reads instead of 14 individual reads. Three unchanged paths reused verified text. Only two analysis uploads occurred in total, including the initial workspace. Switching from the PR to the same commit pair and branches added no uploads. The separate 128-file capacity test peaked at four simultaneous reads and submitted once. |
| Public GitHub from localhost | Imported octocat/Hello-World at `7fd1a60b` and compared another branch. GitHub reported one changed file, +1 and −1. Browsed recent PRs, opened [PR 12058](https://github.com/octocat/Hello-World/pull/12058) and previewed both trees. Full impact assertions used known local fixtures. |
| Keys and safety | The launcher recognized the existing optional local settings. Gemini consent, budgets, validation and fallback were tested with mocks. No real model call. Hosted availability was false and explanation requests returned 403. Local key comparison found no match in changes, built client assets, packaged application classes, selected build/runtime logs or image metadata. Git and Docker exclusions remain. OSV returned no matches for the two pinned Maven grammar coordinates at check time. This does not cover all native code. |

### Repeatable benchmarks

Use macOS with Google Chrome, Java 21 and Node 22. Follow the [local setup](../README.md#local-setup) to install prerequisites. From the repository root, build the client before packaging the server.

```sh
(cd client && npm ci && npm run build)
(cd server && ./mvnw clean verify)
./start --local-only
```

- In `server/`, `./mvnw clean verify` runs 69 tests, including all 62 from Goal 5.1. Gemini tests use a local HTTP stub. `./mvnw -q compile exec:java` runs the original checkout fixture demo.
- In `client/`, `npm run build` checks TypeScript and builds Vite. Browser tests use Playwright Core with installed Google Chrome. `npm run test:ui` builds and checks the bundled workspace on temporary port 4178.
- With the packaged application running on port 8183, run `npm run test:integration` in `client/` for repeatable GitHub simulations against the real backend. The demo and integration suites include axe checks. Run `npm run test:refinements` for desktop sizing, consent, mocked explanations, reuse and quota fallback. No Gemini key is needed. Run `npm run test:capacity` for 128-file selection, cross-batch dependencies, reuse, exclusions and quota tests. If the packaged server uses port 8184, prefix the full-stack test commands with `BRANCHLENS_PORT=8184`.
- Run `npm run test:enhancements` in `client/` against the same packaged server to exercise PRs, snapshot consent and reuse, evidence links, responsive layouts and heatmap calculations without contacting GitHub.
- Optional `npm run test:github -- octocat/Hello-World` uses real public GitHub requests and sends that example's README to the local API. Omit the argument to run all five [public samples](../client/tests/github-live.mjs). Their paths and branches can change.

Run browser suites sequentially. Finish packaging before starting the server. Replacing a running JAR during verification caused a local resource read failure. Restarting the packaged server fixed it. In `client/`, run `npm run test:enhancements` against that server to repeat the request counts.

For the Linux checks, use the [Goal 5 Docker commands](#local-verification) from the project root, adding `--cap-drop=ALL --security-opt no-new-privileges=true` to docker run. Start with a fresh container. After `python3 deploy/smoke.py` deliberately exhausts the shared request budget, run the following before stopping the container.

```sh
node client/tests/hosted-gemini.mjs
sleep 65
python3 deploy/smoke.py --systems
docker exec branchlens-check cat /sys/fs/cgroup/memory.peak
docker stop branchlens-check
```

On local Linux ARM64 Docker with **0.1 CPU and 488 MiB** and no additional swap, the worker passed isolation, forced termination and mixed-language startup checks. A simultaneous pair of 128-file, 2 MiB JavaScript cycle submissions returned HTTP 200 and 429 in **46.69 seconds**. Request, body size, origin and recovery checks passed. The second fixture initially received the expected 429 while the budget was exhausted. After reset, the 128-file Go/Rust case returned 200 in **37.99 seconds** with a 1,707,523-byte result. Peak container memory across these checks was **199,618,560 bytes (190.4 MiB)**. These are single-run wall times including transfer, validation and serialization. The worker itself retains the 40-second hosted deadline. Sequential comparisons can take two jobs.

### Remaining checks

These local measurements do not establish production latency, sustained traffic capacity or compatibility with every repository. The local checks did not include physical mobile devices, other browsers or a live Gemini response. The [student checklist](usability.md) is ready for five volunteers. See [coverage, comparison semantics and privacy](decisions.md#goal-6--local-enhancements). The release targets the existing free service with public Gemini disabled.

### Final release checks

- The production builds, all 69 Java tests and the five Chrome suites passed again. The local launcher recognized the optional Gemini configuration. Tests used mocked responses and confirmed the hosted lock.
- A local browser imported the public Hello-World README, opened its pinned source, exported JSON, compared branches and commit trees, and analyzed both snapshots for PR 12058.
- In the capped Docker setup above, the JavaScript pair returned 200 and 429 in 45.00 seconds. The mixed Go and Rust fixture passed in 37.39 seconds. The container peak was 330,850,304 bytes (315.5 MiB). Run-to-run variation is expected.
- Keep the service locked for the first deployment of a new build. Check the Render worker, termination, language, capacity and host checks before enabling analysis for that same revision. Public Gemini stays off.

## Goal 6.1 — Local usability review

The local build adds a guided example, a public BranchLens preset, an architecture preview and a smaller workspace header. The preview keeps confirmation visible during file customization. Progress reports real operations and counts. The graph distinguishes containment, code references and declared services. A separate project summary, folder drill-down, cycle evidence and source highlighting support closer inspection. Branch comparisons now start from the default branch and use the selected feature as the comparison.

### Verification

- Java 21 and Maven Wrapper clean verification passed all 70 tests, including the original 69 and a new behavior, coverage and empty-impact regression. Regenerated the three example summaries using the existing storefront fixture.
- TypeScript, Vite and Spring Boot packaging passed. The local and hosted frontend configurations both built. The social image is an actual 1200 × 630 screenshot of the storefront with the hosted AI option off.
- In Chrome, the workspace, refinements, usability, integration, enhancements and capacity suites passed. The existing automated accessibility checks reported no violations in the tested states after fixing contrast in the file measurement legend. These checks cannot replace testing with people or assistive technologies.
- The homepage fit nine desktop viewports from 1024 × 600 through 1920 × 1080. The simulated 104-file preview kept the header and footer visible at 1280 × 800, 1024 × 600, 820 × 1024, 390 × 844 and 320 × 568. Tested keyboard and simulated touch, canceled previews, metadata opt-ins, progress, source text safety, folder links, cycle lines, the last module and file card, demo guide, reversed cart changes, and a non-main default branch.
- A local browser analyzed nine public BranchLens files at `78a0fe7` and compared two Hello-World branches using GitHub. The published README’s example key placeholder triggered the sensitive-content check on an initial import. The local README now leaves the value blank. The filter remains unchanged. Pull request, pinned snapshot, quota, network failure and Gemini responses used controlled fixtures.
- Local Docker with 0.1 CPU and 488 MiB passed startup checks for the restricted worker, forced termination and language handling. The concurrent 128-file, 2 MiB cycle test returned 200 and 429 in 45.39 seconds with a measured container peak of 297,500,672 bytes (283.7 MiB). Origin checks, request size, recovery, public Gemini lock, hosted browser fallback and social image delivery passed. This run does not measure the live service.

Run `./start --local-only` from the project root. In another terminal in `client/`, use `npm run test:usability` for the new regressions. See the Goal 6 instructions above for the other suites. Use `npm run test:github -- rishibadal726/BranchLens octocat/Hello-World` only for the optional live check.

### Boundaries

No commit, push or Render release. Social crawlers cannot see the new metadata until a later deployment. No new student sessions, physical mobile tests, cross-browser verification or Google requests. The [five-student walkthrough](usability.md) is ready for a future session. Folder grouping reduces pagination but wide folders still have pages. Only visible endpoints are drawn, and source references remain limited to the selected files. Highlighting is a lightweight reading aid, not a language parser.
