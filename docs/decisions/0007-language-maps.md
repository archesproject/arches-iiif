# 0007. Store multilingual text as IIIF language maps

Status: Proposed
Date: 2026-12-29

## Context

Labels, summaries, required statements and Other field values can be in several languages. Arches core has `I18n_TextField`, which stores one string per language (`{"en": "Ledger"}`) and returns the string for the active language.

IIIF Presentation 3 uses language maps: each language has a **list** of strings, and the key `"none"` holds values that have no language, such as numbers or catalogue codes (`{"en": ["Ledger"], "none": ["MS 42"]}`). Imported manifests already use this shape, and metadata values often have several entries per language.

## Decision

Store these fields as plain `JSONField`s holding IIIF language maps, checked by `validate_language_map`. Don't use `I18n_TextField`.

## Consequences

- The manifest generator writes them out unchanged, and the importer reads them in unchanged, with no loss of `"none"` values or of multiple values.
- The API and the UI choose which language to show; nothing on the model returns "the current language's label". A small helper will do that for the UI and for core's Presentation 2 copy (which allows one value per language).
- `full_clean()` (or the API's serializers) must run for the validator to apply. Writing through `QuerySet.update()` skips it.
- These fields don't follow Arches' I18n conventions, so code that expects `I18n_TextField` behaviour won't work on them.
