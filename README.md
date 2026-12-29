# BranchLens

Explore a public GitHub project visually, trace dependencies and compare branches. BranchLens pairs a React and TypeScript workspace with a Java 21 analysis engine. Start with the offline storefront or choose public files at an exact commit. The engine maps structure in any language and resolves selected relationships in Java, JavaScript, TypeScript and Python.

**[Open BranchLens](https://branchlens-9r3c.onrender.com/)** · Try **Explore example** or paste a public GitHub URL. The free server can take about a minute to wake up. No sign-in or API key is required.

After you confirm, the browser sends the repository name, pinned revision and selected eligible files to the analysis service on Render. Use public files you are comfortable sharing. For analysis on your own machine, follow the macOS instructions below.

## Start on macOS

In the BranchLens folder in Terminal or VS Code, run

```sh
./start
```

Open [BranchLens](http://127.0.0.1:8183/) when Spring reports that it has started. Press Control+C to stop. If another application is already using port 8183, run `./start --port 8194` and open [port 8194](http://127.0.0.1:8194/). Use `./start --local-only` to skip Gemini even when configured.

The [launcher](start) uses Python 3, Java 21, Node.js 22.12+ on the Node 22 line, npm and macOS `sandbox-exec`. It looks for the project JDK under `.tools/jdk-21/Contents/Home` and then a system Java 21 installation. It runs `npm ci` in BranchLens if Vite is missing, builds the frontend and packages the local server using the Maven Wrapper. First use may need internet. It reads only the two optional Gemini settings from the root `.env` after building. Missing or unusable settings select local explanations.

## Manual build and development

Use Java 21, Node.js 22.12 or later on the Node 22 line and npm. Start at the BranchLens root in Terminal. These commands use the existing JDK on this Mac. For a system JDK, use `export JAVA_HOME="$(/usr/libexec/java_home -v 21)"` instead.

```sh
export JAVA_HOME="$PWD/.tools/jdk-21/Contents/Home"
export PATH="$JAVA_HOME/bin:$PATH"
(cd client && npm ci && npm run build)
cd server
./mvnw clean verify
java -jar target/branchlens-0.1.0-SNAPSHOT.jar --server.port=8183
```

Open [BranchLens on port 8183](http://127.0.0.1:8183/). Press Control+C to stop. Build the client first so Maven includes the latest `client/dist` in the JAR. The first installation needs internet for BranchLens dependencies. Only run build commands inside BranchLens. Never run an analyzed project's code, tests, installers or build scripts.

For development, use `./mvnw spring-boot:run` in `server/` with Java 21 selected and `npm run dev` in `client/` in a second terminal. [Vite on port 5173](http://127.0.0.1:5173/) forwards `/api` to Spring on 127.0.0.1:8080. Restart any older BranchLens processes before using these default ports.

## Optional Gemini explanations

**Public Gemini is off.** The [Render site](https://branchlens-9r3c.onrender.com/) includes the full analyzer, graph, evidence-based explanations, branch comparisons and offline example. Google [lists free text usage](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) for Gemini 3.5 Flash-Lite. The site's anonymous worldwide audience, unverified project quotas and lack of durable counters prevent public activation. No public key is required. Do not add a key to Render at this stage.

### Local opt-in

Start with **Explore example**. Select the API service and read **Analysis**. **View source code** opens its definition. Expand **Supporting evidence** where available to inspect comments and declarations by line. You can use these features without Gemini.

To try Gemini, first confirm that your [Google AI Studio project](https://aistudio.google.com/apikey) is on the free tier with **no billing attached**. Google lists [Gemini 3.5 Flash-Lite](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) with free-tier text input and output. [Billing depends on the project](https://aistudio.google.com/docs/billing). BranchLens cannot verify a key's billing status, so it requires a separate free-tier confirmation. Leave Gemini disabled if unsure.

For `./start`, keep the key in `GEMINI_API_KEY` and set `BRANCHLENS_GEMINI_FREE_TIER=true` in the existing, Git-ignored root `.env`. Use one assignment per line. Keep this file readable only by your account with `chmod 600 .env`. The launcher treats the file as literal text, ignores unrelated variables and refuses symlinks. It never edits the file. Restart to apply changes. A manually launched Java process instead reads these names from its own environment.

Choose **Explain with Gemini** for an item with sufficient evidence. Review the disclosure, then choose **Generate explanation**. Google receives only predefined observations such as a declared dependency or a filtering operation. File names, source, patches and repository identifiers stay local. Google may use free-tier inputs and outputs to improve its products. Check generated statements against the source. **Show local analysis** restores the original explanation.

The browser reuses up to 256 successful answers per snapshot for an hour. The backend shares up to 128 validated templates for an hour. Matching in-flight requests share a single generation. Names are filled in by the browser. Quota, connection or model failures keep the local explanation visible. Gemini cannot change graph results or exports. See the [provider design and limits](docs/decisions.md#goal-32--optional-gemini-explanations).

### Public safeguards and operations

The current effective public allowance is **zero**. No real project quota has been verified. If approved later, the backend caps the daily budget at the smaller of 50 and half the verified daily requests, rounded down. The ceiling is five requests per visitor per Pacific day, two per visitor per rolling minute, three globally per rolling minute and one in progress. Lower request or token quotas reduce those limits. Failed attempts count.

A key and flags alone cannot enable public access. See [security decisions](docs/decisions.md#goal-51--public-explanations) and [verification](docs/progress.md#goal-51--security-review) for the outstanding controls, monitoring and rollback. The public [feature status](https://branchlens-9r3c.onrender.com/api/features) contains only an availability flag.

## Explore a public repository

1. Paste `https://github.com/spring-guides/gs-rest-service` and select **Preview**. The browser checks the public repository, branch, commit and tree. No file bodies go to the analysis server yet.
2. Choose **Select all** to include every eligible file, even while filtering. For a smaller selection, use **Clear selection**, choose a folder and click **Select folder**, or check individual files. Folder actions include subfolders and preserve choices elsewhere. **Select top matches** replaces the selection with a bounded suggestion from the current search. Click **Analyze selection** to approve the transfer.
3. In **Overview**, expand the summary, select a folder or component and follow its evidence to the pinned source. The explanations use documentation, declarations, configuration and dependency evidence. Check **Analysis coverage** for exclusions, failed files and unresolved references. **Edit selection** lets you revisit the same commit.
4. In **Dependencies**, choose a file or type. **Uses** follows outgoing dependencies. **Used by** finds potential impact. Select another node to inspect the shortest path. Cycles are marked.
5. In **Branches**, choose the base and comparison branches, then **Compare revisions**. Expand changed files for available patches. Switching the header snapshot opens a fresh preview.
6. **Export JSON** downloads graph metadata, coverage and references without file bodies. **Share** creates a link with only the public name and commit. Recipients need access to the same BranchLens address and must confirm the preview and select their own files. Reloading a workspace clears its in-memory source.

### Local limits

Select **1–128 eligible files**, each up to **64 KiB** of UTF-8 text, with **2 MiB total** and **4 MiB encoded JSON**. An over-limit selection disables analysis until you narrow it. Generated output, dependencies, common credential files, binaries, symbolic links and submodules are screened out. Filtering is heuristic. The backend accepts one analysis at a time with a 10-second local deadline. GitHub can limit requests, omit patches or truncate large trees. Wait for the indicated reset, retry with fewer files or use the example. A truncated tree requires a smaller repository.

Larger selections use up to four simultaneous commit-pinned GitHub raw reads, verified against the tree. Small selections use GitHub REST blobs. All readable files are indexed together so dependencies can cross download groups. Reconfirming the same selection at the same commit reuses the active result. Nothing is saved between sessions. Check [limits and measurements](docs/decisions.md#goal-31--capacity-and-explanations) for graph budgets and performance. The hosted service accepts one upload at a time and eight attempts per minute across all users. Hosted parsing has a 40-second wall-clock deadline. Validation and transfer can take additional time. The local API admits one analysis at a time and up to 30 analysis requests per minute. The explanation endpoint accepts 20 requests per minute and limits generation to six per minute with one generation at a time. If a limit is reached, wait for the indicated retry interval.

### Safety and public launch

The browser verifies each file against the selected Git commit. Spring checks the snapshot again and sends text through a pipe to a disposable, sandboxed JVM. The macOS worker has a 192 MiB heap, a 10-second deadline, restricted file access and no network access. It runs only BranchLens parsers. API errors omit source text and stack traces. Secret scanning is heuristic. Review file selections and use public repositories only.

## Hosting on Render

The [live website](https://branchlens-9r3c.onrender.com/) uses the verified release of this project. [Service health](https://branchlens-9r3c.onrender.com/api/health) returns `ok` when the service is ready.

The [Dockerfile](Dockerfile) builds the UI with Node 22 and packages it with Spring Boot in one Java 21 runtime. The [Render configuration](render.yaml) targets one Free web service on `main` with manual deploys and `GET /api/health`. The service listens on Render’s assigned port. There is no database, persistent disk or external parser service.

New deployments from the blueprint start locked. Only health checks are available while verifying the host. The public website and uploads require both an explicit release setting and a successful sandbox check. Hosted explanations use the local evidence engine. Never add a Gemini key to Render. The local launcher and optional Gemini settings stay separate.

[Render Free](https://render.com/docs/free) can sleep after 15 minutes without requests. Allow about a minute for a cold start. The [free compute plan](https://render.com/docs/compute-plans) supplies 0.1 CPU and 512 MB RAM. Expected cost is **$0 per month** within the free allowances. Shared quotas and cold starts make this a portfolio configuration with no uptime guarantee. See the [hosting decisions](docs/decisions.md#goal-5--render-hosting) and [verification log](docs/progress.md#goal-5--launch-verification).

## Explore the offline example

Choose **Explore example** on the homepage. The local storefront uses three authored snapshots, local fonts and precomputed analysis. Its explanations use the same rules as live projects. No AI provider or key is needed. It also works with Vite alone after installation.

1. In **Overview**, select `api`, open `compose.yaml` under **View source code** and follow its dependency on `db`. Search for `schema.sql` to see the structure-only state. Open **Analysis coverage** for technology evidence and reference issues.
2. In **Dependencies**, start at `app.py` and select `pricing.py` in the graph. Open a shortest-path step to see the import. Choose **Used by** to examine potential impact. The dashed cycle connects `pricing.py` and `discounts.py`. The file list changes the starting module. Use **Focus module** to start from a selected neighbor.
3. In **Branches**, compare `main` with `feature/search`. Expand a file to inspect the line differences. Use the header selector to switch the snapshot for the whole workspace.

Use Tab to move between controls, Enter or Space on buttons, Escape to dismiss dialogs and arrow keys on the focused graph to pan. There are also zoom and fit buttons. The illustration respects reduced-motion preferences.

## Coverage

| Input | What the engine can show |
| --- | --- |
| Any admitted text file | Repository, paths, folder membership and a file language where recognized. Unrecognized files remain visible as Unknown. |
| Java | JavaParser indexes top-level types and locates selected explicit type references, including fields, parameters, return types, construction and inheritance. |
| JavaScript and TypeScript | Tree-sitter recognizes local relative imports, re-exports, literal dynamic imports and literal CommonJS require calls, including JSX and TSX. |
| Python | Tree-sitter recognizes import and from statements, aliases, package initializers and common relative imports. |
| Manifests | Compose service declarations, local build contexts and depends_on links. Selected npm packages, PostgreSQL image markers and build-tool filenames provide technology evidence. |

File structure, declared service dependencies and inferred code relationships are separate. **A dependency suggests a review target. It does not prove runtime behavior.** See [decisions and limitations](docs/decisions.md) for exact boundaries.

## Verification

- In `server/`, `./mvnw clean verify` runs 62 tests, including all 51 from Goal 5. Gemini tests use a local HTTP stub. `./mvnw -q compile exec:java` runs the original checkout fixture demo.
- In `client/`, `npm run build` checks TypeScript and builds Vite. Browser tests use Playwright Core with installed Google Chrome. `npm run test:ui` builds and checks the bundled workspace on temporary port 4178.
- With the packaged application running on port 8183, run `npm run test:integration` in `client/` for repeatable GitHub simulations against the real backend. The demo and integration suites include axe checks. Run `npm run test:refinements` for desktop sizing, consent, mocked explanations, reuse and quota fallback. No Gemini key is needed. Run `npm run test:capacity` for 128-file selection, cross-batch dependencies, reuse, exclusions and quota tests. If the packaged server uses port 8184, prefix the full-stack test commands with `BRANCHLENS_PORT=8184`.
- Optional `npm run test:github -- octocat/Hello-World` uses real public GitHub requests and sends that example's README to the local API. Omit the argument to run all five [public samples](client/tests/github-live.mjs). Their paths and branches can change.

## Project guide

- [Browser GitHub client](client/src/api/github.ts), [workspace](client/src/pages/) and [components](client/src/components/)
- [POST /api/analyze contract and decisions](docs/decisions.md#goal-3--local-full-stack-analysis), [Spring API](server/src/main/java/com/branchlens/api/) and [independent Java engine](server/src/main/java/com/branchlens/analysis/)
- [Progress, verification results and limitations](docs/progress.md)
