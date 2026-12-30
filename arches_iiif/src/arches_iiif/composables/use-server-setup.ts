import { computed, ref, watchEffect } from "vue";

import { fetchImageServerSetup, fetchImageServers } from "@/arches_iiif/api.ts";

import type { ComputedRef, Ref } from "vue";

import type { ImageServer, ImageServerSetup } from "@/arches_iiif/types.ts";

export interface ServerSetup {
    // Servers Arches manages, the default first; empty until loaded.
    localServers: Ref<ImageServer[]>;
    // True once both are loaded, or failed to.
    isLoaded: Ref<boolean>;
    // The servers loaded and none is one Arches manages, so nothing can be
    // uploaded yet. False while loading or if the list couldn't be loaded.
    needsServer: ComputedRef<boolean>;
    // What the user may do with servers; null until loaded, or if it failed.
    setup: Ref<ImageServerSetup | null>;
    canAdd: ComputedRef<boolean>;
}

// Whether uploading can work yet, for the screens that explain it.
export function useServerSetup(): ServerSetup {
    const localServers = ref<ImageServer[]>([]);
    const isLoaded = ref(false);
    const loadFailed = ref(false);
    const setup = ref<ImageServerSetup | null>(null);

    const needsServer = computed(
        (): boolean =>
            isLoaded.value &&
            !loadFailed.value &&
            localServers.value.length === 0,
    );

    const canAdd = computed((): boolean => setup.value?.can_add ?? false);

    watchEffect(async () => {
        const [servers, loadedSetup] = await Promise.allSettled([
            fetchImageServers(),
            fetchImageServerSetup(),
        ]);
        if (servers.status === "fulfilled") {
            localServers.value = servers.value
                .filter((server) => server.kind === "local")
                .sort(
                    (first, second) =>
                        Number(second.is_default) - Number(first.is_default),
                );
        } else {
            loadFailed.value = true;
        }
        // Without it, treated as no permission: the screens say who can help.
        setup.value =
            loadedSetup.status === "fulfilled" ? loadedSetup.value : null;
        isLoaded.value = true;
    });

    return { localServers, isLoaded, needsServer, setup, canAdd };
}
