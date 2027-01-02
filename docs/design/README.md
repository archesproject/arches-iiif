# Design

The screens were designed as interactive mockups on a design canvas, framed in the Arches chrome (side navigation and top toolbar). The mockups are the visual specification. Their code is not ported; each screen is rebuilt as components that follow [AGENTS.md](../../AGENTS.md).

Each PR that builds a screen shows screenshots of it in its description and names the boards it follows.

## Styling inside Arches

Two things about the Arches page affect every screen:

- **1rem is 10px.** Arches sets `html { font-size: 0.625rem }`, so the boards' pixel sizes are written as rem divided by ten: base text 1.3rem, small text 1.2rem, page titles 2.2rem, controls 3.4rem high, borders 0.1rem. OpenVue gives default-size inputs, buttons and selects `font-size: 1rem`, so `app-base.css` sets them, and the overlays they open, to 1.3rem.
- **Core's legacy stylesheets reach application components.** The build fences them off only from core's own components. Bootstrap and Arches classes such as `table`, `thumbnail`, `dropzone`, `tag`, `page-header`, `breadcrumb`, `heading`, `card-grid`, `library-header`, `close` (faded to 20%) and `progress` have global rules, and so do bare `p`, `a`, `h1` and `label`. `app-base.css` resets the element rules inside `.iiif-app`. Before naming a class, check that `arches/app/media/css` and Bootstrap don't define it.

The palette and why it lives here are in [ADR 0006](../decisions/0006-theme.md).

Two more things about OpenVue's tokens:

- **Overlays sit outside `.iiif-app`.** Dialogs, popovers, menus and toasts are attached to the body, so `app-base.css` declares the app's `--iiif-*` tokens on them too.
- **Links that are buttons.** `.iiif-app a` gives links the primary colour; it skips `.p-button`, so a router-link Button keeps its own text colour.
- **Component tokens exist only while the component is on the page.** OpenVue adds `--p-tag-*` once a `Tag` is mounted, so a pill styled with them has no colour on a page without one (the Image servers page has none). Pills and badges use `--iiif-tag-{primary,secondary,warn,danger}-{background,color}` instead, which take OpenVue's value when there is one and the same palette colour when not.

### Controls for later releases

Where a board shows a control that a later phase switches on (partner services, image servers, publishing status, links to resources, upload), the screen shows it disabled, wrapped in `LaterFeature`, which says why on hover and to screen readers. The layout then matches the boards from the start, and each phase only enables its controls. The messages are in `composables/use-later-features.ts`.

## Pages and tabs

```
IIIF images (/plugins/arches-iiif)
├── Library              all services; app tabs: Services · Image servers
├── New service
├── Image servers        local and partner servers (read only without the server permissions)
└── Service              header: name, previous/next service, tabs
    ├── Images           grid that adapts to the number of images
    ├── Viewer           OpenSeadragon, thumbnail strip, overview bar
    ├── Sections         outline tree of IIIF ranges
    ├── Details          service fields and Other fields
    └── Publish          checks, versions, manifest URLs
                         (partner services: Source instead of Publish)
```

Each tab is a route. Switching services from the header (the service menu, or the previous/next arrows) keeps the tab that is open, so going through services on Details stays on Details. Publish and Source swap when the other service needs the other one. A link to a service without a tab opens the tab its size suits ("Opens on", below).

### Scrolling

