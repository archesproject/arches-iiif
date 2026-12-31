# Delivery plan

Arches IIIF is built in phases. Each phase is a series of small pull requests (see [CONTRIBUTING.md](../CONTRIBUTING.md)), and each PR leaves the application working in a project so it can be tried as it grows.

The first release is **Phases 0–5**: image services built from your own image server. Partner services (Phase 6) and the later items follow.

## Phase 0: Repository setup

One PR, no features.

- Scaffold from Arches core's application template (`arches-admin startapp`): pyproject, webpack, vitest, eslint, prettier, pre-commit, GitHub Actions.
- README, CONTRIBUTING, the Vue style guide (AGENTS.md), this plan, the first decision records and the screen inventory.
- A migration that registers an empty **IIIF images** page at `/plugins/arches-iiif`, next to core's Image Service Manager.

## Phase 1: Data and manifests (backend only)

1. **Models and migrations:** Service, ServiceImage (ordered), Section (tree), FieldDefinition and FieldValue (multilingual; service, section and image level), ImageServer, PublishedVersion. See [ADR 0002](decisions/0002-structured-data-model.md).
2. **REST API** with paging (services can hold hundreds of images) and shared TypeScript types, in two PRs:
   - 2a: image servers (read only), services, images (insert, move, reorder, delete).
   - 2b: sections (including delete with "keep the smaller sections") and Other fields.
3. **Manifest generator** for Presentation 3 and 2, tested against stored example manifests and IIIF's own libraries (the ones the IIIF validator is built on). See [ADR 0003](decisions/0003-presentation-3-first.md) and [manifests.md](manifests.md).
4. **Importer** from core's `iiif_manifests` table, with a dry-run report. Canvas IDs are kept so existing annotations still match. See [ADR 0004](decisions/0004-coexist-with-core.md) and [importer.md](importer.md).

## Phases 2–6: Screens

| Phase | Delivers | Design boards |
|---|---|---|
| 2 | Library page; service header (tabs, previous/next service); Images tab with size bands (1, 2–12, 13–60, 61+ images); upload | Main, Svc*Images |
| 3 | Viewer tab: OpenSeadragon for the main image, our own thumbnail strip and overview bar, edit-as-you-go panel; services of 1–12 images then open on it | Svc*Viewer |
| 4 | Sections tab (outline tree: indent, outdent, delete with options, create from labels); Details tab with Other fields | Svc*Sections, Svc*Details |
| 5 | Publish tab: checks, versions, manifest URLs, copy to core's table for annotations (and store its hash, so a re-import doesn't see it as changed) | Svc*Publish |
| 6 | Image servers page, first-run setup, partner services (link or copy) | Srv*, First*, Remote* |

Phase 2 is a stack of PRs:

1. App bar, library page (gallery or list, search, paging, delete, the first-visit "Get started" panel) and the New image service form, in the boards' palette (ADR 0006). Controls that later phases switch on are shown disabled.
2. Service header: back link, service switcher, status, previous/next service, tabs (each tab a route; tabs for later phases shown disabled).
3. Images tab, in two PRs:
   - 3a: the grid in its size bands, selection, paging (61+ images), search, Section and Missing filters, drag to reorder, Move to… and Remove. Every image record is loaded once and filtered in the browser.
   - 3b: the side panel: metadata coverage, editing one image, bulk edit. Edits go through the existing image and field-value endpoints: one image saves when you press Save; bulk edit changes the selected images one at a time and reports any it couldn't change. Text is edited in the language the field shows (the Arches language, else "none", else the first language), and the other languages are kept.
4. Uploading images, in two PRs:
   - 4a: the upload endpoint. Files are written to the default local image server's upload directory under a new, unique name, sized from their header with Pillow, and added at the end or at a position ([Uploading images](uploads.md)). Plus the API client, with upload progress.
   - 4b: the Add images dialog (Upload files; adding from a manifest or image URLs is shown disabled), opened from Add images, the add tile or the one-image add area, or by dropping files on them. New images go at the end or after the selected image and can start with labels from their file names, rights and a date. Files upload one at a time; a file that fails doesn't stop the rest, and the dialog stays open to show why. Afterwards the tab shows just the new images ("Just added") under a status banner. Putting them in a section waits for the Sections tab.

Phase 3, the Viewer tab, is four PRs:

