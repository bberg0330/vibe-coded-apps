# Movie Night

## Branches

Name branches after the work, as `<type>/<short-kebab-summary>`: `feature/…` for new behaviour, `fix/…` for bugs, `design/…` for Figma-driven UI syncs, `chore/…` for tooling and docs (e.g. `feature/recommendation-score-floor`). Don't use generated or random names, even if a session suggests one. Start each piece of work on a fresh branch from `main`; once its PR merges, start the next change on a new branch rather than reusing the old one.

## Grill first

For any new feature request or change in behaviour, run `mattpocock-skills:grilling` before the Figma proposal or any code. Resolve the open questions (scope, edge cases, data, out-of-scope) and record the agreed decisions in the PR description. Skip it for bug fixes, `chore/` work, and Figma syncs where the user has already supplied designs.

## Figma sync

Figma file: `ajsVg5LjRT7Y5D346WMif3` (Movie Night — UX/UI Baseline). Components live in `src/components/`, styles in `src/styles.css`, and each component has a Code Connect mapping in a sibling `*.figma.ts`.

### Design first

Review designs before changing UI code. Unless the user has provided Figma designs for the change, draft the proposed UI in Figma first (on a new "Proposal — …" page, leaving existing components untouched), share the link, and wait for approval before writing or merging code. Behaviour-only changes with no visual difference don't need this. If UI code was already written without a design, set the PR to draft and design it in Figma before it goes further.

