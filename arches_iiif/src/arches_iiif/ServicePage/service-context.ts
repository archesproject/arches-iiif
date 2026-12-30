import { inject, provide, reactive, ref } from "vue";

import type { InjectionKey, Ref } from "vue";

import { noFilters } from "@/arches_iiif/ServicePage/image-filters.ts";

import type { ImageFilters } from "@/arches_iiif/ServicePage/types.ts";
import type { Service } from "@/arches_iiif/types.ts";

export interface ServiceContext {
    // The open service. Null while it loads or if it failed to load.
    service: Ref<Service | null>;
    // Loads the service again, after a tab changes its images or sections.
    reload: () => void;
    // Shows a service a tab has just saved, as the API returned it.
    applyService: (changed: Service) => void;
    // The filter set on the Images tab. The Viewer steps through the same
    // images, so it lives here rather than in either tab.
    filters: ImageFilters;
}

const SERVICE_KEY: InjectionKey<ServiceContext> = Symbol("arches-iiif.service");

// Called by the service page, which owns the service.
export function provideService(context: ServiceContext): void {
    provide(SERVICE_KEY, context);
}

// A tab mounted outside a service page (in a test) sees no service.
export function useService(): ServiceContext {
    return inject(
        SERVICE_KEY,
        () => ({
            service: ref(null),
            reload: () => {},
            applyService: () => {},
            filters: reactive(noFilters()),
        }),
        true,
    );
}
