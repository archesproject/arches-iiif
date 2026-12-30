import { inject, provide, ref } from "vue";

import type { InjectionKey, Ref } from "vue";

export interface ServicesChanged {
    // Goes up by one each time a service or image server is created,
    // changed or removed.
    version: Ref<number>;
    notify: () => void;
}

const SERVICES_CHANGED_KEY: InjectionKey<ServicesChanged> = Symbol(
    "arches-iiif.services-changed",
);

function makeServicesChanged(): ServicesChanged {
    const version = ref(0);
    function notify(): void {
        version.value += 1;
    }
    return { version, notify };
}

// Called by the app root, so the app bar's counts follow changes that the
// pages make.
export function provideServicesChanged(): ServicesChanged {
    const servicesChanged = makeServicesChanged();
    provide(SERVICES_CHANGED_KEY, servicesChanged);
    return servicesChanged;
}

// Outside the app (a page mounted on its own in a test) changes go nowhere.
export function useServicesChanged(): ServicesChanged {
    return inject(SERVICES_CHANGED_KEY, makeServicesChanged, true);
}
