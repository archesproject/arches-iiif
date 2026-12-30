import { ref, watchEffect } from "vue";

import { fetchVersions, publishService } from "@/arches_iiif/api.ts";

import type { Ref } from "vue";

import type { PublishedVersion } from "@/arches_iiif/types.ts";

export interface Publishing {
    // Newest (live) first.
    versions: Ref<PublishedVersion[]>;
    isLoading: Ref<boolean>;
    // Why the versions couldn't be loaded, or the last publish failed.
    error: Ref<string | null>;
    isPublishing: Ref<boolean>;
    // Publishes the service as its next version. Resolves to the new
    // version, or null if publishing failed (see error).
    publish: () => Promise<PublishedVersion | null>;
}

function messageOf(caught: unknown): string {
    return caught instanceof Error ? caught.message : String(caught);
}

export function usePublishing(serviceId: Ref<string>): Publishing {
    const versions = ref<PublishedVersion[]>([]);
    const isLoading = ref(true);
    const error = ref<string | null>(null);
    const isPublishing = ref(false);

    watchEffect(async () => {
        const id = serviceId.value;
        isLoading.value = true;
        error.value = null;
        try {
            const loaded = await fetchVersions(id);
            if (id === serviceId.value) {
                versions.value = loaded;
            }
        } catch (caught) {
            if (id === serviceId.value) {
                versions.value = [];
                error.value = messageOf(caught);
            }
        } finally {
            if (id === serviceId.value) {
                isLoading.value = false;
            }
        }
    });

    async function publish(): Promise<PublishedVersion | null> {
        isPublishing.value = true;
        error.value = null;
        try {
            const version = await publishService(serviceId.value);
            versions.value = [version, ...versions.value];
            return version;
        } catch (caught) {
            error.value = messageOf(caught);
            return null;
        } finally {
            isPublishing.value = false;
        }
    }

    return { versions, isLoading, error, isPublishing, publish };
}
