# BranchLens student walkthrough

Use the local Goal 6.1 build with **five student developers**, one at a time. The public version may differ. No participant sessions have been recorded yet.

## Before each session

- [ ] Ask permission to take anonymous notes. Use the participant number only. Record browser, screen size and input method. Avoid personal projects, sign-in and API keys.
- [ ] Start `./start --local-only`. Open [the homepage](http://127.0.0.1:8183/) in a fresh tab. Use the same small public repository, commit IDs and pull request for the live tasks. Precheck availability and quota.
- [ ] Explain that the interface is being tested. Ask the participant to say what they expect when they click. Give one task at a time without the answer. Record help separately.

## Tasks

1. **Get oriented.** Start the storefront example without signing in. Explain what the API does and which service it needs. Open the configuration line that supports your answer. Dismiss and reopen the guide. Read the project overview and check whether the map stays in place.
2. **Trace a dependency.** Starting at `app.py`, find a path to `pricing.py`. Identify a direct user of pricing and show its import. Time from the end of the question to the first correct answer with evidence. Record a timeout after three minutes. Ask what the loop icon means and have the participant open one supporting line. Find the last module with the keyboard or by touch.
3. **Compare files.** Find a file with several connections. Explain what a darker green means. Switch the measurement to source lines and select the last file. Ask whether color tells you anything about quality and what an empty list of dependents means.
4. **Check a proposed fix.** Select `fix/cart` in Overview, then open Branches. Ask which version is the starting point, what changed and what might need review. Have the participant check a commit message, open a patch, then swap the comparison. Ask which history is illustrative and which source lines support their conclusion.
5. **Preview and review a public project.** Open the BranchLens preset. Ask when files are sent, what is excluded and how to change one recommended file. Check that the confirmation control remains reachable, then go back without submitting. Use the prepared public repository to explore a folder, return to its parent and distinguish containment from a code dependency. Open the prepared pull request and its GitHub link. Preview both snapshots before confirming. Find a possible effect or explain the lack of evidence. Compare the same commit IDs and explain any difference in scope.

## Facilitator checks

- [ ] Include a 1280 × 800 laptop, a narrower screen and touch or keyboard-only navigation across the five sessions. Record any clipped actions, unexpected scrolling or unclear progress messages.
- [ ] Look for **File connections and size**, **What could be affected?** and **Supporting evidence** without naming them in the initial prompts. Note which labels need help.
- [ ] Record whether the participant distinguishes a potential effect from a confirmed failure. Do not store repository contents or personal information.

## Observation sheet

Record each task as independent, assisted, incomplete or blocked by unavailable data. Use a dash for missing timings. Keep network delays separate from interaction time.

| Participant | Device / input | Guide / architecture | Dependency / seconds | File measures | Branches | Preview / PR / commits | Confusing step or suggestion |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | | | | | | | |
| 2 | | | | | | | |
| 3 | | | | | | | |
| 4 | | | | | | | |
| 5 | | | | | | | |

Ask what felt unclear and what the participant would change first. Address incorrect conclusions, privacy misunderstandings and keyboard blockers first. Then rank repeated friction by how many students encountered it. Report actual counts and the median time for successful independent attempts with the sample size. Never treat empty rows as successes.
