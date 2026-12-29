# BranchLens

## Project Overview

BranchLens turns a public GitHub repository into an interactive map. Start with the project structure, follow a dependency to the line that explains it, or see which components might be affected by a proposed change. BranchLens reads source files as text and never runs the project being analyzed.

## Live Application

**[Open BranchLens →](https://branchlens-9r3c.onrender.com/)**

Choose **Explore example** to try a sample storefront without signing in. In **Overview**, select the API service and open `compose.yaml` to see how it connects to the database.

To explore a real project, paste its public GitHub URL, choose **Preview**, review the files, and select **Analyze selection**. The browser sends the selected text to the analysis server only after you confirm.

## Key Features

- **Architecture map** — Explore folders, files, technologies and services, with links to the exact source revision.
- **Dependency explorer** — Follow direct and indirect references in either direction, find shortest paths and inspect cycles.
- **Branch and commit comparisons** — Review file changes, patches and differences between two snapshots.
- **Pull request impact** — Trace which components depend on changed files and see why they might need review.
- **Complexity heatmap** — Compare connections, line counts and file sizes. Color reflects the selected measurement, not code quality.
- **Contextual explanations** — Read plain-language summaries alongside the declarations, imports and configuration that support them.

## Technology Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, React Flow |
| Backend | Java 21, Spring Boot, Maven, JUnit |
| Analysis | JavaParser, Tree-sitter, graph traversal and cycle detection |
| APIs | GitHub REST API, optional local Google Gemini API |
| Deployment | Docker, Render Free |

## Supported Languages

BranchLens maps eligible text files and folders in projects written in any language. Deeper analysis depends on the selected files.

| Language | Relationships BranchLens can identify |
| --- | --- |
| Java | References between top-level types |
| JavaScript and TypeScript | Relative imports, re-exports and literal module references |
| Python | Local imports and package references |
| Go | Local imports with a selected `go.mod` and one matching non-test file |
| Rust | External `mod` declarations in conventional `src/` layouts with `Cargo.toml` selected |

## Local Setup

The launcher supports macOS. Install Git, Python 3, a Java 21 JDK and Node.js 22.12 or later in the 22.x series with npm. The Maven Wrapper is included.

```sh
git clone https://github.com/rishibadal726/BranchLens.git
cd BranchLens
./start
```

Open [localhost on port 8183](http://127.0.0.1:8183/). The first build downloads dependencies. Press **Control+C** to stop. If the port is busy, run `./start --port 8194`.

## Optional Gemini Integration

BranchLens works without a key. To request AI-assisted explanations locally, create a restricted Gemini API key in [Google AI Studio](https://aistudio.google.com/apikey). Confirm your project has **no billing enabled** and that [Gemini 3.5 Flash-Lite is available on the free tier](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite).

Create a file named `.env` next to `start`, or edit your existing file. Replace the placeholder locally and keep the file out of Git.

```dotenv
GEMINI_API_KEY=your_key_here
BRANCHLENS_GEMINI_FREE_TIER=true
```

Restart with `./start`, select **Explain with Gemini** and review the consent prompt. Google receives predefined observations about the selection. Source code and filenames stay out of the prompt. Google may use free-tier inputs and outputs to improve its products. Run `./start --local-only` to skip Gemini.

## Limitations

- Each analysis accepts up to **128 files**, **64 KiB per file** and **2 MiB total**. GitHub rate limits or missing patches can leave results incomplete. Pull request previews cover up to 100 files.
- Static analysis can miss dynamic relationships and references outside the selection. Potential impact is a reason to review code, not proof of a failure.
- The [free Render service](https://render.com/docs/free) can take about a minute to wake up after inactivity. Gemini is disabled on the public site.

[Architecture and security](docs/decisions.md) · [Testing and benchmarks](docs/progress.md#repeatable-benchmarks) · [Usability checklist](docs/usability.md)
