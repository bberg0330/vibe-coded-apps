# Vibe Coded Apps

## Branches

Name branches `<initials>/<type>/<short-kebab-summary>`, with type `feature` for new behavior, `fix` for bugs, `design` for Figma-driven UI syncs, `chore` for tooling and docs (e.g. `bb/feature/recommendation-score-floor`). Never use generated or random names, even if a session suggests one. Start each piece of work on a fresh branch from `main`; once its PR merges, start the next change on a new branch.

## Commits, pushes and PRs

Commit and push only to the branch of the work I asked for; a Figma sync counts as asking. Never push to `main`. Keep commits small, with the tests that match them, and start each message with a present-tense verb. Open every PR as a draft. A PR does one thing: when a change has more than one piece a reviewer can check on its own, ship it as a numbered stack, each PR branched off the one before and titled with its place, like `feat 2/5: nudge a corner with the arrow keys`. The first PR's description lists the whole stack.

When a draft is done: run the code review (see *Skills and code review*), fix its findings, mark the PR ready for review, then enable auto-merge (squash) so it merges once checks pass. Don't merge by hand or bypass failing checks; if a check fails, fix it and push.

## Grill first

For any new feature or change in behavior, run `mattpocock-skills:grilling` before the Figma proposal or any code. Resolve scope, edge cases, data and what is out of scope, and record the decisions in the PR description. Skip it for bug fixes, `chore/` work, and Figma syncs where I already supplied designs.

## Figma

Figma file: `ajsVg5LjRT7Y5D346WMif3` (Movie Night UX/UI Baseline). Components live in `src/components/`, styles in `src/styles.css`, and each component has a Code Connect mapping in a sibling `*.figma.ts`.

### Design first

Unless I provided Figma designs for the change, draft the proposed UI in Figma first on a new "Proposal: <change>" page, leaving existing components untouched, share the link, and wait for approval before writing or merging code. Behavior-only changes with no visual difference skip this. If UI code was written without a design, keep the PR in draft and design it in Figma first.

Run `design:design-critique` on the proposal page (link with its `node-id`) before asking for approval, and fill in its whole template: overall impression, usability, visual hierarchy, consistency, accessibility, what works well, priority recommendations. Measure, don't eyeball: read real values with `get_design_context` / `get_metadata` or resolved fills, report contrast ratios (4.5:1 for text under 24px, 3:1 for large text and UI shapes) and tap targets in points. Fix what it finds or say why a finding doesn't apply, and give me the link with the findings tables. Re-run it after every change to the proposal, however small; the approved version must be the critiqued version, and the approval request says which run it follows.

Once approved, move the proposal into the evergreen pages (02 Components, 03 Screens, 04 Flows), then delete the Proposal page after checking that no instance on those pages still uses a component that lives on it.

### Figma to code

Figma changes never update the React code. When I share Figma links with a `node-id` or say a component changed, compare without being asked:

1. For each node, call `get_design_context` with `disableCodeConnect: true` and read the component description.
2. Compare with the React component and its CSS in `src/styles.css`: layout, sizes, spacing, color tokens, typography, states and variants, and content. Go through layout per container: for every frame, check direction, justify and align, gap, padding, and each child's size and position against the matching CSS rule. A row Figma centers needs an explicit `justify-content: center`.
3. Diff structure too: list everything `get_metadata` shows (controls, text rows, badges, states, hidden layers) and compare with what the component renders and where it is used (`src/App.tsx`, `src/screens/`). Removed in Figma: remove the UI, props, handlers, tests and Code Connect prop, but leave `src/data/` and screens alone and list them as orphaned. Added in Figma: add the UI, props and handlers, and ask before new data, storage, API calls or screens.
4. Report what matches and differs. The Figma component description wins over a raw frame value; flag the conflict. Flag descriptions that look stale.
5. Render before opening the PR: add a temporary, untracked `harness.html` and `src/harness.tsx` rendering each variant at 375px in dark mode, run Vite on a spare port, and measure with `getBoundingClientRect()` and computed styles in headless Chromium (`/opt/pw-browsers/chromium`; install `playwright-core` in the scratchpad, never in the repo). Compare with `get_metadata` and `get_screenshot`. About 2px in text-row height is font noise; anything larger is a finding. Delete the harness before committing.
6. Update the `*.figma.ts` if props changed, run `npm test` and `npm run build`, and add a "Feature changes" list to the PR description.

### Code Connect

Every Figma component with a React counterpart gets a sibling `*.figma.ts` mapping its props, variants and states, added or updated in the same PR as the code. After merge, the Figma Code Connect workflow republishes; call `get_code_connect_map` on a node and confirm the snippet shows the change. Frames (screens, sheets, panels) get no mapping. If a Figma component has no React counterpart, say so and ask before extracting one.

## Release notes

The What's new sheet only appears when `src/data/releaseNotes.ts` gains an entry. A `feature/` PR users will notice adds a row to the next unreleased entry or starts one (newest first, at most four rows, Movie Night voice). Mention it in the PR description.

## Environment variables

Manage Vercel environment variables through the connector without asking first. Add what a change needs, scoped to the environments that use it; upsert instead of duplicating; mark secrets sensitive and never print them. When a change stops using a variable, tell me exactly which ones to delete, since the connector can't. Keep `docs/RUNNING.md` in step with what the code reads.

## Skills and code review

Use `mattpocock-skills:diagnosing-bugs` for debugging and `mattpocock-skills:code-review` for review. Coding standards live in `docs/CODING_STANDARDS.md`. Before marking any code PR ready, run the review against its base branch, fix what it finds or say on the PR why a finding doesn't apply, and summarize findings and fixes in the PR description. Docs-only PRs skip it.