**Always run the full critique before asking for approval.** Once the "Proposal — …" page is drafted, run `design:design-critique` on it (pass the page's link, with its `node-id`) and complete its whole output template: overall impression, usability, visual hierarchy, consistency, accessibility, what works well and priority recommendations. Don't swap it for a prose summary.

- **Measure, don't eyeball.** Read the real values with `get_design_context` / `get_metadata` or the resolved node fills. Report contrast ratios computed from them (WCAG: 4.5:1 for text under 24px, 3:1 for large text and UI shapes) and tap-target sizes in points.
- **Act on it.** Fix what it finds, or say why a finding doesn't apply. Give the user the link with the critique's findings tables and priorities, not only a one-line verdict.
- **Critique the final version, every time.** Run it again whenever the proposal changes after a critique: after the user's feedback, after applying a critique's recommendations, and for copy changes or one-state fixes too. There is no "small tweak" exemption. The version that is approved must be the version that was critiqued, and the reply that asks for approval must say which critique run it follows.

Once a proposal is approved, move it into the evergreen pages (02 Components, 03 Screens, 04 Flows), then delete the "Proposal — …" page. Before deleting, check that no instance on those pages still uses a component that lives on the proposal page.

Figma changes never update the React code automatically. When the user shares Figma links (with a `node-id`) or says a component was updated in Figma, review and compare without being asked:

1. For each node, call `get_design_context` (with `disableCodeConnect: true` so the full design comes back, not just the Code Connect snippet) and read the component description too.
2. Compare against the matching React component and its CSS in `src/styles.css`: layout, sizes, spacing, colour tokens, typography, states/variants, and what content is shown. Go through **layout per container**, not just per element: for every frame in Figma's output, check direction, `justify`/`align` (e.g. `justify-center`), gap, padding and each child's size and position (frame metadata x/y/width/height) against the matching CSS rule. A row Figma centres needs an explicit `justify-content: center`; a plain flex row is left-aligned.
3. Report what matches and what differs. Treat the component description in Figma as authoritative when it conflicts with a raw frame value (e.g. a 52px frame vs. a "44x44" description); flag the conflict instead of picking silently.
4. Implement differences that are clearly design updates. Ask before changes that alter behaviour or remove content, and don't invent changes when nothing differs.
5. **Compare it rendered, not just on paper.** Before opening a PR, render the affected components in headless Chromium (`/opt/pw-browsers/chromium`, a symlink to whichever version is installed; install `playwright-core` outside the repo, e.g. in the scratchpad, never as a repo dependency): add a temporary, untracked `harness.html` + `src/harness.tsx` that renders each Figma variant with sample data at 375px in dark mode, run the Vite dev server on a spare port, and use `getBoundingClientRect()` to measure the boxes (card, poster, text rows, action column, buttons) plus computed colours/opacity/font-size. Compare them with Figma's `get_metadata` coordinates and `get_screenshot`. Treat differences of about 2px in text-row heights as font-metric noise (Figma uses SF Pro); anything larger, or any alignment, size or colour difference, is a finding to fix or report. Delete the harness files before committing.
6. If code changed, update the matching `*.figma.ts` if props changed, run `npm test` and `npm run build`, then commit, push and open the PR ready for review (not as a draft).
7. Run the code review (see *Code review* below) and fix its findings, then enable auto-merge on the PR (squash) so it merges once checks pass. Don't merge by hand or bypass failing checks; if a check fails, fix it and push.

### Code Connect

Connect code whenever it's possible, for new components and for edits to existing ones. A Figma component that has a React counterpart gets a sibling `*.figma.ts` mapping its props, variants and states.

- **New component:** once its proposal is merged into 02 Components (that is when its `node-id` exists), add the mapping in the same PR as the code.
- **Edited component:** when its props, variants or states change, in Figma or in code, update the mapping in the same PR. A new prop with no mapping is a gap, not a detail.
- **Check it landed:** the *Figma Code Connect* workflow republishes on merge to `main`. Afterwards call `get_code_connect_map` on a node (an instance with the new prop turned on, for a prop change) and confirm the snippet shows it.
- **Not possible:** Figma frames (screens, sheets, panels) aren't components, so they get no mapping. A Figma component built inline in code has no React counterpart; say so in the PR and ask before extracting one just to connect it.

### Features added, edited or removed in Figma

Visual props aren't the only thing that changes. A button, field, state or whole interaction can be added or dropped in Figma, and a size/colour comparison misses it. So in step 2, also diff the *structure*:

- Call `get_metadata` on each node and list what it contains (every button/control in `card-actions`, text rows, badges, states/variants, hidden layers). Compare that list with what the React component renders and which props/handlers it takes, then trace where the component is used (`src/App.tsx`, `src/screens/`).
- **Removed in Figma:** remove the UI, its props and handler plumbing through every screen, its tests, and any Code Connect prop. Leave the data layer (`src/data/`, stored entries, types) and screens that Figma doesn't show alone; list them in the PR as now-orphaned and ask before deleting stored data or screens.
- **Added in Figma:** add the UI, props and handlers. If it needs new data, storage, an API call or a new screen, ask before building that part.
- **Edited in Figma:** update the component and every place it's used; keep behaviour the same unless the design says otherwise.
- Figma component descriptions can go stale after a feature change (e.g. still mentioning a removed button). Flag any mismatch between description and frames so the user can update the description.
- In the PR description, add a "Feature changes" list of what was added, edited or removed, and what was deliberately left in place.

## Release notes

The What's new sheet only appears when `src/data/releaseNotes.ts` gains a new entry. A `feature/` PR that users will notice adds a row to the next unreleased entry, or starts a new one (newest first, at most four rows, Movie Night voice). Fixes and `chore/` work don't need one. Mention the entry in the PR description.

## Environment variables

Manage Vercel environment variables directly via the connector, without asking first, and keep the set lean:

- Add what a change needs, scoped to the environments that use it (e.g. production only for a cron/schedule-only setting).
- Update values in place (upsert) instead of creating duplicates.
- When a change stops using a variable, remove it in the same piece of work. The connector can't delete variables, so tell the user exactly which ones to delete (Settings → Environment Variables) rather than leaving them behind silently.
- Mark secrets as `sensitive` and never print their values.
- Keep `docs/RUNNING.md` in step with what the code reads.

## Skills

For debugging (something broken, throwing, failing or slow), use `mattpocock-skills:diagnosing-bugs` rather than `engineering:debug`.

For code review, use `mattpocock-skills:code-review` rather than the built-in `/code-review`.

For design proposals, use `design:design-critique`, full template, on every version before approval (see *Design first*).

## Code review

Coding standards live in `docs/CODING_STANDARDS.md`; the review's Standards axis checks against it.

After opening any PR that changes code, review it before it merges: run `mattpocock-skills:code-review` against the PR's base branch, fix what it finds (or say on the PR why a finding doesn't apply), push, and only then enable auto-merge or merge. Docs-only PRs (specs, `CLAUDE.md`, `docs/`) don't need it. Summarise the findings and what was done about each in the PR description.
