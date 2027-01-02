# Riseset

A skincare routine web app (installable PWA): a personalised morning and night routine, planned across the week from the products the user already owns. This folder is its own app. Every rule in the repo-root `CLAUDE.md` applies here too; read its Movie Night file names, Figma file and env vars as this app's own, listed below.

## Stack

Vite + React + TypeScript, Supabase (its own project, not Movie Night's) and Vercel (its own project with root directory `riseset/`). Run `npm install`, `npm test` and `npm run build` from this folder. Coding standards: the repo-root `docs/CODING_STANDARDS.md` applies, reading its `src/` rules as `riseset/src/`.

## Figma

File `r7gFeqlE88lsoNVUmoorF0` (Skincare Routine — App Design, Framebridge workspace):

- `01 Foundations`: Color collection with **Morning** and **Night** modes, Layout variables, text styles (SF Pro for UI, Bricolage Grotesque for Large Title and the wordmark), and the **Motion** board.
- `02 Components`: Button, Day Chip, Routine Step, Why Card, Quiz Option, Night Row, Product Row, Tab Bar, Logo Mark, Wordmark.
- `03 Screens`: every v1 screen and the clickable prototype (flows: Onboarding, Daily use, Add a product).

The CSS tokens in `src/styles.css` mirror the Figma variables by name (`accent/soft` becomes `--accent-soft`). When a token changes in Figma, change it here in the same PR. Follow the repo-root "Figma" rules (Design first, Figma to code, Code Connect) against this file.

## Product rules

- **Modes:** two separate clocks in `src/lib/mode.ts`. The **theme** (Morning/Night colours) follows the sun: sunrise to sunset is Morning, estimated from the device time zone with no location permission (`src/lib/place.ts`); a Settings choice (Follow the sun / Always Morning / Always Night) is planned for the Settings screen; `useMode(preference)` already accepts it. The **routine** Today shows follows the reminders: night from 2 hours before the evening reminder until 3 hours before the morning reminder. The theme sets `<html data-mode>`; never hard-code light or dark colours.
- **Safety:** the routine engine is conservative. At most 2 active nights to start; never two actives on one night; a recovery night after each active night; pregnancy flag blocks retinoids; irritation check-ins swap active nights for recovery, for that night and the next two (or the next three if that night's active was already used), never for earlier nights. After midnight, last night still counts as tonight until the night routine ends. Any change to these rules needs the user's sign-off.
- **Claims:** describe routines cosmetically ("for oily skin"), never as treatment. Don't show "Reviewed by a dermatologist" until an advisor has actually reviewed the content.
- **Motion:** follow the Motion board. No animation on tab switches or reading content; respect `prefers-reduced-motion`.
- **Voice:** the friend who knows skin. Plain, warm, no guilt, no hype.

## v1 scope

Friends-and-family test (15–30 people). In scope: onboarding quiz → results → first week, Today (Morning/Night) with Why sheet, Week + Adjust, Shelf + add by search/name, Learn (~8 articles), missed-night note, Send feedback. Out of scope until v2: web-push reminders (held while Riseset is a web app; the unused `push_subscriptions` table stays), barcode scanner, duplicate-product flow, affiliate links, landing page.

## v2 order

1. "You already have one": choose what happens when a new night active is the same kind as one already scheduled, and retire or bring back products. Done: it ships during the friends-and-family test.
2. Add a product by pasting its shop link, which also suggests it for the library (review steps in `docs/RUNNING.md`). Done: it ships during the friends-and-family test.
3. Barcode scanner. Needs barcode data first: no catalogue product has one yet.
4. Landing page, for a public launch.

The scanner and landing page wait for the week 1 check-in answers, which can change the order. Affiliate links wait until after public launch. Web-push reminders stay on hold.
