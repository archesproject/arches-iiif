# Manifest generator

`arches_iiif/manifests.py` turns a service's tables into IIIF manifests:

- `build_v3(service, base_url)` returns a [Presentation 3](https://iiif.io/api/presentation/3.0/) manifest. This is the version we edit in.
- `build_v2(service, base_url, language=None)` returns a [Presentation 2.1](https://iiif.io/api/presentation/2.1/) copy, for older viewers and for core's `iiif_manifests` table ([ADR 0003](decisions/0003-presentation-3-first.md), [ADR 0004](decisions/0004-coexist-with-core.md)).

Both return plain dicts and write nothing. [Publishing](publishing.md) stores them as a version, with `base_url` set to the service's public root, `/iiif/services/<id>`. A manifest takes three queries, however many images it has.

## IDs

Canvases and ranges keep the ID they were imported with (`ServiceImage.canvas_id`, `Section.range_id`). Anything without one gets an ID under `base_url`:

| What | ID |
| --- | --- |
| Presentation 3 manifest | `{base_url}/manifest` |
| Presentation 2.1 manifest | `{base_url}/manifest/v2` |
| Canvas | `{base_url}/canvas/{image id}` |
| Annotation page (3 only) | `{base_url}/canvas/{image id}/page` |
| Painting annotation | `{base_url}/canvas/{image id}/annotation` |
| Range | `{base_url}/range/{section id}` |

Both versions use the same canvas and range IDs. The image service ID (`ServiceImage.image_service_url`) is written unchanged into both. Core's annotations find an image by `images[0].resource.service["@id"]` in the 2.1 copy, so that value must never change.

## What goes where

| Model | Presentation 3 | Presentation 2.1 |
| --- | --- | --- |
| `label` | `label` (language map) | `label` (one string, see below) |
| `summary` | `summary` | `description` |
| Other fields (`FieldValue`) | `metadata`, in field order | `metadata`, one string each |
| `required_statement` | `requiredStatement` | `attribution` (the value only) |
| `rights` | `rights` | `license` |
| `nav_date` | `navDate` | `navDate` |
| `behavior` | `behavior` | `viewingHint`: the first of `individuals`, `paged`, `continuous`, `non-paged`, `facing-pages` |
| `viewing_direction` | `viewingDirection` (only when not left to right) | `viewingDirection` (same) |
| `provider` (else the site's, see [Provider](#provider)) | `provider` | none |
| `thumbnail_image` (else the first image) | `thumbnail` | `thumbnail` |
| `start_image` | `start` | `sequences[0].startCanvas` |
| Sections | `structures`: nested ranges | `structures`: a flat list of ranges |
| `extra_properties` | added after ours; ours win on a clash | none |

Presentation 2.1 has plain strings instead of language maps. Each map gives one string, in this order of preference: the requested language (the site's `LANGUAGE_CODE` by default), then `none`, then the first language present. Several strings are joined with `; `. The Publish tab will list what the 2.1 copy loses: other languages, `provider`, behaviors with no 2.1 hint, and imported extra properties.

### Summaries with formatting

IIIF lets a summary be HTML when it starts with `<` and ends with `>`; anything else is plain text. arches-iiif keeps a small part of what IIIF allows: `b`, `i`, `a` (with an `http`, `https` or `mailto` address), `br` and `p`. Saving a summary of a service, image or section cleans each string (`summary_html.py`):

- Other tags go but keep their text. `strong` and `em` become `b` and `i`.
- `script`, `style` and similar elements go with their content. Attributes go, apart from a link's address. A link to any other kind of address loses its tag.
- HTML that doesn't start and end with a tag is wrapped in `<p>`, so viewers read it as HTML. If no tags are left, the summary is plain text again.

Plain text is saved as it is. Both manifest versions carry the same HTML: Presentation 2.1 allows it in `description` too. The editors take the `<p>` wrapper off for editing and put it back when saving (`utils/summary-html.ts`). The Library shows a summary's words without the tags.

### Provider

`provider` says who provides the images: a list of IIIF Agents, each with a `label` and usually a `homepage`. The Details tab sets the first agent's name and homepage and keeps anything else on it, such as an imported logo. A service without its own provider gets the site's, from the `ARCHES_IIIF_PROVIDER` setting:

```python
ARCHES_IIIF_PROVIDER = {
    "name": "Example Museum",  # or a language map: {"en": ["Example Museum"]}
    "homepage": "https://museum.example.org",  # optional
}
```

Without the setting, or with a blank name, such a service has no provider. An agent without an `id` gets one when the manifest is built: `<manifest>/provider` for the first agent, `/provider/2` and so on for the others. A homepage's `id` is its address.

### Images

Each canvas holds one image. The image service block and the image size word follow the image's Image API version. That is the version of its image server; if it has no server, `/iiif/2/` in its URL means 2, and anything else means 3.

| Image API | Presentation 3 service | Full image URL |
| --- | --- | --- |
| 3 | `{"id", "type": "ImageService3", "profile": "level2"}` | `…/full/max/0/default.jpg` |
| 2 | `{"@id", "@type": "ImageService2", "profile": "level2"}` | `…/full/full/0/default.jpg` |

Thumbnails are `…/full/!300,300/0/default.jpg`. The 2.1 copy writes `"@type": "oa:Annotation"` and `"motivation": "sc:painting"`. Core writes `oa.Annotation` (a typo the 2.1 validator rejects) and `unknown`; neither value is read by core's annotations.

### Sections

In Presentation 3, a range lists its contents in image order. A smaller section appears where its first image is. Images already inside an earlier smaller section are not listed again. In 2.1, every range lists all its canvases, plus the IDs of the ranges directly inside it.

### Empty values

Languages with no strings are dropped. A label that ends up empty becomes `{"none": [""]}`, or `{"none": ["<position>"]}` for an image, so the manifest stays valid. Empty Other fields and summaries are left out.

## Tests

`tests/test_manifests.py` checks the generator in three ways:

- **Golden files.** `tests/fixtures/manifests/ledger.v3.json` and `ledger.v2.json` are the reviewed output for a fixture that uses every property. After an intended change, rewrite them and review the diff:

  ```bash
  ARCHES_IIIF_UPDATE_GOLDEN=1 python -W default manage.py test tests.test_manifests --settings=tests.test_settings
  ```

- **IIIF's own libraries.**
  - Presentation 3 output must load into the models of [iiif-prezi3](https://github.com/iiif-prezi/iiif-prezi3). Those models are generated from `iiif_3_0.json`, the JSON Schema that [IIIF's presentation validator](https://github.com/IIIF/presentation-validator) uses.
  - Presentation 2.1 output must pass the reader in [iiif-prezi](https://github.com/iiif-prezi/iiif-prezi), which is what the validator itself runs for 2.1.
  - Both libraries are Apache-2.0 dev dependencies, not runtime ones. We don't copy the schema file into this repo because its repository has no license.
  - iiif-prezi needs PyLD 1.x; it fails with PyLD 2. Core pins `PyLD==1.0.5`, so this holds while core does.
- **Core compatibility.** Image service IDs and canvas IDs are compared between versions and with the fixture.

iiif-prezi3's models don't check everything; for example, they accept a plain-string label. The golden files cover what they miss.