- 3a: the tab itself. OpenSeadragon shows the current image, with our own toolbar (zoom, fit, rotate, full screen, previous and next image) and its navigator; a strip of thumbnails runs under it; the side panel edits the image on screen. The image is in the address (`?image=3`), and double-clicking a card on the Images tab opens it here. Services of 1–12 images open on this tab. Copying a link to the view waits for publishing.
- 3b: services of 13 or more images: the Images tab's filter carried into the Viewer, the whole strip with missing metadata marked and filtered-out images faded, the overview bar for 61+ images, and a panel to fix each image as you go (Save, Save and next).
- 3c: the Contents panel from existing sections (13 or more images), and setting the cover and the image a service opens at from the image on screen.
- 3d: One or Two pages for paged services, pairing pages as IIIF viewers do (the first page alone, then 2–3, 4–5…; `non-paged` and `facing-pages` images on their own), and a field to set an image's behavior in the two-page view.

Phase 4 is five PRs:

- 4a: the Sections tab, on every service. The outline tree of sections (IIIF ranges) in image order, nested, with the sections inside one hidden or shown. The selected section can be indented into the one above, outdented, deleted (the sections inside it kept, moving up a level, unless chosen otherwise), or have a section added after it or inside it; each change saves at once and says what it did. An open section edits its label and first and last image, and opens its images in the Viewer or on the Images tab. The tab counts the images outside every section and notes an outline four or more levels deep. A one-image service explains that sections need two or more images and offers Add images.
- 4b: the rest of an open section: its images with a few either side, where picking one moves the section's start or end to it or starts a smaller section there, and its Other fields (IIIF metadata on the range). The fields are shared by every section, as image fields are shared by every image, so a section names a field (picking one the service has, or setting up a new one) and sets its own value; renaming a field waits for the Details tab. The Images tab gains a "Not in a section" filter, opened from the Sections tab's count of images outside every section.
- 4c: an endpoint that replaces a service's sections in one transaction, used by Create from labels (one section per run of images whose labels start the same way, for services of 13 images or more) and Undo (the last change to the outline, putting back the sections as they were, with their ids and Other fields).
- 4d: the Details tab's Service card: title, summary, rights, required statement, how viewers show it (separate images, pages of a book or one strip), reading direction, image server and the image it opens at, with the cover shown (set from the Viewer) and the provider shown (setting it comes later). Edits are a draft that the header's Save saves; leaving with unsaved changes asks first (Leave without saving, Stay, Save and go), and so does the browser. A panel shows the service's part of the manifest as it is edited. The tab also lists the Other fields and links to the Sections tab.
- 4e: editing Other fields on the Details tab: the service's own label and value rows, and adding, renaming and deleting the fields every image and every section share, with each field's filled count and a link to the images missing a value. The changes join the Save draft; × marks a field "Deleted on Save" (with Undo), and deleting a field that has values asks first.

Phase 5, publishing, is four PRs:

- 5a: publishing in the backend. `POST services/<id>/publish` freezes both manifests as the next numbered version; the live (latest) version is served to anyone at `/iiif/services/<id>/manifest` and `…/manifest/v2`, and its 2.1 manifest is written to core's `iiif_manifests` with its hash, so core's viewer and annotations keep working and a re-import doesn't see a change. Deleting a published service removes core's copy. See [Publishing](publishing.md).
- 5b: the Publish tab: status (not published, up to date or changes waiting), Publish, the manifest address for each IIIF version with Copy, what the 2.1 copy loses, and the versions list. Access, linked resources, text search, package export, the change feed and opening in a IIIF viewer are shown disabled.
- 5c: checks and the changes since the live version, in the backend and on the tab. Problems stop publishing; warnings don't. Each image's `info.json` is fetched in parallel with a short timeout, and images that don't answer are a warning.
- 5d: viewing an older version, and restoring it, which publishes its manifests again as a new version; the tabs' edits are untouched.

Phase 6, image servers and partner services, is seven PRs:

