import { computed } from "vue";
import { useRoute } from "vue-router";

import { routeNames } from "@/arches_iiif/route-names.ts";

import type { ComputedRef } from "vue";

// The service page's tabs, by route name.
const TAB_ROUTE_NAMES: readonly string[] = [
    routeNames.serviceImages,
    routeNames.serviceViewer,
    routeNames.serviceSections,
    routeNames.serviceDetails,
    routeNames.servicePublish,
    routeNames.serviceSource,
];

// Where a link to another service goes: the tab open now, so switching
// services keeps it. Before a tab is open, the service route, which opens
// the tab that suits the service's size. The service page sends Publish on
// to Source (or back) when the other service needs it.
export function useCurrentTab(): ComputedRef<string> {
    const route = useRoute();
    return computed((): string => {
        const name = String(route.name);
        return TAB_ROUTE_NAMES.includes(name) ? name : routeNames.service;
    });
}
