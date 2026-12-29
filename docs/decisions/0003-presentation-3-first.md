# 0003. Presentation 3 first, with a Presentation 2 copy

Status: Accepted
Date: 2026-12-29

## Context

IIIF Presentation 3.0 is the current version: language maps on every label, `structures` for ranges, `rights`, `requiredStatement`, `behavior`, `navDate`. Core and some viewers still read Presentation 2.1 (`sequences`, `ranges`/`within`, `attribution`, plain-string labels).

## Decision

Model and edit in Presentation 3 terms. On publish, generate both:

- `…/manifest` as Presentation 3 (the default URL);
- `…/manifest/v2` as Presentation 2.1, for older viewers and for core ([0004](0004-coexist-with-core.md)).

The Publish tab lists what Presentation 2 loses (for example, all languages but one in a label) before publishing.

## Consequences

- Multilingual labels and summaries work everywhere Presentation 3 is read.
- The generator has two outputs to test; both are checked in CI with IIIF's own libraries: iiif-prezi3 for 3 (its models come from the validator's schema) and iiif-prezi for 2.1 (the validator's 2.1 reader). See [manifests.md](../manifests.md).
- Some Presentation 3 features have no Presentation 2 equivalent; those losses are shown, not hidden.
