# 0006. Theme: the design boards' navy palette, in arches-iiif

Status: Accepted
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

## Outcome

Decided at Phase 2: **option 2, the boards' palette in arches-iiif.** The first screens built with core's default theme looked too far from the design boards. `arches_iiif/src/arches_iiif/theme.ts` builds on core's `ArchesPreset` and sets only what the boards change:

- a navy primary scale (`#092c8d` light, `#93a2cd` dark) and slate surfaces;
- 2px corners on form fields and buttons, 4px on cards;
- table, tab and tag spacing.

`arches-iiif.js` passes it to `createVueApplication`, so it applies to arches-iiif's pages only. `app-base.css` adds the boards' page tokens that OpenVue has no token for (page background, card border, subdued titles, the "live" green), the 13px base text size, and resets for the legacy element rules described in [docs/design](../design/README.md#styling-inside-arches).

If core gains a named navy preset (option 1), `theme.ts` shrinks to that preset; components use only tokens, so they don't change.
