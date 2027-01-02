import { computed } from "vue";
import { useRoute } from "vue-router";

import { libraryLocation } from "@/arches_iiif/utils/library-query.ts";

import type { ComputedRef } from "vue";
import type { RouteLocationRaw } from "vue-router";

// The library as it was last shown in this tab, for links back to it.
// Read again on every navigation, since the library keeps it as it changes.
export function useLibraryLink(): ComputedRef<RouteLocationRaw> {
    const route = useRoute();
    return computed((): RouteLocationRaw => {
        void route.fullPath;
        return libraryLocation();
    });
}
