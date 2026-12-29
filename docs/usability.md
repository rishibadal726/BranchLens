# BranchLens student walkthrough

Use the local Goal 6 build with **five student developers**, one at a time. The public version may differ. No participant sessions have been recorded yet.

## Before each session

- [ ] Ask permission to take anonymous notes. Use the participant number only. Record browser, screen size and input method. Avoid personal projects, sign-in and API keys.
- [ ] Start `./start --local-only`. Open [the homepage](http://127.0.0.1:8183/) in a fresh tab. Use the same small public repository, commit IDs and pull request for the live tasks. Precheck availability and quota.
- [ ] Explain that the interface is being tested. Ask the participant to say what they expect when they click. Give one task at a time without the answer. Record help separately.

## Tasks

1. **Find the architecture.** Open the example, identify what the API depends on and show the configuration line that supports that answer.
2. **Trace a dependency.** Starting at `app.py`, find a path to `pricing.py`. Identify a direct user of the pricing module and show an import. Time from the end of the question to the first correct answer with evidence. Record a timeout after three minutes.
3. **Read a heatmap.** Find a file with several connections. Explain what the color means, then change to lines. Ask whether the color says anything about quality.
4. **Compare branches.** Compare `main` with `feature/search`. Find an added file and explain what changed using a patch. Show where to check potential impact.
5. **Review a proposal.** In the prepared public project, open the chosen pull request. Find the original on GitHub, preview both snapshots and explain what will be sent before confirming. Find one possible effect, or explain why there is insufficient evidence. Compare the same commit IDs and explain any difference in scope.

## Observation sheet

Record each task as independent, assisted, incomplete or blocked by unavailable data. Use a dash for missing timings. Keep network delays separate from interaction time.

| Participant | Device / input | Architecture | Dependency / seconds | Heatmap | Branches | PR / commits | Confusing step or suggestion |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | | | | | | | |
| 2 | | | | | | | |
| 3 | | | | | | | |
| 4 | | | | | | | |
| 5 | | | | | | | |

Ask what felt unclear and what the participant would change first. Address incorrect conclusions, privacy misunderstandings and keyboard blockers first. Then rank repeated friction by how many students encountered it. Report actual counts and the median time for successful independent attempts with the sample size. Never treat empty rows as successes.
