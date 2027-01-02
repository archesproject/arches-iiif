# Partner services

A partner service is another organization's IIIF manifest, added to the library. Its images stay on the partner's image servers. Arches never copies or changes them. The code is in [`arches_iiif/partners.py`](../arches_iiif/partners.py).

## Linking or copying

A partner's manifest is read into the normal tables (services, images, sections, fields), in one of two ways:

- A **linked** service follows the partner's manifest. It is read only here: every change to it, its images, sections, fields or publishing is refused with `409` and a message suggesting an editable copy. It can still be removed. **Check now** fetches the manifest again and, if it changed, reads it in again in place of what was there.
- A **copy** is an editable service like any other. It keeps `source_url` to say where it came from, but Check now refuses it.

**Make an editable copy** turns a linked service into a copy. It stops following the partner, and nothing else changes.

Because both kinds use the normal tables, the library, the service pages and the manifest generator work the same for them. A service's `source_url`, `is_linked`, `source_version`, `source_checked_at` and `source_updated_at` say which kind it is and when it was last read. `source_hash` is the manifest's hash when it was last read, and Check now compares against it.

## Who can add them

Anyone who can use the IIIF images plugin can check, link, copy, Check now and make a copy. A partner's image servers that Arches doesn't know yet are added as **partner** servers, named after their host and owned by the manifest's first `provider`. Adding one this way doesn't need the `add_imageserver` permission ([Image servers](image-servers.md#who-can-manage-them)). A partner server can't take uploads or be the default, so this adds nothing that could be written to.

The same manifest can be added more than once. The preview lists the services already made from it in `existing`, so the screen can say so.

## What can be pasted

- The manifest's address.
- A viewer link with the manifest or a IIIF Content State in its `iiif-content` or `manifest` query parameter.
- A [IIIF Content State](https://iiif.io/api/content-state/1.0/) on its own: JSON (an object or a list), or base64url-encoded as the Content State API says. A Content State that points at part of a manifest (a canvas or a range) adds the whole manifest it is `partOf`.

Collections are refused: the user is asked to paste one of the manifests in it.

## Reading the manifest

Presentation 2.1 and 3 manifests are both read. The 2.1 reader is the importer's (`ManifestReader` in [`importer.py`](../arches_iiif/importer.py); see [Importing core's manifests](importer.md)). `V3Reader` in [`presentation3.py`](../arches_iiif/presentation3.py) reads Presentation 3:

- Each canvas's first painting annotation gives its image. In a `Choice`, the first item is used. Its image service may be Image API 2 or 3.
- Ranges become sections, and the manifest's `start` and `thumbnail` become the start and cover images when they name one of its canvases.
- Behaviors Arches doesn't know are dropped with a warning. A `navDate` that isn't a date is dropped with a warning.
- Properties Arches doesn't edit are kept in `extra_properties`, so the manifest Arches publishes still has them.

A manifest with no canvas that has a IIIF image service is refused, as Arches couldn't show it.

`POST partner-services/check` does the whole read inside a transaction and then rolls it back, so the preview's counts, images, servers and warnings are what adding it would give. After the rollback, each partner server is asked for one of its images, with this site's origin, to say whether it answers and whether it allows CORS. Viewers here need both, so the dialog warns when either is missing. Adding still works: the server may be down for a moment, and routing images through Arches comes later.

## On screen

On the New service form, the **Import a manifest by URL** tab holds the form (the library's first-run card links to it): paste or drop the address, **Check**, see what it gives, then **Link to it** or **Make an editable copy**. The new service opens once added. The library's **Source** filter shows services made here or partners' (linked and copied), and each card says which.

A linked service's page says so:

- The header has "Partner · read only" in place of the publishing status, and **Partner's manifest** (opens it) and **Make a copy** in place of Save.
- A note on every tab says who hosts it (the owner of its images' partner server, linking to that server), that changes are made by the partner, and when it was last checked.
- **Source** takes Publish's place: the partner's manifest, its format and rights, **Check now** and what it found, and **Make an editable copy**, which asks first and then opens the copy's Details tab. A link to Publish goes to Source, and back once it is a copy.
- Every other tab shows the service without its editing controls. Images can be browsed, filtered and selected, but not added, reordered, moved, removed or edited together, and an image's fields are read only. The Viewer shows the read-only image panel. Sections can be opened and their images viewed, but not changed; a note offers **Make an editable copy**. Details shows every field read only.

## Adding images from a manifest

**Add images › From a IIIF manifest** on an editable service's Images tab adds some of another manifest's canvases to it, rather than adding the manifest as a service. The code is in [`arches_iiif/manifest_images.py`](../arches_iiif/manifest_images.py), and it uses the same readers.

- `POST services/<id>/images/from-manifest/check` lists every canvas, numbered from 1 in the manifest's order, with its label, image service and size. A canvas without a IIIF image service is listed with none, and can't be added. The servers the images are on are checked as for a partner's service. Nothing is saved.
- `POST services/<id>/images/from-manifest` adds the chosen canvases, in the manifest's order, at the end or after a position, in one transaction. Each becomes an image with the canvas's label, summary, rights, required statement, `navDate`, behaviors and other properties. A canvas's `metadata` becomes image fields: one with the same label as a field the service already has uses it, and a new one is added after the service's own.
- The images stay on the partner's image server, added as a partner server (owned by the manifest's first provider) if Arches doesn't know it.
- The manifest's own title, summary, fields, sections, start and cover aren't read.
- Each new image gets a canvas ID under this service, not the partner's, so the same canvas can be added twice and the published manifest's canvas IDs stay its own.

The manifest is fetched again when adding, so what is added is what the manifest has then. If a chosen canvas can't be read (it has no size, say), nothing is added and the reason is shown. A linked service can't have images added (`409`).

## Adding images by address

**Add images › From image URLs** adds images by their IIIF addresses, one per line. The code is in [`arches_iiif/image_urls.py`](../arches_iiif/image_urls.py).

- A line may be an image service, its `info.json`, or a request for the image itself (`…/full/max/0/default.jpg`): the image service is what is added. Blank lines and repeats are skipped. At most 100 images are added at a time.
- `POST services/<id>/images/from-urls/check` fetches each image's `info.json`, eight at a time, and says its size or why it can't be added: no answer, or an `info.json` that doesn't describe a IIIF image. The servers the images are on are checked as for a partner's service. Nothing is saved.
- `POST services/<id>/images/from-urls` fetches them again and adds them, in the order given, at the end or after a position, in one transaction. Each starts with the label sent for it, and every one with the rights and date sent. If any address can't be read, nothing is added.
- An image is added at its address as given, so one reached through a proxy keeps the proxied address. An image on a server Arches doesn't know stays there, and the server is added as a partner server, with no owner.

An image on one of Arches' **local** servers is read as the server checks read it: through the server's internal address, on the site's own network. Any other address is fetched safely, as below.

## Fetching safely

Manifests and partner servers' `info.json` are fetched by [`arches_iiif/fetching.py`](../arches_iiif/fetching.py):

- `http` or `https` only. The request times out after 10 s, the response may be at most 20 MB, and at most 3 redirects are followed.
- An address whose host resolves to a private, loopback, link-local or other non-public IP is refused. Each redirect is checked again before it is followed. Otherwise anyone who can use the plugin could make the server fetch from the site's own network.

`ARCHES_IIIF_ALLOW_PRIVATE_SOURCES` (default: `DEBUG`) allows private addresses, for development against a local image server. Local servers added on the Image servers page are not affected: they are expected to be on the site's network. Testing a **partner** server goes through the same rule, and refuses a private address with the `unreachable` reason `private` ([Image servers](image-servers.md#testing-a-server)).

## Not yet

Checking linked services daily and updating them automatically, and partner logins, come later ([PLAN.md](PLAN.md)).
