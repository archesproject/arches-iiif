# REST API

The screens use this API. It is built with Django REST framework and lives under `/api/iiif/` (with the language prefix, for example `/en/api/iiif/`, when the project uses one). The frontend client is [`src/arches_iiif/api.ts`](../arches_iiif/src/arches_iiif/api.ts); the response types are in [`types.ts`](../arches_iiif/src/arches_iiif/types.ts).

## Access

A user can call the API if they can view the **IIIF images** plugin (the same `view_plugin` permission that shows the page in the side navigation). Requests use the Arches session; changes need the `X-CSRFToken` header. Adding, changing and removing image servers also need Django's model permissions on image servers ([Image servers](image-servers.md#who-can-manage-them)).

## Conventions

- The screens' **+ Language** lists the languages from Arches core's own `/<language>/language` endpoint, not this API.
- Multilingual text is a IIIF language map: `{"en": ["Ledger"], "none": ["MS 42"]}` (see [decision 0007](decisions/0007-language-maps.md)).
- Lists are paged with `limit` and `offset` and return `{count, next, previous, results}`.
- `400` responses map field names to messages: `{"label": ["Expected a language map (an object)."]}`.
- A `summary` may hold bold, italic and links as HTML. Saving one cleans it: see [Manifests](manifests.md#summaries-with-formatting).
- `409` responses mean the change conflicts with the service's current state and carry a reason to show the user: `{"detail": "This image starts or ends a section. ..."}`.
- A linked partner service is read only: any change to it, its images, sections, fields or publishing is `409`. It can be deleted ([Partner services](partner-services.md)).

## Endpoints

| Method and path | Does | Notes |
|---|---|---|
| `GET image-servers` | Lists image servers: the default first, then local, then partners | Not paged. Each has `status` (`online`, `offline` or `unknown`), `last_check`, `service_count` and `image_count` |
| `POST image-servers` | Adds a server | Needs `add_imageserver`. The first local server becomes the default; making another the default moves it. A partner can't have an `upload_directory` or be the default. `sample_image`, from the check, is the image it is tested with until it has its own |
| `GET image-servers/<id>` | One server, with `services`: `[{id, label, image_count}]` | |
| `PATCH image-servers/<id>` | Changes a server | Needs `change_imageserver` |
| `DELETE image-servers/<id>` | Removes a server | Needs `delete_imageserver`. `409` while a service or image uses it |
| `POST image-servers/<id>/test` | Tests a saved server and keeps the result | Returns the server. See [Image servers](image-servers.md#testing-a-server) |
| `POST image-servers/check` | Tests a server before adding it; nothing is saved | Needs `add_imageserver`. `{kind, url, internal_url?, upload_directory?}`; `url` may be one of its images. Returns `{base_url, sample_image, api_version, checks, can_add}`; `sample_image` is the image `url` named, or `""` |
| `GET image-servers/setup` | What the user may do with servers, and a server found in Arches' settings | `{can_add, can_change, can_delete, suggested}`; `suggested` (`{name, kind, base_url, internal_url, upload_directory, api_version, is_arches_default}`) is `null` once added |
| `POST partner-services/check` | Reads a partner's manifest and says what adding it would give; nothing is saved | `{url}`: the manifest's address, a viewer link or a IIIF Content State. Returns `{manifest_url, presentation_version, label, summary, provider, rights, required_statement, image_count, section_count, images, servers, warnings, existing}`; `provider` is the first provider's name, or `""`; `images` are the first six; each of `servers` (`{base_url, api_version, image_count, server_id, kind, answers, cors_allowed}`) has `server_id` `null` if adding would add it as a partner server, and for a partner's server whether it answered for one of its images and lets browsers on this site load them (`null` for a server Arches manages); `existing` lists services already made from it. `400` with a reason in `url` if it can't be read. See [Partner services](partner-services.md) |
| `POST partner-services` | Adds a partner's manifest as a service | `{url, mode}`, `mode` `link` or `copy`. Returns the service with `warnings` (`201`) |
| `POST services/<id>/source/check` | Check now: reads a linked service's manifest again if it changed | `{changed: false}`, or `{changed: true, before, after, warnings}` with `{images, sections}` counts. `409` if it isn't linked or the manifest can't be read |
| `POST services/<id>/source/copy` | Makes a linked service an editable copy | Returns the service. `409` if it isn't linked |
| `GET services` | Lists services, most recently changed first (ties by id) | `search` matches the label or summary in any language, or an image's file name; `source` `hosted` (made here) or `remote` (from a partner's manifest, linked or copied); `status` `draft` (never published), `waiting` (published, with edits since), `current` (published and up to date) or `linked` (follows a partner's manifest); default page 50, max 500 |
| `POST services` | Creates a service | |
| `GET services/<id>` | One service | Includes `image_count`, `section_count` (top-level sections), `cover_image_service_url` (the cover, or else the first image), `published_version` and `published_at` (the live version, `null` before the first publish), `manifest_url` and `manifest_v2_url` (where viewers load it; see [Publishing](publishing.md)), and `source_url`, `is_linked`, `source_version` (`2` or `3`), `source_servers` (`[{id, name, kind, owner}]`, the servers its images are on), `source_checked_at` and `source_updated_at` for a partner's service, and `site_provider` (the provider a service without its own gets, from `ARCHES_IIIF_PROVIDER`; see [Manifests](manifests.md#provider)), and `max_zoom` (how far viewers may zoom, as a multiple of full size, from `IIIF_MAX_ZOOM`; the same for every service; see [Zooming](design/README.md#zooming)), and `annotations` (`{image_count, resource_count}`: its images that core annotations point at, and the resources those annotations are in; while `image_count` isn't 0 the service can't be deleted) |
| `GET services/<id>/neighbours` | Where the service is in the library's order | `{position, count, previous, next}`; `previous` and `next` are `{id, label}`, wrap around, and are `null` when it is the only service |
| `PATCH services/<id>` | Changes a service | `thumbnail_image` and `start_image` must be the service's own images. `provider` is `null` (use the site's) or a list of Agents, each with a `label` language map and any `homepage` addresses starting with `http://` or `https://` |
| `DELETE services/<id>` | Deletes a service and its images and sections | `409` while core annotations refer to any of its images. Core's copy goes too if the service was published |
| `GET services/<id>/images` | The service's images, in order | Default page 100, max 500 |
| `POST services/<id>/images` | Adds an image | `position` (1-based) inserts it there; omit it to add at the end |
| `GET services/<id>/images/<id>` | One image | |
| `PATCH services/<id>/images/<id>` | Changes an image | Setting `position` moves it. `image_service_url` can't change: core annotations refer to images by it |
| `DELETE services/<id>/images/<id>` | Removes an image and closes the gap | `409` if it starts or ends a section, or has core annotations |
| `POST services/<id>/images/from-urls/check` | Says what each image address gives; nothing is saved | `{urls}`: image services, their `info.json`, or image requests; blank lines and repeats are skipped, at most 100. Returns `{images, servers}`; each image is `{address, width, height, api_version, error}`, with `address` the image service and `error` `""` when it can be added; `servers` as for `partner-services/check`. `400` with a reason in `urls` if there is none or too many |
| `POST services/<id>/images/from-urls` | Adds images by their IIIF addresses | `{images, after_position?, rights?, nav_date?}`: `images` is `[{url, label?}]`, `label` a language map; `after_position` as for `from-manifest`. Returns `{images, servers_added}` (`201`). `400` with the first address that can't be read in `urls`; nothing is added then. See [Partner services](partner-services.md#adding-images-by-address) |
| `POST services/<id>/images/from-manifest/check` | Lists another manifest's canvases, to choose which to add; nothing is saved | `{url}`, as for `partner-services/check`. Returns `{manifest_url, presentation_version, label, provider, canvases, servers}`; each canvas is `{number, label, image_service_url, width, height}`, numbered from 1, with `image_service_url` `null` if it has no IIIF image service; `servers` as for `partner-services/check`. `400` with a reason in `url` if it can't be read |
| `POST services/<id>/images/from-manifest` | Adds canvases of another manifest as images | `{url, canvases, after_position?}`: the canvases' numbers, and the position they go after (`0` for the start; omit or `null` for the end). Returns `{images, warnings, servers_added}` (`201`); `servers_added` are the base URLs of partner servers added for them. `400` with a reason in `url` if none of the chosen canvases has an image or one can't be read; nothing is added then. See [Partner services](partner-services.md#adding-images-from-a-manifest) |
| `POST services/<id>/images/upload` | Uploads an image file and adds it | Multipart: `file`, and optional `position`, `image_server`, `label` (a JSON-encoded language map), `rights`, `nav_date`. Returns the new image (`201`). `400` with a reason in `file` if it isn't a JPEG, PNG, TIFF or JPEG 2000 image, or no image server takes uploads. See [Uploading images](uploads.md) |
| `POST services/<id>/images/reorder` | Sets the whole order | Body `{"image_ids": [...]}` listing every image once; `204`. `409` if the order would put a section's last image before its first, or take an inner section outside its parent |
| `GET services/<id>/sections` | All sections, in tree order | Not paged. Ordered by first image, longer first on ties; each has `parent`, `first_position` and `last_position` |
| `POST services/<id>/sections` | Adds a section | `first_image`, `last_image`, optional `parent`. `400` if it doesn't fit inside its parent |
| `PUT services/<id>/sections` | Replaces all of a service's sections, in one transaction | `{sections: [...]}`, each with a `key`, its `parent`'s key (or `null`), `first_image`, `last_image`, descriptive fields and `field_values` (`{definition, value}`); an `id` brings back a section with that id, keeping its `range_id` (as Undo does), and `extra_properties` are kept from an import. Parents may come after the sections inside them. A problem with one section is reported as `sections[<index>]`, with the tree as a whole as `sections`; nothing changes. Returns the new sections in tree order. Sections also show their `extra_properties`, read only |
| `PATCH services/<id>/sections/<id>` | Changes a section | Moving an edge is refused if a smaller section inside would fall outside |
| `DELETE services/<id>/sections/<id>` | Deletes a section; its images stay | `?children=keep` (default) moves the sections inside it up a level; `?children=delete` deletes them too |
| `POST services/<id>/sections/<id>/indent` | Puts it inside the section just above it at the same level | Returns `{section, parent_grew}`; that section's end moves to hold it if needed. `409` if there is no section above |
| `POST services/<id>/sections/<id>/outdent` | Moves it up a level | `409` at the top level |
| `GET services/<id>/fields` | The service's Other fields, by level then position | Not paged. `filled_count` is how many images or sections have a value |
| `POST services/<id>/fields` | Adds a field at a level (`service`, `section` or `image`) | Numbered after the level's last field |
| `PATCH services/<id>/fields/<id>` | Renames a field | `level` can't change |
| `DELETE services/<id>/fields/<id>` | Deletes a field and all its values | |
| `GET services/<id>/field-values` | Values, filtered by `definition`, `image` or `section` | Paged like images |
| `PUT services/<id>/field-values` | Sets one value: `{definition, image?, section?, value}` | `201` new, `200` changed; an empty `value` (`{}`) removes it (`204`). The target must match the field's level |
| `POST services/<id>/publish` | Publishes the service as its next version, which goes live at once | Optional `{note}`. Returns the version (`201`). `409` if the service has a problem (no images, or no title). Also writes core's copy; see [Publishing](publishing.md) |
| `GET services/<id>/checks` | What the Publish tab checks | `{checks: [{code, level, count?, total?, image_ids?, service_has_rights?}]}`, problems first. Fetches each image's `info.json`, so it can take a few seconds. See [Publishing](publishing.md#checks) |
| `GET services/<id>/changes` | What publishing now would change since the live version | `{live_version, changes: [{code, count?, properties?}]}`; `changes` is `null` before the first publish |
| `GET services/<id>/preview` | The manifests publishing now would make, from what is saved | `{manifest_v3, manifest_v2}`, built as publishing builds them. Nothing is published or written, and there are no checks |
| `GET services/<id>/versions` | The published versions, newest (live) first | Not paged. `{id, number, note, restored_from, published_by, published_at}`; `published_by` is the user's name, or `null`; `restored_from` is the version a restore published again, or `null` |
| `GET services/<id>/versions/<number>` | One version, with `manifest_v3`, `manifest_v2` and `changes_from_live` | `changes_from_live` lists what restoring it would change for viewers, as `changes` codes; `null` for the live version. See [Publishing](publishing.md#viewing-and-restoring-a-version) |
| `POST services/<id>/versions/<number>/restore` | Publishes that version's manifests again, as the next version, which goes live at once | Optional `{note}`. Returns the new version (`201`). `409` for the live version. The service's edits aren't changed. Also writes core's copy |

The live version's manifests are served outside the API, to anyone: `/iiif/services/<id>/manifest` (Presentation 3) and `/iiif/services/<id>/manifest/v2` (2.1). See [Publishing](publishing.md).
