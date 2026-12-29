# 0006. Theme: core default now, shared navy palette later

Status: Proposed
Date: 2026-12-29

## Context

The designs use the palette arches-search uses: core's `ArchesPreset` with a navy primary color and slate dark-mode surfaces. arches-search defines it in its own `default_theme.ts`, which imports a helper from arches-modular-reports. arches-iiif should not depend on either application only to share colors.

## Decision

- Phase 0 uses core's default theme (`createVueApplication` with no theme override).
- Before Phase 2 builds the first real screens, agree where the shared palette lives. Options, in order of preference:
  1. move the palette into core as a named preset that applications can choose;
  2. copy the palette into `arches_iiif/src/arches_iiif/theme.ts` and keep it in step with arches-search by hand.
- Components use only theme tokens (`--p-*` and our own semantic tokens), so switching palettes later doesn't touch them.

## Consequences

- Phase 0 and Phase 1 PRs don't wait on this decision.
- Option 1 needs a core PR; option 2 means two copies of the palette to keep in step.