Arches gives a plugin a fixed area and clips whatever overflows it, so the app fills that area and scrolls inside it (`IiifApp`'s `app-body`): the app bar stays and the page below it scrolls. On a service page the header stays and the tab scrolls (`tab-body`). The Images tab's grid scrolls in its own box, which fills the rest of the tab's main column, and a side panel scrolls on its own, no taller than the tab, so a long panel doesn't stretch the grid or the viewer beside it.

A large service's grid (61+ images) draws 48 cards at first. A "Show N more images" button ends the grid; an `IntersectionObserver` on the grid presses it as it comes within half the grid's height of view, so scrolling rarely waits. A new search or filter starts again from the top with one batch. Every image is already loaded for the tab's filters, so a batch only draws cards.

### Editing one image after another

On the Images tab, in services of 2 or more images, `ImageEditPanel` steps through the images the grid shows, in its order. The heading gives the image's place ("#3 of 31") between ‹ and › arrows, and **Save and next**, above Save and Cancel, saves the image (only if it changed) and opens the next one. Ctrl or ⌘ + Enter does the same from anywhere in the panel. Alt + arrows, in the boards, aren't used: macOS moves by word with them in a text box. An arrow pressed with changes not saved asks first: **Save and go** or **Discard and go**. Each step selects the card, draws the grid that far in a large service and scrolls the card into view. The footer with the buttons stays at the foot of the panel while its fields scroll. Its **Close** (not in a service of one image) clears the selection, back to the metadata coverage, asking first as the arrows do. While it edits, one image or several, the side panel is 50rem wide, against the usual 33rem, for the preview and the summary box; metadata coverage keeps the usual width, and bulk edit matches the image panel so switching between them doesn't reflow the grid.

The open image (the picture last clicked, or the one image ticked) stays in the panel while more images are ticked: ticking never switches it to bulk edit. With two or more selected, the panel says so ("3 images selected. This panel still edits #1 only.") and the results bar shows **Edit N together** beside Move to… and Remove; either button opens `BulkEditPanel`, after the usual question about unsaved changes. Bulk edit shows a strip of the selected images (up to 8, then "+N more"), each with ✕ to leave it out, and **Back to #1 …** returns to the open image with the selection kept. Its **Cancel**, beside the apply button, empties the fields filled in; nothing has changed until they are applied. It opens at once only when no image is open: Select all with nothing open, or after unticking the open image. Opening another picture, unticking the open image and Clear selection ask about unsaved changes first. A partner's read-only service has no Edit N together; two or more ticked with nothing open show `SelectionPanel`.

With a filter on, a box above the fields names it ("Missing: Summary · image 2 of 27", or "Search results") and, for a Missing filter, counts the images filled in and still to go, with a bar. An image saved while filtered stays in the grid (`keptIds`) even though it no longer matches, so the count of cards and the place in them hold still; changing the filter lets them go. The panel also shows a 600-pixel preview of the image, with **Open in Viewer**, and under the summary, which is a text box that grows, **Copy #N's summary** copies the summary of the image before when there is one and it differs. Partner services' read-only panel has the arrows but no saving. The Viewer's `FixImagePanel` keeps its own Save and next ([The Viewer](#the-viewer)).

## Size bands

The Images and Viewer tabs change with the number of images in a service.

| Images | Images tab | Viewer tab | Opens on |
|---|---|---|---|
| 1 | Single image editor, no grid | Image only | Viewer |
| 2–12 | Grid, cards at least 13.75rem wide; drag to reorder | Thumbnail strip | Viewer |
| 13–60 | Grid, cards at least 8.75rem wide; drag to reorder | Strip of every image, missing fields marked; thumbnails at least 4.8rem wide, so the strip scrolls sideways and keeps the current image in view | Images |
| 61+ | Grid, cards at least 7rem wide, drawn 48 at a time as the grid scrolls; order set through sections | Overview bar, contents from sections | Images |

## Boards and the components that build them

| Board(s) | Phase | Main components (planned) |
|---|---|---|
| Main, NewService | 2 | `LibraryPage`, `ServiceCard`, `NewServicePage` |
| Svc1Images, Svc3Images, Svc20Images, Svc200Images | 2 | `ServicePage`, `ServiceHeader`, `ImagesTab`, `ImageGrid`, `ImageCard`, `FieldCoverage`, `ImageEditPanel`, `BulkEditPanel`, `ImageFieldsForm` |
| Svc200Add, Svc200Added | 2 | `AddImagesDialog`, `UploadList`, `ImagesTab` (the "Just added" banner and filter); its **From a IIIF manifest** tab, `ManifestSource` (7e); its **From image URLs** tab, `ImageUrlsSource` (7f) |
| Svc1Viewer, Svc3Viewer | 3 | `ViewerTab`, `ViewerToolbar`, `OpenSeadragonViewer`, `ThumbnailStrip`, `ImageEditPanel`, `SidePanel` |
| Svc20Viewer, Svc20ViewerFix, Svc200Viewer | 3 | `ThumbnailStrip` (whole and marked), `OverviewBar`, `FixImagePanel`, `useViewerStrip` |
| Svc200ViewerRead, Svc20ViewerSections | 3 | `ContentsPanel`, `useServiceChoices` (cover and open-here in `FixImagePanel`) |
| Svc200ViewerSpread | 3 | One / Two pages in `ViewerToolbar` and `OpenSeadragonViewer`, `page-spreads.ts`, the page-mode field in `ImageFieldsForm` |
| Svc1Sections, Svc3Sections, Svc20Sections, Svc200Sections, Svc200SectionsDelete | 4 | `SectionsTab`, `SectionRow`, `SectionPanel`, `SectionEditor`, `DeleteSectionDialog`, `useSectionEditing`, `section-tree.ts` |
| Svc200Sections (open section) | 4 | `SectionImages`, `SectionFields`, `useSectionFields` |
| Svc200SectionsFields | 4 | Undo in `useSectionEditing` (Create from fields was removed) |
| Svc20Details, Svc200Details | 4 | `DetailsTab`, `ServiceCard`, `OtherFieldsCard`, `ManifestPanel`, `LeaveDialog`, `service-draft.ts`, `manifest-preview.ts` (4d); editing in `OtherFieldsCard`, `DeleteFieldDialog`, `fields-draft.ts`, `use-field-editing.ts` (4e) |
| Svc3Publish, Svc20Publish, Svc200Publish | 5 | `PublishTab`, `PublishStatusCard`, `ManifestAddressCard`, `AccessCard`, `LinkedResourcesCard`, `PackageExportCard`, `VersionsPanel`, `use-publishing.ts`, and `PublishStatus` in the header and library (5b); `ChecksCard`, `PendingChanges`, `use-publish-wording.ts` (5c); `VersionDialog`, `RestoreVersionDialog` (5d) |
| SrvLocal, SrvRemote, SrvAdd | 6 | `ImageServersPage`, `ServerList`, `ServerDetails`, `AddServerDialog`, `CheckList`, `use-image-servers.ts`, `use-server-wording.ts`, `server-draft.ts`, and the app bar's Image servers tab (6b) |
| FirstLibrary, FirstLibraryEditor, FirstServers, FirstNew | 6 | `GetStarted`, `SuggestedServerCard` and the first-run cards in `ImageServersPage`, the missing-server notice in `NewServicePage`, `use-server-setup.ts` (6c) |
| MainImport | 6 | `PartnerServiceForm` (on the New service form's import tab), `use-partner-checks.ts`, the Source filter in `LibraryFilters` (6e) |
| RemoteSource, the Remote* header and note | 6 | `SourceTab`, `PartnerManifestCard`, `UpToDateCard`, `MakeCopyCard`, `PartnerNote`, `use-source-wording.ts`, `LinkedResourcesCard` (moved up from the Publish tab, shared) (6f) |
| RemoteImages, RemoteViewer, RemoteSections, RemoteDetails | 6 | each tab read only: `SelectionPanel`, and a `readOnly` prop on `ImageEditPanel`, `ImageFieldsForm`, `SectionEditor`, `SectionImages`, `SectionFields`, `ServiceCard`, `OtherFieldsCard` and `ManifestPanel` (6g) |

Component names are a starting point; each PR may adjust them. Pieces both the Images and Viewer tabs use (`ImageEditPanel`, `SidePanel`, `ImageHeading`, `EditingLanguage`, `useServiceImages`, `useImageDraft`, `useMetadataFields`, the image filters and the size bands) live in `ServicePage/` rather than in either tab.

## The Viewer

The Viewer tab wraps [OpenSeadragon](https://openseadragon.github.io/) for the image on screen only. Its built-in controls and reference strip are off: the toolbar, the thumbnail strip and (for large services) the overview bar are our own components, styled like the rest of the app and driven by the image list the tab already has.

The Images tab's filter (search, Missing, Section, Just added) belongs to the service page, not the tab, so it carries into the Viewer: the arrows step through the filtered images, and the strip and overview bar fade the rest. Picking a faded image clears the filter. In services of 13 or more images the side panel is `FixImagePanel`, whose "Save and next" saves the image and moves to the next one the arrows would show (with a Missing filter on, the next image still missing that field). Its **Cancel** puts the image's fields back as saved.

In services of 13 or more images with sections, the Contents panel lists them beside the image, nested as on the Sections tab, each with a bar of how many of its images have complete metadata (the same levels as the Images tab's coverage bars). Picking a section goes to its first image the arrows would stop at, so a filter carries on where it can. The panel highlights one section: the one picked, while the image is in it, or else the smallest section the image is in; the sections around it show in bold. A stripe under the strip's thumbnails marks that section's images, and the legend names it. The fix panel's *Use as cover image* and *Open the service here* save the service's thumbnail and start image; until they are set, viewers use the first image for both.

A service whose behavior is `paged` can be viewed as One page or Two pages. Two pages pairs images as IIIF viewers do: the first page on its own (the front cover), then 2–3, 4–5 and so on; an image marked `non-paged` (not a page, such as a colour chart) or `facing-pages` (already two pages) stands alone, and a page left without a partner before one does too. OpenSeadragon shows the spread as two images side by side, with a ring around the current one; clicking the other page makes it current. The image panels' *In the two-page view* field sets an image's page mode; bulk edit leaves it alone.

The image viewer fills the height of the tab's main column. The stage takes what the toolbar and strip leave, down to 30rem; below that the tab scrolls.

### Zooming

How far the Viewer zooms in is a site setting, `IIIF_MAX_ZOOM` (a multiple of the image's full size; default 4), passed to OpenSeadragon as `maxZoomPixelRatio`. The service API gives it as `max_zoom`. OpenSeadragon's own limit, 1.1, stops just past full size, which is too close for reading handwriting or small print. Past full size OpenSeadragon enlarges the tiles it has, so the image server isn't asked for more, and Cantaloupe's `max_scale = 1.0` doesn't get in the way.

The limit is relative to each image, so a large scan still zooms further than a small one. It is the same for every service and image: IIIF has no property for a zoom limit, so it can't travel in the manifest, and other IIIF viewers keep their own.

Core's IIIF image field (the annotation datatype's viewer) should read the same setting, so an image zooms as far there as here:

- With OpenSeadragon, as here: `maxZoomPixelRatio: IIIF_MAX_ZOOM`.
- With Leaflet and leaflet-iiif, as now: leaflet-iiif goes past full size only if `L.tileLayer.iiif` is given a `maxZoom` option, and it learns the image's most detailed level (`maxNativeZoom`) only once it has read `info.json`. So give it a generous `maxZoom`, and once the layer has loaded, call `map.setMaxZoom(layer.maxNativeZoom + Math.log2(IIIF_MAX_ZOOM))`. leaflet-iiif keeps fetching the most detailed tiles and enlarges them. Without a `maxZoom` the map stops at full size.

## Sections

The Sections tab lists a service's sections as the API orders them: by first image, and of two that start together, the longer first, each followed by the sections inside it (`section-outline.ts`, shared with the Viewer's Contents panel). Each change saves straight away and loads the sections again, since one change can move several: indenting puts a section inside the one just above at its level, which grows to hold it if needed; deleting keeps the sections inside, moving them up a level, unless asked to delete them too. A section has to sit inside its parent's images. An inner section's editor says which images it can use, and warns as soon as a From image before its parent's start or a To image after its parent's end is typed; neither the field nor Save saves it until it is fixed. In its image strip, an image outside the parent's can't be made its start or end: those buttons are disabled, with the same warning. The server refuses such an edge too, and the panel says why.

The tab shows the outline and the selected section side by side (option A of the tree review canvas), each scrolling on its own, or one under the other on a narrow screen. In the outline each row's arrow only shows or hides the sections inside it, and Expand all / Collapse all do that for every section. Above the list, a light information panel says what sections are for, and a note under Expand all / Collapse all says how they are ordered: sections can't be reordered by hand, since their images set their place; clicking a row selects it (the first section until one is picked). Under the selected row's name, links move it out or in a level (Outdent, disabled at the top level; Indent, disabled with no section just above at its level, each with a tooltip saying why or what it would do) and add a section after it or inside it. The selected section's panel (`SectionPanel`) names the sections it is inside, then the section, with **Save**, **Cancel** and a round trash button (`TrashButton`) in its header and its editor below. Its label and image range save when left; Save saves what is still being typed, in one change, so it is clear which section is being saved; then "Saved" shows beside it for three seconds (not if the save failed, when the section says why). Cancel puts back what is typed and not saved yet, such as an image range its parent can't hold; like Save, it keeps the focus in the field, since leaving the field would save it. The trash button opens `DeleteSectionDialog`. A partner's section has neither.

A section runs from its first image to its last, so moving images on the Images tab can change the images it holds. Before saving a new order the tab works out what it does to each section (`section-moves.ts`): an order that would put a section's last image before its first, or take an inner section outside its parent, is refused with a message (the server refuses it too); one that changes which images a section holds asks first, naming up to three sections and what each gains or loses. After the move, the Sections tab highlights those sections (an amber edge and the images each held before) under a note with **Mark all sections as approved**, which clears them all; the note shows only when two or more sections changed. Each highlighted section's **Reviewed** button, beside its name, clears just that one, and saving a section's images (From/To, the image strip's Start/End, or a gap's Add to) clears it too; a label or Other-field edit doesn't. The highlight lives in the page (`movedSections` in the service context) until then or until another service is opened; moving the images back removes a section from it.

The panel shows the section's images with four either side. Picking one moves the section's start or end to it, or starts a smaller section there (up to three images, inside the section); a stripe under each image marks the section and, in orange, the smaller sections inside it. Its Other fields use the service's section fields, which every section shares: adding one picks a field by name or sets up a new one, and × clears only this section's value.

Images outside every top-level section are allowed, so nothing about them reads as a warning. Each run of them shows as a quiet dashed "Not in a section" row in its place between the top-level sections (`GapRow`, from `gapsIn` in `section-tree.ts`), and the heading's count adds how many there are in all, such as "4 sections · 11 images not in a section". The Publish tab's note on them opens this tab with the first run selected. A selected run shows in the panel (`GapPanel`): its images, each opening in the Viewer, and for an editable service *Add to* the section just before or just after it, or *Make a section of these*. Adding grows that section over the run, as one change that can be undone, and selects it; making a section selects the new one.

*Create from labels* makes one section per run of images whose labels, up to the first comma, are the same; an image without a label joins the run before it. It is offered from 13 images, when the labels make at least two runs and fewer runs than images. It replaces every section, through `PUT services/<id>/sections`. The last change to the outline (add, indent, outdent, delete, create, adding a run of images to a section) can be undone: Undo puts back the sections from before it, with their ids, range ids and Other fields. A change to a section's own fields forgets it, since putting the tree back would lose that change.

A new section starts as "New section" in the Arches language. *+ Add section* covers the images after the last top-level section; *+ Section after* starts on the image after the selected one and runs up to three images, stopping before the next section and inside the parent; *+ Inner section* covers up to the first three of its images.

## Details

The Details tab edits the service's own fields as a draft (`service-draft.ts`), in the page's editing language ([Languages](#languages)), like the other editors. Each card has its own **Save** and **Cancel** in its header (`CardActions`): the Service card's Save sends one PATCH of only the fields edited, and its Cancel puts the draft back as saved. The page header has no Save, since the Images, Viewer and Sections tabs save as they go and a Save there couldn't say what it would save. The tab tells the page whether it has unsaved changes through the service context (`edits`), for Preview manifest's warning. Leaving with unsaved changes, by a tab, the service stepper or a link, opens `LeaveDialog`; leaving Arches or closing the browser tab gets the browser's own question. The side panel shows the manifest's service-level properties as `build_v3()` writes them, with the draft applied (`manifest-preview.ts`), so an edit shows there before it is saved.

"How viewers show it" maps to the manifest's `behavior`: *Separate images* (`individuals`, the default, so not written), *Pages of a book* (`paged`) or *One continuous strip* (`continuous`); other behaviors are kept. The cover is set with *Use as cover image* in the Viewer, so the card only shows it.

The Other fields card has three columns: the service's own fields (label and value, written as the manifest's `metadata`), the fields on every image and the fields on every section. Rows are a draft too (`fields-draft.ts`, `use-field-editing.ts`), saved by the card's own Save and put back by its Cancel; the leave dialog's Save and go saves both cards, the service's PATCH first. Save sends one request per field change: deletes, then renames and values, then new fields. Each step updates the page as it succeeds; if one fails Save stops there, keeps what was saved and names the field that wasn't. The round trash button (`TrashButton`, shared with the library) on a field with values opens `DeleteFieldDialog` ("Its values on N images go too"); a field without values is marked at once. A marked row shows "Deleted on Save" with Undo. An image field that some images leave empty links to the Images tab, filtered to the images missing it.

**Change** beside the provider (7b) opens `ProviderDialog`: a name and a homepage, which join the draft like the card's other fields. Differences from the board:

- A service without its own provider shows the site's, noted "Site default, from this site's settings. Change it here for this service." The board says "Arches system settings"; the default is the `ARCHES_IIIF_PROVIDER` Django setting ([Manifests](../manifests.md#provider)).
- The dialog's **Use the site default** (or **Remove the provider** when the site has none) clears the service's own provider.
- Only the first agent's name and homepage are edited; a logo or other agents in an imported provider are kept but not shown.

The summary's **a** tool (7c, `SummaryTools`, on the Details card and the image panel) works on the text field: it opens `LinkDialog` for the link's text (the selection) and address. The field shows the tags. Differences from the boards:

- The boards also show **B** and **I**. Bold and italic aren't offered for any field; a partner's summary that has them keeps them, since the server still allows them.

### Deleting a service

The Details tab ends with **Delete this service** (`DeleteServiceCard`), following the delete mockup. It says what goes with the service (its images, sections and other fields; the image files stay on the image server) and, once published, that its manifest addresses stop working and core's copy is removed. **Delete service…** opens `DeleteServiceDialog`, which lists the same and says it can't be undone; once deleted, the library opens and the leave dialog doesn't ask about unsaved changes. While core annotations point at any of its images (the service's `annotations`, [API](../api.md)) the button is disabled and a note says how many images in how many resources, since the server refuses the delete then.

The library's cards and table have a trash button in place of a "…" menu (`DeleteServiceButton`, at the end of the card's footer), which opens the same dialog; it is disabled, with a tooltip, while annotations point at the service's images. `useServiceDeletion` deletes, shows the toast and tells the app bar for both pages. The mockup's "type the name to confirm" option isn't built.

OpenSeadragon draws with its canvas drawer, not its default WebGL one. WebGL can't use tiles from another origin unless the image server sends CORS headers, and many don't: a partner's server, or a local Cantaloupe whose `info.json` names its own address rather than the address Arches proxies it at. With WebGL those images stay blank; the canvas drawer shows them either way.

## Languages

The service page has one editing language (7d), `editingLanguage` in the service context. It starts as the Arches language menu's, and every editor uses it: the Details card and Other fields, the image panel, bulk edit, the Fix panel and section labels. Each editor changes only that language's value, so values in other languages are kept. A value with no language (`"none"`) and none in the editing language is edited in place rather than copied, so a catalogue code stays a single value.

`LanguageTags` shows the editing language as a highlighted tag, then a button for each other language the values use ("French · 3 of 5 fields"), then **+ Language**, on the Details card's title row and at the top of each image panel. A tag switches the whole page to that language. **+ Language** opens `AddLanguageDialog`, which offers the languages set up in Arches (core's `language` endpoint), named in the browser's language; choosing one makes it the editing language. Until something is saved in it, it is only the editing tag: switch away first and it is gone. A page reload goes back to the menu's language.

A field empty in the editing language shows the value it has in another language as its placeholder, with that language's name ("Ledger (English)"), so the translator sees what to translate.

Unsaved changes hold the language: while any editor has some (`useHoldsLanguage`, which adds the editor to `unsavedEditors`), the tags and + Language are disabled, with "Save or discard your changes before switching language." Switching never drops or moves an edit.

Differences from the boards:

- The boards show the tags only on the Details card. The image panel has them too, since an image's labels can be in languages the service's fields aren't.
- The Sections tab has no tags of its own; its title says to switch on the Details tab or an image panel.

## Publish

The Publish tab publishes the service as it is saved: a draft on the Details tab must be saved first, and its leave dialog asks. Publish makes the next numbered version, which goes live at once ([Publishing](../publishing.md)); the header, the library's cards and table, and the tab then show "Version N live" (`PublishStatus`), and a service never published shows "Draft". The status card says whether the live version is up to date, and how ready the service is ("Ready, with 2 warnings"). Publish is disabled while a check finds a problem, or when nothing has changed since the live version. The library's **Status** filter picks one of the states its status line shows: Draft, Published with edits waiting, Published and up to date, or Follows a partner (the API's `status` parameter).

The library is built for hundreds or thousands of services. It shows 24 a page, in the gallery or the list. Its filter bar is one row: the search, **Filters**, **Sort** (Recently edited, Title A to Z and Z to A, Newest or Oldest first, Most images) and the layout. **Filters** opens a panel with Status, Source, Server and Edited (today, the past 7 or 30 days or 12 months), and counts those on; each filter that is on shows as a chip under the search, with × to turn it off, and **Clear filters**, which keeps the sort. The search covers titles, summaries and the status and source words, not image file names. Its address keeps the search, filters, sort, page and a list layout (`utils/library-query.ts`, for example `?status=draft&order=title&page=2`), so a link or Back shows it as it was; a page past the end shows the last page. Links back to the library from other pages (the app bar, the service switcher, the New service page, after a delete) return to its last address in the tab (`useLibraryLink`). A service's previous and next still follow the default order.

A card's checkbox shows when it is hovered or focused, and on every card once one is selected; the list has a checkbox column, whose header box selects the page. While services are selected, the selection bar takes the search row's place: how many, **Publish changes** and **Delete…**, and **Clear selection**. The chips stay but are locked, since they say what "all that match" covers. With the whole page selected the bar offers **Select all N that match**, which sends the filters rather than ids, less any unticked (`use-service-selection.ts`). Each button says when it would leave some out ("Publish changes (140 of 165)") and its tooltip says why; the bar asks the server shortly after the selection stops changing (`POST services/bulk/check`). A confirm dialog says what happens to each kind: for a delete, drafts, published services (whose manifests stop working, to be acknowledged with a checkbox), linked services and those skipped for annotations. The page then sends batches of 25 (`use-bulk-actions.ts`): the bar becomes a progress line with **Stop after this batch**, and each card shows its part (Waiting, Publishing…, Published). A run that does everything ends with a toast; otherwise a panel lists those that failed and why, and offers to select them or try them again, together with any not reached. Board: the bulk actions canvas, options 2 and 7.

The Checks card lists the checks (see [Publishing](../publishing.md#checks)); each problem or warning has a button to the tab that fixes it, and the note on images outside every section opens the Sections tab on the first run of them. Missing labels, rights or summaries open the Images tab's Missing filter, and images that don't respond just those images ("Not responding"). The side panel lists what changed since the live version above the versions.

The manifest address card gives the address for IIIF Presentation 3 or 2, with Copy, and for 2 lists what the 2.1 copy can't hold. The side panel lists the versions, newest first, with when, who, any note, and which version a restore published again. Who can see it, linked resources, package export and the change feed are shown disabled until the releases that bring them. The boards' Open in Mirador and Open in Universal Viewer, and the Viewer's Copy link to this view, are not planned and aren't shown.

The boards show View and Restore on each version but not what they open, so these follow the app's other dialogs. View opens `VersionDialog`: what restoring the version would change for viewers, and its manifest as published, in IIIF 3 or 2 (`ManifestJson`). Restore, from the list or the dialog, asks first (`RestoreVersionDialog`), saying which number it is published as and that the tabs' edits stay; afterwards the tab says which version was restored, like a publish does.

The header's **Preview manifest**, on every tab of a service made here, opens `PreviewManifestDialog` (7a). The boards show the button but not what it opens, so it follows `VersionDialog`: the manifests publishing now would make, from what is saved, in IIIF 3 or 2 (the same `ManifestJson`). It says the preview isn't published, and warns when the Details tab has changes not saved yet, which aren't in it.

## Image servers

The Image servers page follows SrvLocal and SrvRemote: the servers in two groups on the left (managed by this Arches, partners), and the one picked on the right ([Image servers](../image-servers.md#the-image-servers-page)). The page tests every server when it opens, so a card shows "Checking…" until its result is in, then the app bar counts the servers online. A partner's card says Arches only reads from it, and its Login and scheduled-check fields are shown disabled until the releases that bring them. The details card's **Test connection**, **Remove** and **Save** sit in a footer that sticks to the bottom of the window, so a server used by hundreds of services can be changed without scrolling past its list.

The boards give the delete capability as allowed for a local server; Arches never deletes image files (removing an image leaves its file, see [Uploading images](../uploads.md)), so the page says "Delete: Arches leaves image files in place". SrvAdd's "Route through Arches proxy" is shown disabled: Phase 6 checks CORS and warns, and the proxy comes later.

## First run

The FirstLibrary, FirstLibraryEditor, FirstServers and FirstNew boards show the screens before any image server exists ([Image servers](../image-servers.md#first-run)). What an administrator sees there comes from `GET image-servers/setup`'s `can_add`; the boards' "viewing as" switch and "simulate no Cantaloupe" checkbox are mockup controls and aren't built.

Differences from the boards:

- "Ask an administrator" is shown disabled (a later release).
- After **Test and add**, the page shows the server's details card (6b) under the banner, rather than the board's one-line summary.
- The board's fourth check, "Public address works through the Arches proxy", isn't made: the test reaches the server at its internal address.
- FirstNew's "Linking a partner's manifest instead?" card sits under the drop area, as the form is beside it rather than below.

## Partner services

The New service form's **Import a manifest by URL** tab shows `PartnerServiceForm`, which follows MainImport ([Partner services](../partner-services.md)): the address with **Check**, what was found (the first three images, title, provider, image count and Presentation version), the checks, and **Link to it** or **Make an editable copy**. Once added, the new service opens. A link dropped on the address is checked straight away. **Cancel** returns to the library. The library's first-run card links to this tab (`?import`), and the Upload tab's partner note switches to it.

Differences from the board:

- The summary line leaves out "updated Nov 2": a manifest doesn't say when it changed.
- A partner's server that doesn't allow CORS is a warning that viewers here can't show its images yet, not "Arches will route its images through its proxy": the proxy comes later.
- The library says which services are linked and which are copies ("Linked", "Partner copy"), where the board has "Remote" for both. The Source filter keeps the board's "Remote (imported)" for both.
- The New service form's import tab doesn't repeat the dialog. It explains partner services and opens the dialog.

A linked service's page (6f) follows the Remote* boards' header and note, and RemoteSource. Differences from the boards:

- "Partner · read only" takes the publishing status's place in the header. There is no IIIF version tag, as on every other service header.
- The note's "Last checked" is a day and time rather than "2 hours ago", as elsewhere in the app.
- "Check for changes" and "When the partner changes it" are shown disabled, set to what Arches does now ("Only when I ask", "Update here when checked"). Checking on a schedule comes later.
- In place of the board's list of the partner's past changes, the card shows what this visit's Check now found: Arches keeps no history.
- Make an editable copy leaves out "Linked resources can stay on the partner's version": links to resources come later.
- After making a copy, its Details tab opens.

Its tabs (6g) follow RemoteImages, RemoteViewer, RemoteSections and RemoteDetails: no adding, reordering, moving, removing or bulk edit; fields shown read only, and selects disabled (the image panels' read-only text fields are styled like the disabled selects, but their text can still be selected and copied); no Fix panel in the Viewer, though its Contents panel lists the partner's sections to move around them; no outline links or section editing, with the note and **Make an editable copy**. Differences from the boards:

- With no images selected, the coverage panel says "Select an image to see its fields." rather than "to edit it".
- A picked image in a section's images reads "#3 Page 3. Open it in the Viewer", as on the board; the line above the images still says "so you can move its edges", also as on the board.
- With no sections, the Sections tab says the partner's manifest has none, with no buttons.
- The Details Image server shows the partner's server its images are on ("Where the partner's images are."). A linked service has no image server of its own, since nothing is uploaded to it.
- The Details provider says "From the partner's manifest." only when the manifest names one; otherwise "The partner's manifest names no provider." The cover image says it comes from the partner's manifest.
- The Details manifest panel says the fields are as they are in the partner's manifest. The board's per-section "as it is in the partner's manifest" intro belongs to a Sections panel this app doesn't have.
- A link that asks the Images tab to add images (`?add=1`) is ignored.

### Adding images from a manifest

The Add images dialog's **From a IIIF manifest** tab (7e, `ManifestSource`) adds some of another manifest's canvases to an editable service ([Partner services](../partner-services.md#adding-images-from-a-manifest)). Paste or drop the address and **Check**. The tab then shows the manifest's title, provider, image count and Presentation version, and the same server checks as `PartnerServiceForm`. Below them is a grid of every canvas with its thumbnail, number and label. Every canvas with a IIIF image starts ticked, with **All** and **None** and "N of M chosen"; a canvas without one is shown greyed out ("No IIIF image") and can't be ticked. **Where they go** is the same as for uploads: at the end, or after the selected image. Add closes the dialog, says how many were added and names any partner server added, and the Images tab shows just the new images, as after an upload.

Svc200Add draws only the Upload files tab, so this tab follows the dialog's own layout and the partner dialog's checks. There is no **Start them with**: the images keep the manifest's labels, rights and other fields, as the tab says.

### Adding images by address

The Add images dialog's **From image URLs** tab (7f, `ImageUrlsSource`) takes IIIF image addresses, one per line ([Partner services](../partner-services.md#adding-images-by-address)). **Check** lists each image with its thumbnail, address and size, or why it can't be added (in red), under the server checks, with "N of M images can be added". **Where they go** and **Start them with** are as for uploads; the labels option reads "Names from the addresses": the last part of each address, without an extension. Add adds the images that can be added, and the tab reports as the manifest tab does.

Svc200Add doesn't draw this tab either; it follows the Upload files tab, with the address box in place of the file list.
