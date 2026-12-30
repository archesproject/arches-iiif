import { ref, watchEffect } from "vue";

import {
    fetchChanges,
    fetchChecks,
    fetchVersions,
    publishService,
    restoreVersion,
} from "@/arches_iiif/api.ts";

import type { Ref } from "vue";

import type {
    PublishChanges,
    PublishCheck,
    PublishedVersion,
} from "@/arches_iiif/types.ts";

export interface Publishing {
    // Newest (live) first.
    versions: Ref<PublishedVersion[]>;
    isLoading: Ref<boolean>;
    // Why the versions couldn't be loaded, or the last publish failed.
    error: Ref<string | null>;
    checks: Ref<PublishCheck[]>;
    isChecking: Ref<boolean>;
    checksError: Ref<string | null>;
    // Null until loaded, or if they couldn't be.
    changes: Ref<PublishChanges | null>;
    isLoadingChanges: Ref<boolean>;
    isPublishing: Ref<boolean>;
    // Runs the checks again.
    recheck: () => void;
    // Publishes the service as its next version. Resolves to the new
    // version, or null if publishing failed (see error).
    publish: () => Promise<PublishedVersion | null>;
    // Publishes version `number`'s manifests again, as the next version.
    // Resolves like publish.
    restore: (number: number) => Promise<PublishedVersion | null>;
}

interface Loader<Result> {
    fetch: (serviceId: string) => Promise<Result>;
    apply: (result: Result) => void;
    fail: (message: string) => void;
    loading: Ref<boolean>;
}

function messageOf(caught: unknown): string {
    return caught instanceof Error ? caught.message : String(caught);
}

export function usePublishing(serviceId: Ref<string>): Publishing {
    const versions = ref<PublishedVersion[]>([]);
    const isLoading = ref(true);
    const error = ref<string | null>(null);
    const checks = ref<PublishCheck[]>([]);
    const isChecking = ref(true);
    const checksError = ref<string | null>(null);
    const changes = ref<PublishChanges | null>(null);
    const isLoadingChanges = ref(true);
    const isPublishing = ref(false);
    const checkRuns = ref(0);

    // Loads for the service shown, and drops answers that arrive after it
    // changed.
    async function load<Result>(
        id: string,
        loader: Loader<Result>,
    ): Promise<void> {
        loader.loading.value = true;
        try {
            const result = await loader.fetch(id);
            if (id === serviceId.value) {
                loader.apply(result);
            }
        } catch (caught) {
            if (id === serviceId.value) {
                loader.fail(messageOf(caught));
            }
        } finally {
            if (id === serviceId.value) {
                loader.loading.value = false;
            }
        }
    }

    function loadChanges(id: string): Promise<void> {
        return load(id, {
            fetch: fetchChanges,
            apply: (loaded) => {
                changes.value = loaded;
            },
            fail: () => {
                changes.value = null;
            },
            loading: isLoadingChanges,
        });
    }

    watchEffect(() => {
        const id = serviceId.value;
        error.value = null;
        void load(id, {
            fetch: fetchVersions,
            apply: (loaded) => {
                versions.value = loaded;
            },
            fail: (message) => {
                versions.value = [];
                error.value = message;
            },
            loading: isLoading,
        });
        void loadChanges(id);
    });

    watchEffect(() => {
        const id = serviceId.value;
        void checkRuns.value;
        checksError.value = null;
        void load(id, {
            fetch: fetchChecks,
            apply: (loaded) => {
                checks.value = loaded;
            },
            fail: (message) => {
                checks.value = [];
                checksError.value = message;
            },
            loading: isChecking,
        });
    });

    function recheck(): void {
        checkRuns.value += 1;
    }

    // Publishes, and adds the new version to the list.
    async function publishWith(
        send: (id: string) => Promise<PublishedVersion>,
    ): Promise<PublishedVersion | null> {
        isPublishing.value = true;
        error.value = null;
        try {
            const version = await send(serviceId.value);
            versions.value = [version, ...versions.value];
            void loadChanges(serviceId.value);
            return version;
        } catch (caught) {
            error.value = messageOf(caught);
            return null;
        } finally {
            isPublishing.value = false;
        }
    }

    function publish(): Promise<PublishedVersion | null> {
        return publishWith((id) => publishService(id));
    }

    function restore(number: number): Promise<PublishedVersion | null> {
        return publishWith((id) => restoreVersion(id, number));
    }

    return {
        versions,
        isLoading,
        error,
        checks,
        isChecking,
        checksError,
        changes,
        isLoadingChanges,
        isPublishing,
        recheck,
        publish,
        restore,
    };
}