- 6a: image servers in the backend: add, change and remove them (Django's model permissions on image servers; superusers have them), test a server before or after adding it, and suggest the Cantaloupe server named in Arches' settings. See [Image servers](image-servers.md).
- 6b: the Image servers page: local and partner servers, each with its checks, addresses, what Arches can do there and the services that use it; Test connection, Save, Remove, and an Add dialog that checks a server before adding it.
- 6c: first-run setup: the empty library's two ways to start, adding the server found in Arches' settings, and a New service form that explains why uploading waits for a server. Editors see why; asking an administrator is shown disabled.
- 6d: partner services in the backend: read a partner's manifest (or a IIIF Content State link to one) and add it as a **linked** service, read only and kept in the normal tables, or as an editable **copy**; its image server is added as a partner server. Check now re-reads a linked service; making a copy clears the link. See [Partner services](partner-services.md).
- 6e: the "Add a partner's service" dialog (check, preview, Link or Copy) and the library's Source filter.
- 6f: a linked service's page: a note on every tab saying where it comes from, the header's "Partner · read only" with the partner's manifest and Make a copy, and a Source tab in place of Publish (the partner's address, Check now, what changed, Make an editable copy). The service context says the service is read only.
- 6g: every tab read only for a linked service: Images, Viewer, Sections and Details show it without their editing controls, with the boards' notes.

Daily checks, updating a linked service automatically, routing a partner's images through Arches when their server doesn't allow CORS, asking an administrator from the app, and partner logins are shown disabled and come later.

## Phase 7: Editing gaps

Phase 7 switches on what the editing screens show disabled. It is six PRs:

- 7a: Preview manifest: an endpoint that builds both manifests from what is saved, without publishing, and the header's button, which shows them in IIIF 3 or 2.
- 7b: setting the provider (Details' Change): who provides the images, by name and homepage. A service without its own gets the site's, from the `ARCHES_IIIF_PROVIDER` setting.
- 7c: bold, italic and links in summaries: the B / I / a tools format the selected text; the summary is stored as the HTML IIIF allows (`b`, `i`, `a`, `br`, `p`), cleaned on the server when saved. Both manifest versions carry the same HTML.
- 7d: editing in more languages: "+ Language" and the language tags on the Details card and image panels pick one editing language for the service page (starting as the Arches menu's), which every editor then edits; values in other languages are kept.
- 7e: adding images from a IIIF manifest (Add images › From a IIIF manifest): check it, pick its canvases (all ticked), and add them at the end or after the selected image, with their labels, rights and metadata. The images stay on the partner's server, which is added as a partner server; the manifest's own title and sections aren't imported.
- 7f: adding images from image URLs (Add images › From image URLs): image service, `info.json` or image request addresses, one per line, each checked for its size; they start with labels from the addresses, rights and a date, as uploads do.

Each screen is split into small components per the style guide. Screens match the boards' layout, sizes and palette; each PR that builds one shows screenshots beside the boards it follows. The design boards are a visual specification, not code to port; [docs/design](design/README.md) maps boards to components.

## Later (not yet planned in detail)

- Text search in images (IIIF Content Search 2.0), from imported transcriptions or typed text; no OCR.
- IIIF Authorization Flow 2.0.
- Change Discovery feed.
- Manifests in Arches packages ([arches#7860](https://github.com/archesproject/arches/issues/7860)).
- Retiring core's Image Service Manager.
- Partner servers and linked services: daily reachability and change checks, updating automatically or asking first, routing images through Arches when a partner's server doesn't allow CORS, and partner logins (an API token or IIIF Authorization).
- Asking an administrator to set up an image server, from the app.

## Not planned

- Opening selected images in another IIIF viewer ("Open in a IIIF viewer" on the Images tab), opening the manifest in Mirador or Universal Viewer from the Publish tab, and copying a link to the Viewer's current view (IIIF Content State links). Their disabled placeholders were removed.
- The library's "Not linked to any resource" filter. Its disabled placeholder was removed.
- Reordering sections by hand (moving them up or down, or dragging them). Sections are listed by their first image; to move one, change its images.
- Creating sections from fields (*Create from fields…* on the Sections tab, from 4c) was removed; Create from labels stays.
- Bold and italic in summaries (the **B** and **I** tools from 7c were removed). The link tool stays, and the server still keeps `b` and `i` in a partner's summary.

## Known risks

- **Two copies of published manifests** (ours and core's table) until core's manager is retired. The copy is written only on publish and is covered by tests.
- **Existing data:** the importer has to handle whatever sites already have in `iiif_manifests`. It runs as a dry run first and reports what it can't map.
- **Checking images through Arches:** image URLs often go through Arches' own image server proxy, so the Publish tab's image check makes requests to the server it runs on. A deployment with a single worker process would wait on itself until the check's deadline; the check reports those images as not responding rather than hanging.
- **Image storage:** Cantaloupe reads image files directly. Sites using S3 or other storage need Cantaloupe configured to match; the app can test a server but can't configure it.
- **Permissions:** who can edit services and who can manage image servers has to work under both Arches permission frameworks used by our projects.
