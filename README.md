# BranchLens

BranchLens is a local, keyless explorer for public GitHub repositories. **Goal 3.1** connects the React workspace to a Java 21 analysis server. Explore a pinned selection of files in any language, follow supported dependencies and compare branch tips. The bundled storefront still works without GitHub or the API.

## Run both apps locally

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

## Explore a public repository

1. Paste `https://github.com/spring-guides/gs-rest-service` and select **Preview**. The browser checks the public repository, branch, commit and tree. No file bodies go to the analysis server yet.
2. Choose **Select all** to include every eligible file, even while filtering. For a smaller selection, use **Clear selection**, choose a folder and click **Select folder**, or check individual files. Folder actions include subfolders and preserve choices elsewhere. **Select top matches** replaces the selection with a bounded suggestion from the current search. Click **Analyze selection** to approve the transfer.
3. In **Overview**, expand the summary, select a folder or component and follow its evidence to the pinned source. The explanations use documentation, declarations, configuration and dependency evidence. Check **Analysis coverage** for exclusions, failed files and unresolved references. **Edit selection** lets you revisit the same commit.
4. In **Dependencies**, choose a file or type. **Uses** follows outgoing dependencies. **Used by** finds potential impact. Select another node to inspect the shortest path. Cycles are marked.
5. In **Branches**, choose the base and comparison branches, then **Compare revisions**. Expand changed files for available patches. Switching the header snapshot opens a fresh preview.
6. **Export JSON** downloads graph metadata, coverage and references without file bodies. **Share** creates a link with only the public name and commit. Recipients need BranchLens at the same local address and must confirm the preview and select their own files. Reloading a workspace clears its in-memory source.

### Local limits

Select **1–128 eligible files**, each up to **64 KiB** of UTF-8 text, with **2 MiB total** and **4 MiB encoded JSON**. An over-limit selection disables analysis until you narrow it. Generated output, dependencies, common credential files, binaries, symbolic links and submodules are screened out. Filtering is heuristic. The backend accepts one analysis at a time with a 10-second deadline. GitHub can limit requests, omit patches or truncate large trees. Wait for the indicated reset, retry with fewer files or use the example. A truncated tree requires a smaller repository.

Larger selections use up to four simultaneous commit-pinned GitHub raw reads, verified against the tree. Small selections use GitHub REST blobs. All readable files are indexed together so dependencies can cross download groups. Reconfirming the same selection at the same commit reuses the active result. Nothing is saved between sessions. Check [limits and measurements](docs/decisions.md#goal-31--capacity-and-explanations) for graph budgets and performance. Public hosting and isolated parsing are outside this milestone.

## Explore the offline example

Choose **Explore example** on the homepage. The local storefront uses three authored snapshots, local fonts and precomputed analysis. Its explanations use the same rules as live projects. No AI provider or key is needed. It also works with Vite alone after installation.

1. In **Overview**, select `api`, open `compose.yaml:12` and follow its dependency on `db`. Search for `schema.sql` to see the structure-only state. Open **Analysis coverage** for technology evidence and reference issues.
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

- In `server/`, `./mvnw clean verify` runs 34 tests, including the 29 from Goal 3. `./mvnw -q compile exec:java` runs the original checkout fixture demo.
- In `client/`, `npm run build` checks TypeScript and builds Vite. Browser tests use Playwright Core with installed Google Chrome. `npm run test:ui` builds and checks the bundled workspace on temporary port 4178.
- With the packaged application running on port 8183, run `npm run test:integration` in `client/` for repeatable GitHub simulations against the real backend. The demo and integration suites include axe checks. Run `npm run test:capacity` for 128-file selection, cross-batch dependencies, reuse, exclusions and quota tests. If the packaged server uses port 8184, prefix the full-stack test commands with `BRANCHLENS_PORT=8184`.
- Optional `npm run test:github -- octocat/Hello-World` uses real public GitHub requests and sends that example's README to the local API. Omit the argument to run all five [public samples](client/tests/github-live.mjs). Their paths and branches can change.

## Project guide

- [Browser GitHub client](client/src/api/github.ts), [workspace](client/src/pages/) and [components](client/src/components/)
- [POST /api/analyze contract and decisions](docs/decisions.md#goal-3--local-full-stack-analysis), [Spring API](server/src/main/java/com/branchlens/api/) and [independent Java engine](server/src/main/java/com/branchlens/analysis/)
- [Progress, verification results and limitations](docs/progress.md)
