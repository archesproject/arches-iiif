# Contributing to Arches IIIF

The application is built in small, stacked pull requests so each one can be reviewed in one sitting. These rules keep it that way.

## Pull requests

- **One purpose per PR.** Separate backend and frontend changes when you can.
- **Aim for under about 400 changed lines**, not counting generated files (migrations, lock files) or test fixtures. If a change has to be bigger, say why in the description.
- **Stacked PRs** are based on the PR before them and merged in order. The description lists the stack and links the previous PR.
- **Branch names:** `phase-<n>/<short-topic>`, for example `phase-1/models`.
- **Decisions first.** A change that sets a pattern others will follow (data model, API shape, a new dependency) gets a decision record in `docs/decisions/` in the same PR or an earlier one.

### Every PR description includes

1. **What and why**, in a few sentences.
2. **How to try it**: the steps to see it working in a project that has the app installed.
3. **Screenshots** for any UI change: light and dark, and the narrowest supported width if layout changed.
4. **Tests**: what is covered, and anything that was checked by hand only.
5. **Out of scope**: what a reviewer might expect but this PR leaves for later.

## Required checks

All of these pass before review (CI runs them too):

- Python tests and `black --check .`
- `npm run vitest`, `npm run ts:check`, `npm run eslint:check`, `npm run prettier:check`
- `npm run build_development`. `vue-tsc` does not catch imports of `.ts` or `.vue` files that don't exist, because of a shared module declaration; only the webpack build does.

## Code style

- Vue and TypeScript: follow [AGENTS.md](AGENTS.md), the Arches Vue style guide. In short: `<script setup lang="ts">`, no `any`, `$gettext` for every user-facing string, `rem` units and theme tokens only (no `px`, no raw colors), logical CSS properties, tests next to each component.
- Python: `black`, Django conventions, tests in `tests/`.
- User-facing text: plain language, sentence case, no jargon where a plain word works ("sections", not "ranges", in the UI; the IIIF term goes in help text).

## Reviews

- One approving review from a maintainer is needed to merge.
- Reviewers check behaviour against the PR's "How to try it" steps, not only the diff.
- Address comments with new commits while the PR is open; squash on merge.
