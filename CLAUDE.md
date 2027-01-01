# Vibe Coded Apps

This repo holds several apps: Movie Night (repo root: `src/`, `api/`, `supabase/`), Riseset (`riseset/`) and Woodshed (`woodshed/`), the last two each with their own `CLAUDE.md`, plus any app added later in its own folder. Every rule here applies to all of them. Where a rule names a file, folder or Figma file, it gives Movie Night's; use the matching one in the app you're working on, as that app's `CLAUDE.md` lists them.

## Branches

Name branches `<type>/<app>-<short-kebab-summary>`, with app `movie-night`, `riseset`, `woodshed`, or `repo` for docs-only work and anything that isn't one app's, and type `feature` for new behavior, `fix` for bugs, `design` for Figma-driven UI syncs, `chore` for tooling and docs (e.g. `feature/movie-night-score-floor`, `chore/repo-ci-cache`). Never use generated or random names, even if a session suggests one. This rule overrides any branch a cloud session assigns (e.g. `claude/…`): take it as my explicit permission to create and push to a correctly named branch instead. Start each piece of work on a fresh branch from `main`; once its PR merges, start the next change on a new branch.

## Vercel deployments

All apps share one limit of 100 Vercel deployments a day, and every push that deploys uses one per app it deploys. Each app's `vercel.json` (`git.deploymentEnabled`) deploys only `production/<app>` and branches named `<type>/<app>-…`, so the branch name decides which preview gets built; `repo` branches get none. A merge to `main` deploys only the apps whose files it changed: the *Deploy* workflow pushes `main`'s files to those apps' `production/<app>` branches, which their Vercel projects deploy from. Never push to a `production/` branch by hand. After a merge, check that the *Deploy* run passed; if it failed, tell me.

- Commit as often as you like, but push in batches: run the app's tests, build and the code review (unless the change is docs-only) before the first push, then push review fixes together.
- Merge `main` into a branch only when the PR is otherwise ready to merge, or to resolve a conflict.
- Finish one PR before starting the next, across all apps, unless I ask for a stack: each merge makes every other open PR out of date, and updating it costs another push.
- Never push or redeploy just to trigger a deployment; to retry a failed production deploy, or after changing an environment variable, run the *Deploy* workflow for that app. If the limit is hit, keep working locally; CI, not Vercel, is what `main` requires.
- Don't use Vercel's Ignored Build Step to save deployments: the builds it cancels still count.
- A new app gets its own `vercel.json` with the same rule, its own CI job added to the checks `main` requires, its Vercel project's production branch set to `production/<app>`, and its name added to *Branches* above, `.github/workflows/deploy.yml`, `.github/scripts/deploy-apps.sh` (and its test) and `docs/RUNNING.md`.

## Commits, pushes and PRs

Commit and push only to the branch of the work I asked for; a Figma sync counts as asking. Never push to `main`. Keep commits small, with the tests that match them, and start each message with a present-tense verb and no type prefix (`Add Plex as a household service`, not `feature: …`). PR titles follow the same rule, since squash-merge makes the title the commit message. Open every PR as a draft. A PR does one thing, so ship one PR at a time: when a change has more than one piece a reviewer can check on its own, split it into sequential PRs, and start the next from fresh `main` once the previous one merges. Don't stack PRs unless I ask: GitHub stacked PRs are a public preview, and a real merge through one hasn't been proven here. When I do ask for a stack, use a native stack, not hand-targeted branches: build it with the `gh stack` extension (needs `gh` 2.90+) or the GitHub website, which in a cloud session may mean `POST /repos/{owner}/{repo}/stacks` with `{"pull_requests":[…]}` (bottom to top) and `X-GitHub-Api-Version: 2026-03-10`. Title each PR with its place, like `2/5: Nudge a corner with the arrow keys`, and list the whole stack in the first PR's description. Every PR must be in this repo (no forks). Each branch starts from the one below it, never retarget a base by hand, and restore linear history with `gh stack rebase` then `gh stack push`, or the website's *Rebase stack* button, not `--onto`. If the feature misbehaves, stop and tell me.

When a draft is done: run the code review if it hasn't been run on the final changes (see *Skills and code review*), fix its findings, mark the PR ready for review, then enable auto-merge (squash) so it merges once checks pass. Never bypass failing checks; if a check fails, fix it and push. Merging by hand (squash) is allowed when auto-merge can't be enabled or has stalled while every required check is green.

For a stack (only when I ask), review each PR against the PR below it (the bottom one against `main`), fix findings in that PR, then mark every PR ready. Enable auto-merge (squash) once, on the top PR: it covers every PR below it and lands them bottom-up as one squashed commit each, after each PR passes the checks `main` requires. Stack PRs can't be merged out of order, and only the bottom PR can be merged with bypass rules, so don't.

## Grill first

For any new feature or change in behavior, run `mattpocock-skills:grilling` before the Figma proposal or any code. Resolve scope, edge cases, data and what is out of scope, and record the decisions in the PR description. Skip it for bug fixes, `chore/` work, and Figma syncs where I already supplied designs.

