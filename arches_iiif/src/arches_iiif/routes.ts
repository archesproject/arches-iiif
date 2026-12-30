import arches from "arches";

import LibraryPage from "@/arches_iiif/LibraryPage/LibraryPage.vue";
import NewServicePage from "@/arches_iiif/NewServicePage/NewServicePage.vue";
import ServicePage from "@/arches_iiif/ServicePage/ServicePage.vue";
import ImagesTab from "@/arches_iiif/ServicePage/ImagesTab/ImagesTab.vue";

import { PLUGIN_SLUG, routeNames } from "@/arches_iiif/route-names.ts";

const BASE_PATH = arches.urls.plugin(PLUGIN_SLUG);

export const routes = [
    {
        path: BASE_PATH,
        name: routeNames.library,
        component: LibraryPage,
    },
    {
        path: `${BASE_PATH}/new`,
        name: routeNames.newService,
        component: NewServicePage,
    },
    {
        path: `${BASE_PATH}/services/:serviceId`,
        name: routeNames.service,
        component: ServicePage,
        props: true,
        // Until the Viewer tab arrives, every service opens on Images.
        redirect: { name: routeNames.serviceImages },
        children: [
            {
                path: "images",
                name: routeNames.serviceImages,
                component: ImagesTab,
                props: true,
            },
        ],
    },
];
