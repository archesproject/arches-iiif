# Publishing

Edits in the tabs change a service's tables straight away, but viewers don't see them until the service is published. Publishing (`arches_iiif/publishing.py`) freezes the service as it is now into a numbered version, and the newest version is the one viewers load.

## What publishing does

`publish(service, user, base_url, note="")`, in one transaction, with the service row locked:

1. Refuses a service with no images (`NotPublishable`; the API answers `409`). A IIIF manifest needs at least one canvas.
2. Builds both manifests under the service's public root (see [manifests.md](manifests.md)).
3. Saves them as a new `PublishedVersion`, numbered one more than the last, with who published it, when, and an optional note.
4. Writes core's copy (below).

Publishing doesn't change the service's `updated_at`, so it doesn't move the service in the library's order.

## Addresses

The public root is `/iiif/services/<id>`, built with the site's default language prefix (for example `/en/`) whatever language the publisher uses, so IDs don't change between publishes.

| Address | Serves |
| --- | --- |
| `/iiif/services/<id>/manifest` | the live version's Presentation 3 manifest |
| `/iiif/services/<id>/manifest/v2` | the live version's Presentation 2.1 manifest |

Both answer anyone, without signing in, and allow any origin (`Access-Control-Allow-Origin: *`), since viewers on other sites load them. A service that has never been published answers `404`. The content type is `application/ld+json` with the version's context as its profile.

The service API gives both addresses as `manifest_url` and `manifest_v2_url`, before the first publish too, and the live version as `published_version` and `published_at`.

## Core's copy

So that core's viewer, annotations and `/manifest/<id>` keep working ([ADR 0004](decisions/0004-coexist-with-core.md)), publishing writes the Presentation 2.1 manifest into core's `iiif_manifests`:

- It updates the row linked to the service (`Service.core_manifest`). An imported service is linked to the row it came from, which keeps its address.
- Otherwise it uses the row whose `globalid` is the service's id, or creates one with that id at `/manifest/<id>`.
- It sets the row's `label` and `description` from the 2.1 manifest, and stores the manifest's hash in `Service.core_manifest_hash`, so a re-import sees the row as unchanged ([importer.md](importer.md)).

Image service IDs are written unchanged, so annotations made in core keep finding their images.

Deleting a service that has been published also deletes core's copy; the delete is refused while core annotations point at its images. Deleting a service that was imported but never published leaves core's row alone.

## Not yet

Checks before publishing, the list of changes since the live version, viewing and restoring an older version, and the Publish tab come in the next Phase 5 PRs ([PLAN.md](PLAN.md)). Restoring will publish an older version's manifests again as a new version.
