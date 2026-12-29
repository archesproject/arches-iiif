# Decision records

Short records of decisions that shape the code: what was decided, why, and what it costs. Add one when a change sets a pattern others will follow. Don't edit an accepted record to change the decision; write a new one that supersedes it.

| # | Decision | Status |
|---|---|---|
| [0001](0001-arches-application.md) | Build the manager as a separate Arches application | Accepted |
| [0002](0002-structured-data-model.md) | Store services as structured data; generate manifests on publish | Accepted |
| [0003](0003-presentation-3-first.md) | Presentation 3 first, with a Presentation 2 copy | Accepted |
| [0004](0004-coexist-with-core.md) | Run next to core's Image Service Manager and keep its data working | Accepted |
| [0005](0005-openseadragon-viewer.md) | OpenSeadragon for the main image; our own thumbnails | Accepted |
| [0006](0006-theme.md) | Theme: core default now, shared navy palette later | Proposed |
| [0007](0007-language-maps.md) | Store multilingual text as IIIF language maps | Proposed |

## Template

```
# NNNN. Title

Status: Proposed | Accepted | Superseded by NNNN
Date: YYYY-MM-DD

## Context
What problem or constraint forces a decision.

## Decision
What we will do.

## Consequences
What gets easier, what gets harder, what we have to watch.
```
