# Design

The screens were designed as interactive mockups on a design canvas, framed in the Arches chrome (side navigation and top toolbar). The mockups are the visual specification. Their code is not ported; each screen is rebuilt as components that follow [AGENTS.md](../../AGENTS.md).

Screenshots of each board will be added to this folder, one PNG per board named after it (for example `Svc200Sections.png`), in the PR that builds that screen.

## Pages and tabs

```
IIIF images (/plugins/arches-iiif)
├── Library              all services; app tabs: Services · Image servers
├── New service
├── Image servers        local and partner servers (admins only)
└── Service              header: name, previous/next service, tabs
    ├── Images           grid that adapts to the number of images
    ├── Viewer           OpenSeadragon, thumbnail strip, overview bar
    ├── Sections         outline tree of IIIF ranges
    ├── Details          service fields and Other fields
    └── Publish          checks, versions, manifest URLs
                         (partner services: Source instead of Publish)
```

## Size bands

The Images and Viewer tabs change with the number of images in a service.

| Images | Images tab | Viewer tab | Opens on |
|---|---|---|---|
| 1 | Single image editor, no grid | Image only | Viewer |
| 2–12 | Grid, cards at least 13.75rem wide; drag to reorder | Thumbnail strip | Viewer |
| 13–60 | Grid, cards at least 8.75rem wide; drag to reorder | Strip of every image, missing fields marked | Images |
| 61+ | Grid, cards at least 7rem wide, 24 per page; order set through sections | Overview bar, contents from sections | Images |

## Boards and the components that build them

| Board(s) | Phase | Main components (planned) |
|---|---|---|
| Main, NewService | 2 | `LibraryPage`, `ServiceCard`, `NewServicePage` |
| Svc1Images, Svc3Images, Svc20Images, Svc200Images | 2 | `ServicePage`, `ServiceHeader`, `ImagesTab`, `ImageGrid`, `ImageCard`, `FieldCoverage`, `BulkEditPanel` |
| Svc200Add, Svc200Added | 2 | `AddImagesDialog` |
| Svc1Viewer … Svc200ViewerSpread | 3 | `ViewerTab`, `OpenSeadragonViewer`, `ThumbnailStrip`, `OverviewBar`, `ImageEditPanel` |
| Svc1Sections … Svc200SectionsFields | 4 | `SectionsTab`, `SectionTree`, `SectionRow`, `SectionToolbar`, `DeleteSectionDialog`, `CreateFromFieldsDialog` |
| Svc20Details, Svc200Details | 4 | `DetailsTab`, `ServiceFields`, `OtherFields` |
| Svc3Publish, Svc20Publish, Svc200Publish | 5 | `PublishTab`, `PublishChecks`, `VersionList` |
| SrvLocal, SrvRemote, SrvAdd, First* | 6 | `ImageServersPage`, `ServerForm`, `FirstRunPanel` |
| Remote*, MainImport | 6 | `SourceTab`, `ImportPartnerDialog` |

Component names are a starting point; each PR may adjust them.
