import { inject, provide, ref } from "vue";

import type { InjectionKey, Ref } from "vue";

import type { Service } from "@/arches_iiif/types.ts";

export interface ServiceContext {
    // The open service. Null while it loads or if it failed to load.
    service: Ref<Service | null>;
    // Loads the service again, after a tab changes its images or sections.
    reload: () => void;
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
        () => ({ service: ref(null), reload: () => {} }),
        true,
    );
}
