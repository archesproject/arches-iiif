import { inject, provide, ref } from "vue";

import type { InjectionKey, Ref } from "vue";

import type { Service } from "@/arches_iiif/types.ts";

// The open service, shared by the service page with its tabs. Null while it
// loads or if it failed to load.
const SERVICE_KEY: InjectionKey<Ref<Service | null>> = Symbol(
    "arches-iiif.service",
);

export function provideService(service: Ref<Service | null>): void {
    provide(SERVICE_KEY, service);
}

// A tab mounted outside a service page (in a test) sees no service.
export function useService(): Ref<Service | null> {
    return inject(SERVICE_KEY, () => ref(null), true);
}
