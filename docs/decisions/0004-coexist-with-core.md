# 0004. Run next to core's Image Service Manager and keep its data working

Status: Accepted
Date: 2026-12-29

## Context

Core's Image Service Manager (`/plugins/image-service-manager`) stores manifests in `iiif_manifests`. Other core features read that table:

- the `/manifest/<id>` API and `/iiifmanifest` list API;
- the IIIF viewer and annotation widget;
- saved annotations (`vw_annotations.canvas`), which point at a canvas's **image service ID**. Core refuses to delete a manifest whose canvases have annotations.

If arches-iiif replaced the page or the data at once, existing annotations and viewers would break.

## Decision

1. **New page, new slug.** arches-iiif registers its own plugin, `arches-iiif` ("IIIF images"). Core's page stays until arches-iiif can replace it; then a later release hides it.
2. **Import keeps IDs.** The importer copies each `iiif_manifests` row into the new tables, keeping its `globalid`, its URL and every canvas's image service ID and canvas ID. Running it again never duplicates: rows unchanged since the import are skipped, and rows changed in core since are reported and replaced only when asked (`--update`), because replacing loses edits made in arches-iiif.
3. **Publish writes core's copy.** Publishing a service also writes its Presentation 2 manifest into `iiif_manifests` (creating or updating the row linked to that service), so core's viewer, annotation widget and `/manifest/<id>` keep working.
4. **Annotation-safe deletes.** Removing an image or a service is refused while annotations point at it, matching core's rule.

## Consequences

- Existing annotations and links keep working through the switch-over.
- Published manifests exist in two places until core's manager is retired; only publishing writes core's copy, and that path is tested.
- Edits made in core's old manager after import aren't seen by arches-iiif. The importer reports rows changed since the last import, and the README tells sites to stop using the old page once they import.
