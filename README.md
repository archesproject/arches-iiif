# Arches IIIF

Arches IIIF is an Arches application for managing IIIF image services: groups of images that Arches publishes as a [IIIF Presentation](https://iiif.io/api/presentation/3.0/) manifest. It will replace the Image Service Manager in Arches core (see [archesproject/arches#12279](https://github.com/archesproject/arches/issues/12279)).

> **Status: early development.** This branch contains the application scaffold and an empty "IIIF images" page. Features arrive in small, stacked pull requests; see [docs/PLAN.md](docs/PLAN.md).

## What it will do

- Build image services from uploaded images or from a partner's image server.
- Edit labels, summaries, rights and other fields for the service, its sections and its images, in every language the Arches site supports.
- Group images into nested sections (IIIF ranges) that viewers show as a table of contents.
- View images with [OpenSeadragon](https://openseadragon.github.io/).
- Publish versioned manifests (IIIF Presentation 3, with a Presentation 2 copy for older viewers), while existing Arches annotations keep working.

Design decisions are recorded in [docs/decisions](docs/decisions). The screens being built are described in [docs/design](docs/design).

## Requirements

- Arches 8.2 (`arches>=8.2.0b0,<8.3.0`)
- Python 3.12 or later
- A IIIF Image API server for uploaded images, such as [Cantaloupe](https://cantaloupe-project.github.io/), serving files from a folder Arches can write to. See [Uploading images](docs/uploads.md) for setting it up.

## Installing into an Arches project

1. Install the package.

    For development, clone this repo next to your project and install it in editable mode:

    ```
    gh repo clone archesproject/arches-iiif
    pip install -e arches-iiif --group dev
    ```

    Installing arches-iiif installs Arches as a dependency. If you had installed Arches in editable mode, reinstall it with `pip install -e <path to arches>` afterwards.

    For deployment (once a release is published):

    ```
    pip install arches-iiif
    ```

2. Add `arches_iiif` to `INSTALLED_APPS`, **below** your project and **above** core Arches (`arches.app`, which comes last):

    ```
    INSTALLED_APPS = (
        ...
        "my_project_name",
        "arches_iiif",
        "arches.extensions.querysets",
        "arches.extensions.vue_components",
        "arches.extensions.controlled_lists",
    )
    ```

3. Include the application's URLs in your project's `urls.py`, above core's:

    ```
    urlpatterns.append(path("", include("arches_iiif.urls")))

    # Ensure Arches core urls are superseded by project-level urls
    urlpatterns.append(path("", include("arches.urls")))
    ```

4. Add the package to your project's `package.json` dependencies (once a release is tagged):

    ```
    "arches-iiif": "archesproject/arches-iiif#semver:^0.1.0"
    ```

    For local development this isn't needed: the webpack build finds the editable install through Python.

5. Run the migrations. They register the "IIIF images" page:

    ```
    python manage.py migrate arches_iiif
    ```

6. Restart the Django server and the webpack dev server (`npm start`). Webpack only discovers a new application when it starts.

7. Open **IIIF images** in the side navigation (`/plugins/arches-iiif`). Core's Image Service Manager stays available until arches-iiif can replace it.

8. To bring over manifests made with core's Image Service Manager, run a dry run first, then import:

    ```
    python manage.py arches_iiif_import
    python manage.py arches_iiif_import --commit
    ```

    Canvas and image service IDs are kept, so existing annotations keep working. After importing, edit those services here rather than in core's old page. See [docs/importer.md](docs/importer.md).

9. Optionally, name who provides your images in the project's settings. Manifests of services that don't name their own provider use it:

    ```python
    ARCHES_IIIF_PROVIDER = {"name": "Example Museum", "homepage": "https://museum.example.org"}
    ```

10. Optionally, set how far viewers in Arches may zoom into an image, as a multiple of its full size. The default is 4 (400%); 1 stops at full size:

    ```python
    IIIF_MAX_ZOOM = 4
    ```

    Past full size a viewer enlarges the tiles it already has, so the image server isn't asked for more and no detail is added. The setting has no `ARCHES_IIIF_` prefix because it is meant for every viewer in Arches: the Viewer tab uses it now, and core's IIIF image field should read the same setting. See [Zooming](docs/design/README.md#zooming).

The REST API the screens use is described in [docs/api.md](docs/api.md).

## Developing

### Running the checks

From the repo root, with your Arches project's virtual environment active:

| Check | Command |
|---|---|
| Python tests | `python -W default::DeprecationWarning -m coverage run manage.py test tests --settings="tests.test_settings"` |
| Python formatting | `black --check .` |
| Frontend tests | `npm run vitest` |
| Type check | `npm run ts:check` |
| Lint | `npm run eslint:check` |
| Formatting | `npm run prettier:check` |

`pre-commit install` runs the formatters before each commit.

The frontend commands need `node_modules` and `frontend_configuration`. If you are working inside a project rather than a standalone checkout, symlink them from the project (both are git-ignored):

```
ln -s ../<project>/node_modules node_modules
ln -s ../<project>/frontend_configuration frontend_configuration
```

Running the Python tests regenerates `frontend_configuration/*.json` for this application. If `frontend_configuration` is a symlink into your project, back up the project's copies first and restore them afterwards, or the project's `urls.json` loses its language prefixes.

### Where things live

```
arches_iiif/
├── migrations/                      database migrations (0001 registers the plugin)
├── media/js/views/components/plugins/arches-iiif.js
│                                    mounts the Vue application in the Arches page
├── templates/views/components/plugins/arches-iiif.htm
│                                    the element the Vue application mounts into
├── models.py, validators.py         services, images, sections, fields, versions
├── ordering.py                      keeps image positions contiguous
├── sections.py                      indent, outdent and delete in the section tree
├── manifests.py                     generates IIIF manifests (Presentation 3 and 2.1)
├── importer.py                      imports core's manifests (management command arches_iiif_import)
├── api/                             REST API (Django REST framework)
└── src/arches_iiif/
    ├── api.ts, types.ts             API client and the types it returns
    ├── IiifApp.vue                  application shell: app bar, page, dialogs, toasts
    ├── theme.ts, app-base.css       the design boards' palette and base styles (ADR 0006)
    ├── routes.ts, route-names.ts    vue-router routes under /plugins/arches-iiif
    ├── LibraryPage/                 one folder per page or component, with its tests
    ├── NewServicePage/, ServicePage/
    ├── components/, composables/    shared by the pages: app bar, later-release controls
    ├── utils/                       language maps, IIIF image URLs, dates
    └── test-utils.ts                mounting helpers for component tests
tests/                               Python tests
docs/
├── api.md                           REST API reference
├── manifests.md                     how the manifest generator maps fields and IDs
├── publishing.md                    versions, public manifest addresses, core's copy
├── image-servers.md                 image servers: addresses, permissions, connection tests
├── partner-services.md              partners' manifests: linking or copying, Content State, safe fetching
├── importer.md                      importing core's manifests
├── PLAN.md                          phased delivery plan
├── decisions/                       architecture decision records
└── design/                          screen inventory and component map
```

Code follows the [Arches Vue style guide](AGENTS.md). See [CONTRIBUTING.md](CONTRIBUTING.md) for how pull requests are sized and reviewed.

## License

[GNU Affero General Public License v3.0](LICENSE)
