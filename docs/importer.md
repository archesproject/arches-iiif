# Importing core's manifests

Sites that already use core's Image Service Manager have their manifests in core's `iiif_manifests` table. The importer copies them into arches-iiif's tables, so they can be edited with the new screens. Core's rows are not changed ([ADR 0004](decisions/0004-coexist-with-core.md)).

```bash
python manage.py arches_iiif_import                 # dry run: report only
python manage.py arches_iiif_import --commit        # import
python manage.py arches_iiif_import --commit --manifest <globalid>   # one manifest
```

A dry run does the whole import inside a transaction and then rolls it back. Its report is exactly what `--commit` would do.

`--language fr` sets the language of plain-text labels and descriptions. Presentation 2.1 doesn't say what language they are in, so by default the site's `LANGUAGE_CODE` is used.

## What is kept

Each row becomes a service with the same ID as the row's `globalid`, linked to the row (`Service.core_manifest`).

- **Canvas IDs** are kept (`ServiceImage.canvas_id`), as are **image service IDs** (`image_service_url`) and **range IDs** (`Section.range_id`). Core's annotations find an image by its image service ID, so they keep working; the tests check that the Presentation 2.1 manifest generated after an import has the same canvas and image service IDs as core's row.
- An image is matched to an image server when its URL starts with the server's `base_url`. The rest of the URL becomes its `file_name`.

| Presentation 2.1 | arches-iiif |
| --- | --- |
| `label`, `description` | `label`, `summary` |
| `attribution` | `required_statement` (label "Attribution") |
| `license` (a URL) | `rights` |
| `viewingDirection` | `viewing_direction` |
| `viewingHint` | `behavior` (hints with a IIIF 3 behavior) |
| `metadata` | Other fields: one field per label, shared across the images of a service |
| `sequences[0].canvases` | images, in order |
| `sequences[0].startCanvas` | `start_image` |
| `structures` | sections |

Ranges become sections running from their first to their last canvas. A range's children come from its `ranges` and `members` lists or from the children's `within`. A range covers its own canvases and its children's, so a child always fits inside its parent.

## What is reported, not imported

The report lists, for each row:

- canvases with no IIIF image service (left out) or with more than one image (the first is kept);
- licenses that aren't URLs (core writes `TBD`, which is ignored silently);
- the manifest's `logo`;
- viewing hints with no IIIF 3 behavior, such as `top`;
- ranges with no imported canvases, ranges that skip canvases (imported as one run), and ranges that are inside themselves;
- rows that can't be imported: no manifest, not Presentation 2, no sequence, or values the models refuse. Nothing is written for these rows.

## Running it again

Each service stores a SHA-256 hash of the manifest it was imported from (`Service.core_manifest_hash`). On a second run:

| Row | Result |
| --- | --- |
| Not imported yet | `new`: imported |
| Same as when imported | `unchanged`: left alone, including any edits made in arches-iiif |
| Changed in core since | `changed in core`: reported, left alone |
| Changed in core, with `--update` | `updated`: the service's images, sections and Other fields are replaced from core's row. Edits made in arches-iiif to that service are lost. |

After importing, sites should stop editing in core's old page; the README says so. [Publishing](publishing.md) writes core's row from arches-iiif and stores the new hash, so its own copy isn't reported as "changed in core".

## The reader

Reading a 2.1 manifest is `ManifestReader` in [`importer.py`](../arches_iiif/importer.py). `RowImporter` adds what is particular to core's rows: the link to the row and its hash. [Partner services](partner-services.md) use `ManifestReader` for partners' 2.1 manifests and `V3Reader`, its Presentation 3 subclass, for theirs.
