# 0005. OpenSeadragon for the main image; our own thumbnails

Status: Accepted
Date: 2026-12-29

## Context

The Viewer tab shows one zoomable image with a strip of thumbnails below it and, for large services, an overview bar of every image. Core uses Leaflet with leaflet-iiif for IIIF images.

OpenSeadragon (BSD-3-Clause) is the most widely used deep-zoom viewer for IIIF Image API services. Its built-in reference strip (checked against the 6.1 documentation and source) does not fit the design:

- it needs `sequenceMode`, which makes the viewer own image navigation;
- each thumbnail is a small viewer of its own, which is heavy for hundreds of images;
- its styling is fixed in code, and it emits no events we could use to sync with Vue.

## Decision

- Use OpenSeadragon only for the main image, wrapped in one Vue component that owns its lifecycle (create, open a tile source, destroy) and exposes zoom, rotate and page events.
- Build the thumbnail strip and overview bar in Vue, using IIIF Image API thumbnail URLs (`/full/!w,h/0/default.jpg`), virtualized so only visible thumbnails load.
- Load OpenSeadragon only on the Viewer tab (a separate webpack chunk).

## Consequences

- Thumbnails follow the theme, keyboard and screen-reader rules like the rest of the UI.
- One new dependency of about 250 KB, not loaded on other pages.
- The wrapper is the only place that touches OpenSeadragon's API, so upgrades are contained.
