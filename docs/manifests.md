# Manifest generator

`arches_iiif/manifests.py` turns a service's tables into IIIF manifests. `build_v3(service, base_url)` returns a [Presentation 3](https://iiif.io/api/presentation/3.0/) manifest, the version we edit in ([ADR 0003](decisions/0003-presentation-3-first.md)).

It returns a plain dict and writes nothing. Publish (Phase 5) decides where it goes and which `base_url` is the service's public root. A manifest takes three queries, however many images it has.

## IDs

Canvases and ranges keep the ID they were imported with (`ServiceImage.canvas_id`, `Section.range_id`). Anything without one gets an ID under `base_url`:

| What | ID |
| --- | --- |
| Presentation 3 manifest | `{base_url}/manifest` |
| Canvas | `{base_url}/canvas/{image id}` |
| Annotation page | `{base_url}/canvas/{image id}/page` |
| Painting annotation | `{base_url}/canvas/{image id}/annotation` |
| Range | `{base_url}/range/{section id}` |

The image service ID (`ServiceImage.image_service_url`) is written unchanged. Core's annotations find an image by that value, so it must never change.

## What goes where

| Model | Presentation 3 |
| --- | --- |
| `label` | `label` (language map) |
| `summary` | `summary` |
| Other fields (`FieldValue`) | `metadata`, in field order |
| `required_statement` | `requiredStatement` |
| `rights` | `rights` |
| `nav_date` | `navDate` |
| `behavior` | `behavior` |
| `viewing_direction` | `viewingDirection` (only when not left to right) |
| `provider` | `provider` |
| `thumbnail_image` (else the first image) | `thumbnail` |
| `start_image` | `start` |
| Sections | `structures`: nested ranges |
| `extra_properties` | added after ours; ours win on a clash |

### Images

Each canvas holds one image. The image service block and the image size word follow the image's Image API version. That is the version of its image server; if it has no server, `/iiif/2/` in its URL means 2, and anything else means 3.

| Image API | Presentation 3 service | Full image URL |
| --- | --- | --- |
| 3 | `{"id", "type": "ImageService3", "profile": "level2"}` | `…/full/max/0/default.jpg` |
| 2 | `{"@id", "@type": "ImageService2", "profile": "level2"}` | `…/full/full/0/default.jpg` |

Thumbnails are `…/full/!300,300/0/default.jpg`.

### Sections

In Presentation 3, a range lists its contents in image order. A smaller section appears where its first image is. Images already inside an earlier smaller section are not listed again.

### Empty values

Languages with no strings are dropped. A label that ends up empty becomes `{"none": [""]}`, or `{"none": ["<position>"]}` for an image, so the manifest stays valid. Empty Other fields and summaries are left out.

## Tests

`tests/test_manifests.py` checks the generator in two ways:

- **Golden files.** `tests/fixtures/manifests/ledger.v3.json` is the reviewed output for a fixture that uses every property. After an intended change, rewrite them and review the diff:

  ```bash
  ARCHES_IIIF_UPDATE_GOLDEN=1 python -W default manage.py test tests.test_manifests --settings=tests.test_settings
  ```

- **IIIF's own models.** Output must load into the models of [iiif-prezi3](https://github.com/iiif-prezi/iiif-prezi3). Those models are generated from `iiif_3_0.json`, the JSON Schema that [IIIF's presentation validator](https://github.com/IIIF/presentation-validator) uses. iiif-prezi3 is an Apache-2.0 dev dependency, not a runtime one. We don't copy the schema file into this repo because its repository has no license.

iiif-prezi3's models don't check everything; for example, they accept a plain-string label. The golden files cover what they miss.
