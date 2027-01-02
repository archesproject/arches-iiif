// Route names, kept apart from routes.ts so pages can link to each other
// without importing the route table (which imports the pages).
export const PLUGIN_SLUG = "arches-iiif";

export const routeNames = {
    library: "library",
    newService: "new-service",
    // The image servers page, on one server or the first.
    imageServers: "image-servers",
    // Opens a service on its default tab.
    service: "service",
    serviceImages: "service-images",
    serviceViewer: "service-viewer",
    serviceSections: "service-sections",
    serviceDetails: "service-details",
    servicePublish: "service-publish",
    // In place of Publish, for a service linked to a partner's manifest.
    serviceSource: "service-source",
} as const;

// On the New image service page, opens Import a manifest by URL.
export const IMPORT_MANIFEST_QUERY = "import";

// On the Images tab, opens Add images.
export const ADD_IMAGES_QUERY = "add";

// On the Sections tab, selects the first run of images outside the sections.
export const OUTSIDE_SECTIONS_QUERY = "outside";