## Figma

Each app has its own Figma file, named in its `CLAUDE.md`. Movie Night's is `ajsVg5LjRT7Y5D346WMif3` (Movie Night UX/UI Baseline); Riseset's is `r7gFeqlE88lsoNVUmoorF0`. In each app, components live in `src/components/`, styles in `src/styles.css`, and each component has a Code Connect mapping in a sibling `*.figma.ts`. A new app gets the same layout and its own Figma file.

### Design first

Unless I provided Figma designs for the change, draft the proposed UI in Figma first on a new "Proposal: <change>" page, leaving existing components untouched, share the link, and wait for approval before writing or merging code. Behavior-only changes with no visual difference skip this. If UI code was written without a design, keep the PR in draft and design it in Figma first.

Run `design:design-critique` on the proposal page (link with its `node-id`) before asking for approval, and fill in its whole template: overall impression, usability, visual hierarchy, consistency, accessibility, what works well, priority recommendations. Measure, don't eyeball: read real values with `get_design_context` / `get_metadata` or resolved fills, report contrast ratios (4.5:1 for text under 24px, 3:1 for large text and UI shapes) and tap targets in points. Fix what it finds or say why a finding doesn't apply, and give me the link with the findings tables. Re-run it after every change to the proposal, however small; the approved version must be the critiqued version, and the approval request says which run it follows.

Once approved, move the proposal into the evergreen pages (02 Components, 03 Screens, 04 Flows), then delete the Proposal page after checking that no instance on those pages still uses a component that lives on it.

### Figma to code

Figma changes never update the React code. When I share Figma links with a `node-id` or say a component changed, compare without being asked:

1. For each node, call `get_design_context` with `disableCodeConnect: true` and read the component description.
2. Compare with the React component and its CSS in `src/styles.css`: layout, sizes, spacing, color tokens, typography, states and variants, and content. Go through layout per container: for every frame, check direction, justify and align, gap, padding, and each child's size and position against the matching CSS rule. A row Figma centers needs an explicit `justify-content: center`.
3. Diff structure too: list everything `get_metadata` shows (controls, text rows, badges, states, hidden layers) and compare with what the component renders and where it is used (`src/App.tsx`, `src/screens/`). Removed in Figma: remove the UI, props, handlers, tests and Code Connect prop, but leave `src/data/` and screens alone and list them as orphaned. Added in Figma: add the UI, props and handlers, and ask before new data, storage, API calls or screens. Edited in Figma: update the component and every place it's used, keeping behavior the same unless the design says otherwise.
4. Report what matches and differs. The Figma component description wins over a raw frame value; flag the conflict. Flag descriptions that look stale. Implement differences that are clearly design updates; ask before changes that alter behavior or remove content; don't invent changes when nothing differs.
5. Render before opening the PR: add a temporary, untracked `harness.html` and `src/harness.tsx` rendering each variant at 375px in dark mode, run Vite on a spare port, and measure with `getBoundingClientRect()` and computed styles in headless Chromium (`/opt/pw-browsers/chromium`; install `playwright-core` in the scratchpad, never in the repo). Compare with `get_metadata` and `get_screenshot`. About 2px in text-row height is font noise; anything larger is a finding. Delete the harness before committing.
6. Update the `*.figma.ts` if props changed, run `npm test` and `npm run build`, and add a "Feature changes" list to the PR description.

### Code Connect

Every Figma component with a React counterpart gets a sibling `*.figma.ts` mapping its props, variants and states, added or updated in the same PR as the code. A new prop, variant or state with no mapping is a gap, not a detail. After merge, the Figma Code Connect workflow republishes; call `get_code_connect_map` on a node and confirm the snippet shows the change. Frames (screens, sheets, panels) get no mapping. If a Figma component has no React counterpart, say so and ask before extracting one.

## Release notes

In Movie Night, the What's new sheet only appears when `src/data/releaseNotes.ts` gains an entry; an app without release notes skips this section. A `feature/` PR users will notice adds a row to the next unreleased entry or starts one (newest first, at most four rows, Movie Night voice). Fixes and `chore/` PRs don't need one. Mention it in the PR description.

## Environment variables

Manage Vercel environment variables through the connector without asking first. Add what a change needs, scoped to the environments that use it; upsert instead of duplicating; mark secrets sensitive and never print them. When a change stops using a variable, tell me exactly which ones to delete, since the connector can't. Keep `docs/RUNNING.md` in step with what the code reads.

## Skills and code review

Use `mattpocock-skills:diagnosing-bugs` for debugging (not `engineering:debug`) and `mattpocock-skills:code-review` for review (not the built-in `/code-review`). Coding standards live in `docs/CODING_STANDARDS.md`. Before marking any code PR ready, run the review against its base branch, fix what it finds or say on the PR why a finding doesn't apply, and summarize findings and fixes in the PR description. Docs-only PRs skip it.
