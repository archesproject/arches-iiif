import arches from "arches";

import ImageServersPage from "@/arches_iiif/ImageServersPage/ImageServersPage.vue";
import LibraryPage from "@/arches_iiif/LibraryPage/LibraryPage.vue";
import NewServicePage from "@/arches_iiif/NewServicePage/NewServicePage.vue";
import ServicePage from "@/arches_iiif/ServicePage/ServicePage.vue";
import DetailsTab from "@/arches_iiif/ServicePage/DetailsTab/DetailsTab.vue";
import PublishTab from "@/arches_iiif/ServicePage/PublishTab/PublishTab.vue";
import SourceTab from "@/arches_iiif/ServicePage/SourceTab/SourceTab.vue";
import ImagesTab from "@/arches_iiif/ServicePage/ImagesTab/ImagesTab.vue";
import SectionsTab from "@/arches_iiif/ServicePage/SectionsTab/SectionsTab.vue";
import ViewerTab from "@/arches_iiif/ServicePage/ViewerTab/ViewerTab.vue";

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
        path: `${BASE_PATH}/servers/:serverId?`,
        name: routeNames.imageServers,
        component: ImageServersPage,
        props: true,
    },
    {
        path: `${BASE_PATH}/services/:serviceId`,
        name: routeNames.service,
        component: ServicePage,
        props: true,
        // The service page sends this route on to the service's opening tab,
        // which depends on how many images it has (docs/design, "Size bands").
        children: [
            {
                path: "images",
                name: routeNames.serviceImages,
                component: ImagesTab,
                props: true,
            },
            {
                path: "viewer",
                name: routeNames.serviceViewer,
                component: ViewerTab,
                props: true,
            },
            {
                path: "sections",
                name: routeNames.serviceSections,
                component: SectionsTab,
                props: true,
            },
            {
                path: "details",
                name: routeNames.serviceDetails,
                component: DetailsTab,
                props: true,
            },
            {
                path: "publish",
                name: routeNames.servicePublish,
                component: PublishTab,
                props: true,
            },
            {
                path: "source",
                name: routeNames.serviceSource,
                component: SourceTab,
                props: true,
            },
        ],
    },
];
