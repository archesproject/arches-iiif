# REST API

The screens use this API. It is built with Django REST framework and lives under `/api/iiif/` (with the language prefix, for example `/en/api/iiif/`, when the project uses one). The frontend client is [`src/arches_iiif/api.ts`](../arches_iiif/src/arches_iiif/api.ts); the response types are in [`types.ts`](../arches_iiif/src/arches_iiif/types.ts).

## Access

A user can call the API if they can view the **IIIF images** plugin (the same `view_plugin` permission that shows the page in the side navigation). Requests use the Arches session; changes need the `X-CSRFToken` header. Finer roles (for example, managing image servers) come with the screens that need them.

## Conventions

- Multilingual text is a IIIF language map: `{"en": ["Ledger"], "none": ["MS 42"]}` (see [decision 0007](decisions/0007-language-maps.md)).
- Lists are paged with `limit` and `offset` and return `{count, next, previous, results}`.
- `400` responses map field names to messages: `{"label": ["Expected a language map (an object)."]}`.
- `409` responses mean the change conflicts with the service's current state and carry a reason to show the user: `{"detail": "This image starts or ends a section. ..."}`.

## Endpoints

| Method and path | Does | Notes |
|---|---|---|
| `GET image-servers` | Lists image servers, default first | Not paged; read only for now |
| `GET services` | Lists services, most recently changed first | `search` matches the label in any language; default page 50, max 500 |
| `POST services` | Creates a service | |
| `GET services/<id>` | One service | Includes `image_count` and `cover_image_service_url` (the cover, or else the first image) |
| `PATCH services/<id>` | Changes a service | `thumbnail_image` and `start_image` must be the service's own images |
| `DELETE services/<id>` | Deletes a service and its images and sections | `409` while core annotations refer to any of its images |
| `GET services/<id>/images` | The service's images, in order | Default page 100, max 500 |
| `POST services/<id>/images` | Adds an image | `position` (1-based) inserts it there; omit it to add at the end |
| `GET services/<id>/images/<id>` | One image | |
| `PATCH services/<id>/images/<id>` | Changes an image | Setting `position` moves it. `image_service_url` can't change: core annotations refer to images by it |
| `DELETE services/<id>/images/<id>` | Removes an image and closes the gap | `409` if it starts or ends a section, or has core annotations |
| `POST services/<id>/images/reorder` | Sets the whole order | Body `{"image_ids": [...]}` listing every image once; `204` |

Sections and Other fields are added in the next PR.
