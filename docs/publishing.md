# Publishing

Edits in the tabs change a service's tables straight away, but viewers don't see them until the service is published. Publishing (`arches_iiif/publishing.py`) freezes the service as it is now into a numbered version, and the newest version is the one viewers load.

## What publishing does

`publish(service, user, base_url, note="")`, in one transaction, with the service row locked:

1. Refuses a service with a problem (`NotPublishable`; the API answers `409`): no images, since a IIIF manifest needs at least one canvas, or no title. See [Checks](#checks).
2. Builds both manifests under the service's public root (see [manifests.md](manifests.md)).
3. Saves them as a new `PublishedVersion`, numbered one more than the last, with who published it, when, and an optional note. Restoring a version (below) adds a version the same way.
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

## Checks

`arches_iiif/checks.py` checks a service for the Publish tab (`GET services/<id>/checks`). Each check is a code with counts, which the tab words; problems come first, then warnings, then notes, then checks that passed. A note says something worth knowing that isn't wrong, and is shown in grey without counting as a warning.

| Code | Level | When |
| --- | --- | --- |
| `no_images` | problem | The service has no images |
| `no_label` | problem | The service's title is blank in every language |
| `images_not_responding` / `images_respond` | warning / passed | An image's `info.json` didn't answer, or every one did. Lists the images that didn't |
| `images_without_label` / `images_labelled` | warning / passed | Images with no label; viewers show their number |
| `images_without_rights` / `images_with_rights` | warning / passed | Images with no rights; says whether the service has rights they fall back on |
| `images_without_summary` | warning | Images with no summary |
| `images_not_in_section` | info (note) | Images outside every top-level section, when there are sections. Allowed: they just aren't in the table of contents. *Show them* opens the Sections tab on the first run of them |
| `no_sections` | warning | 61 images or more and no sections |

Only problems stop publishing, and `publish()` checks them again itself. Images are checked by fetching `{image_service_url}/info.json`, four at a time, each with a 5-second timeout and the whole check with a 15-second deadline; an image still unanswered at the deadline counts as not responding. Image URLs often go through Arches' own image server proxy, so the check asks the server it runs on: a refused or reset connection is tried once more, which the Django development server needs when several requests arrive at once.

## Changes since the live version

`checks.changes()` (`GET services/<id>/changes`) builds the Presentation 3 manifest as publishing would now and compares it with the live version's:

- `service_changed`, with the manifest properties that differ (`label`, `rights`, …), in the order the Details tab shows them;
- `images_added`, `images_removed` and `images_changed`, by canvas ID, and `images_reordered` when the images both have are in another order;
- `sections_added`, `sections_removed` and `sections_changed`, by range ID; a section whose smaller sections change isn't counted as changed itself.

Before the first publish there is nothing to compare, and `changes` is `null`.

## Unpublished changes

While edits wait to be published, a library card's status row reads "Version 5 · edits waiting" over a full-width **Publish changes** button, which opens the service's Publish tab; the list view's Status column shows the same, and the service header shows the button beside its "Version 5 live" tag, on every tab but Publish. An up-to-date service reads "Version 2 · published 12 Dec", a draft "Draft · not published yet", and a linked service "Follows the partner’s manifest". Building every manifest would be too slow for the library, so the service keeps a flag, `has_unpublished_changes`:

- every edit sets it: `signals.py` catches each save or delete of the service, its images, sections, fields and field values, and `ordering.reorder_images` sets it itself, as a bulk update sends no signals. Saving only bookkeeping (core's copy, the partner check time, linking) doesn't;
- publishing clears it, and restoring an older version sets it, as the tables may now differ from what is live;
- `GET services/<id>/changes` corrects it with the exact comparison above, for an edit put back or a restored version that matches the tables.

In the browser, each write in `api.ts` reports the edit (`onServiceEdited`), so the header shows the tag without reloading the service; the Publish tab corrects it from the comparison too. A draft isn't tagged: all of it is unpublished.

## Previewing

`GET services/<id>/preview` builds both manifests as `publish()` would, from what is saved, and returns them without publishing or writing anything. It doesn't run the checks, so a service that couldn't be published yet still has a preview. The header's **Preview manifest** shows it.

## Viewing and restoring a version

Every version keeps both manifests as they were published. `GET services/<id>/versions/<number>` returns them, with what restoring that version would change for viewers: `checks.compare()` from the live version's Presentation 3 manifest to this one's, in the codes above (`null` for the live version itself).

`restore(service, number, user, note="")` publishes an older version again. In one transaction, with the service row locked, it:

1. Refuses the live version (`NotPublishable`; the API answers `409`). A version that doesn't exist is a `404`.
2. Saves a new `PublishedVersion`, numbered one more than the last, with that version's manifests unchanged and `restored_from` set to its number. Nothing is rebuilt, so the manifests are exactly what viewers saw before, and the checks don't run again.
3. Writes core's copy from that version's 2.1 manifest.

The service's tables aren't touched. Edits made since the restored version stay in the tabs and show as changes waiting, so publishing again brings them back. The list of versions keeps every version, including the one that was live before the restore.
