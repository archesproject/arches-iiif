# 0002. Store services as structured data; generate manifests on publish

Status: Accepted
Date: 2026-12-29

## Context

Core stores each manifest as one Presentation 2 JSON document (`iiif_manifests.manifest`) and edits it in place. The designed features need to query and change parts of a service independently:

- ordered images, and services with hundreds of them (paging, filtering by missing fields);
- nested sections (IIIF ranges) that can be indented, outdented and deleted while keeping their children;
- "Other fields" at three levels (service, section, image), in several languages, with coverage counts ("12 of 200 images have no date");
- drafts that are saved but not yet published, and numbered published versions;
- image servers, local and partner, instead of one hard-coded Cantaloupe URL.

Doing these by rewriting one JSON document is slow for large services, hard to validate, and makes concurrent edits clobber each other.

## Decision

Store services in tables:

- **Service**: label, summary, rights, required statement, provider, viewing direction, behavior; belongs to an ImageServer for new uploads.
- **ServiceImage**: one per canvas, with an explicit position, its image service URL, size and canvas ID.
- **Section**: a range, with a parent section (a tree of any depth) and its first and last image.
- **FieldDefinition / FieldValue**: Other fields, multilingual, attached to a service, a section or an image.
- **ImageServer**: local or partner, with its base URL.
- **PublishedVersion**: a frozen copy of the generated manifest JSON (Presentation 3 and 2) and who published it when.

Manifest JSON is generated from these tables. Editing never touches published JSON; publishing creates a new PublishedVersion.

## Consequences

- Large services page and filter in the database rather than in the browser.
- The generator is the single place that knows the IIIF formats, and is tested with stored example manifests.
- A published manifest never changes underneath a viewer; a new version does.
- More tables and migrations than core's single table, and an importer is needed for existing data ([0004](0004-coexist-with-core.md)).
- Fields that IIIF allows but we don't model can't be edited, only carried over if we store them. Phase 1 decides which extra properties are kept verbatim.
