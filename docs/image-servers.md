# Image servers

An image server delivers a service's images through the IIIF Image API: the zoomable tiles viewers ask for. Arches doesn't serve images itself; it stores which servers exist (`ImageServer`) and which server each image comes from.

There are two kinds:

- **Local** servers are run for this Arches, such as Cantaloupe. Uploads go to one that has an **upload directory** ([Uploading images](uploads.md)); the **default** server takes them when none is chosen.
- **Partner** servers are another organization's. Arches only reads from them: it never uploads, changes or deletes their images. Services can still use their images. A partner server can't have an upload directory or be the default.

## Addresses

- `base_url` is the address viewers and manifests use. It becomes part of each image's service ID, which core's annotations refer to, so changing it doesn't change existing images.
- `internal_url` is where Arches reaches the server, when that differs: a Cantaloupe at `http://localhost:8182/iiif/3/` that browsers reach through core's proxy at `https://arches.example.org/iiifserver/iiif/3/`. Arches uses it when testing the server, and when reading an image's size while adding images by address. Manifests and viewers always use the base URL.

## Who can manage them

Anyone who can use the IIIF images plugin can see the servers and test them. Adding, changing and removing one need Django's `arches_iiif.add_imageserver`, `change_imageserver` and `delete_imageserver` permissions. Superusers have them, and a site can give them to a group in Django's admin, which works the same under either of Arches' permission frameworks. `GET image-servers/setup` says which the user has, so the page can show or disable its controls.

Adding a partner's service adds the partner servers its images are on, without these permissions ([Partner services](partner-services.md#who-can-add-them)).

A server that a service, or any image, uses can't be removed (`409`): those images would lose their server.

## Testing a server

`arches_iiif/server_checks.py` tests a server, before adding it (`POST image-servers/check`, nothing saved) or once saved (`POST image-servers/<id>/test`, which keeps the result as `last_check` and `last_checked_at`, and so the server's `status`).

The IIIF Image API has no request for a whole server, only for one image's `info.json`, so a test asks for an image:

1. When checking a new server, the address given may be one of its images (or that image's `info.json`), as people often copy one from a viewer. If it answers as an image, the server's base URL is the folder above it.
2. A saved server is tested with one of its images, if it has any, reached through `internal_url` when set. Until it has images, it is tested with its `sample_image`: the image named when it was added, which the check returns as `sample_image`. A partner added from one of its images keeps reporting its Image API version this way.
3. Otherwise the test can only ask the base URL whether the server answers.

| Code | Level | Meaning |
| --- | --- | --- |
| `reachable` / `unreachable` | passed / problem | It answered (with how many ms), or not: timed out after 10 s, no answer, a 5xx status, or (partners only) a private address. A server that doesn't answer can't be added |
| `image_api` / `image_api_unknown` | passed / warning | The Image API version and compliance level the image's `info.json` declares; unknown when there was no image to ask for |
| `login_needed` / `no_login` | warning / passed | The image asked for a login (401 or 403), or its `info.json` lists an authorization service |
| `cors_allowed` / `cors_blocked` | passed / warning | Partners only: whether the server lets browsers on this site load its images. Without it viewers fail; routing them through Arches comes later |
| `folder_writable` / `folder_missing` / `folder_not_writable` | passed / warning | Local servers with an upload directory: whether Arches can write there |

A server's `status` is `online` or `offline` from its last test, or `unknown` before the first.

A partner server is tested the way partners' manifests are fetched ([Partner services](partner-services.md#fetching-safely)): an address on a private network is refused, unless `ARCHES_IIIF_ALLOW_PRIVATE_SOURCES` is set (default: `DEBUG`), and redirects aren't followed. Local servers are expected to be on the site's network, so they aren't limited this way.

## The server in Arches' settings

Core's settings already name a Cantaloupe server: `CANTALOUPE_HTTP_ENDPOINT` (default `http://localhost:8182/`), which core serves to browsers under `/iiifserver/`, and `CANTALOUPE_DIR`, its folder. `GET image-servers/setup` suggests it, with Image API 3, until a server at either address is added. The setting has a default, which projects copy into their own settings, so the server may not exist: `is_arches_default` says the setting still has core's value, and the first-run screen tests the server before adding it.

The first local server added becomes the default.

## The Image servers page

The app bar's **Image servers** tab (`/plugins/arches-iiif/servers`, or `…/servers/<id>` for one server) lists the servers Arches manages and partners' servers, and shows the one picked:

- **Connection**: the checks from its last test. Opening the page tests every server, so the statuses are current; **Test connection** tests the one shown again.
- Its name and addresses, Image API version and, for a local server, its upload folder and whether it is the default; for a partner, its owner and contact. **Save** sends only what changed.
- **What Arches can do here**: serve its images, upload to it (local servers with an upload folder) and, never, delete files: removing an image or a server leaves the files in place.
- **Used by**: the services that use it, linked to each, 25 at a time with **Show more** (`GET image-servers/<id>/services`). The filter (by title, once typing pauses) and the order (A to Z, Z to A, newest, oldest) are the API's, so they cover every service, not just those loaded. **Remove** is offered only when none does.
- **Add image server** asks which kind, checks the address (an image's address is fine) and shows the results; a server that doesn't answer can't be added. For a local server the public URL can differ from the address checked, which is then kept as `internal_url`.

Those without the permissions above see the same page read only, with a note saying so. The app bar's badge says how many servers are online, or "Not set up" when there are none.

## First run

Until there is a server Arches manages, the screens say what uploading waits for:

- The empty library's **Use your own images** says it needs an image server. Administrators (those who may add servers) get **Set up an image server**, step 1 of 2; others are told an administrator needs to, and **Ask an administrator** is shown disabled until a later release. **Link a partner's IIIF manifest** needs no server.
- The Image servers page offers the server from Arches' settings (**Found in your Arches settings**): its address, folder and public address through core's proxy. **Test and add** checks it and adds it only if it answers, as the default; if it doesn't, the checks say why. Below, two cards open the Add dialog on either kind. Once the first server Arches manages is added, a banner says it is the default and links to creating a service.
- The New service form explains the missing server in place of the server choice, dims the drop area, and disables **Create image service**. If the server list couldn't be loaded, it doesn't guess: the form works as before.

## Not yet

Daily reachability checks, partner logins and routing a partner's images through Arches when it doesn't allow CORS come later ([PLAN.md](PLAN.md)).
