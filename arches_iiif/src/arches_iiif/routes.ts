import arches from "arches";

import LibraryPage from "@/arches_iiif/LibraryPage/LibraryPage.vue";

export const PLUGIN_SLUG = "arches-iiif";

export const routeNames = {
    library: "library",
} as const;

export const routes = [
    {
        path: arches.urls.plugin(PLUGIN_SLUG),
        name: routeNames.library,
        component: LibraryPage,
    },
];
