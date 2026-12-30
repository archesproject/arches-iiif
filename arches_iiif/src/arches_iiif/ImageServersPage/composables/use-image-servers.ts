import { ref } from "vue";

import {
    createImageServer,
    deleteImageServer,
    fetchImageServerSetup,
    fetchImageServers,
    testImageServer,
    updateImageServer,
} from "@/arches_iiif/api.ts";

import type { Ref } from "vue";

import type {
    ImageServer,
    ImageServerChanges,
    ImageServerSetup,
} from "@/arches_iiif/types.ts";

export interface ImageServers {
    // The default first, then local servers, then partners.
    servers: Ref<ImageServer[]>;
    setup: Ref<ImageServerSetup | null>;
    isLoading: Ref<boolean>;
    // Why the servers couldn't be loaded.
    error: Ref<string | null>;
    // The servers being tested now.
    testing: Ref<string[]>;
    load: () => Promise<void>;
    // Tests a server and keeps its new status. Resolves false if the test
    // couldn't run.
    test: (serverId: string) => Promise<boolean>;
    // Adds a server and tests it. Rejects with the API's error.
    add: (changes: ImageServerChanges) => Promise<ImageServer>;
    // Rejects with the API's error.
    save: (serverId: string, changes: ImageServerChanges) => Promise<void>;
    remove: (serverId: string) => Promise<void>;
}

function messageOf(caught: unknown): string {
    return caught instanceof Error ? caught.message : String(caught);
}

export function useImageServers(): ImageServers {
    const servers = ref<ImageServer[]>([]);
    const setup = ref<ImageServerSetup | null>(null);
    const isLoading = ref(true);
    const error = ref<string | null>(null);
    const testing = ref<string[]>([]);

    function replace(server: ImageServer): void {
        servers.value = servers.value.map((existing) =>
            existing.id === server.id ? server : existing,
        );
    }

    async function load(): Promise<void> {
        isLoading.value = true;
        error.value = null;
        try {
            const [loaded, loadedSetup] = await Promise.all([
                fetchImageServers(),
                fetchImageServerSetup(),
            ]);
            servers.value = loaded;
            setup.value = loadedSetup;
        } catch (caught) {
            error.value = messageOf(caught);
        } finally {
            isLoading.value = false;
        }
    }

    async function test(serverId: string): Promise<boolean> {
        testing.value = [...testing.value, serverId];
        try {
            replace(await testImageServer(serverId));
            return true;
        } catch {
            return false;
        } finally {
            testing.value = testing.value.filter((id) => id !== serverId);
        }
    }

    async function add(changes: ImageServerChanges): Promise<ImageServer> {
        const added = await createImageServer(changes);
        // Adding a default moves it, so the others may have changed too.
        await load();
        void test(added.id);
        return added;
    }

    async function save(
        serverId: string,
        changes: ImageServerChanges,
    ): Promise<void> {
        await updateImageServer(serverId, changes);
        await load();
    }

    async function remove(serverId: string): Promise<void> {
        await deleteImageServer(serverId);
        servers.value = servers.value.filter(
            (server) => server.id !== serverId,
        );
    }

    return {
        servers,
        setup,
        isLoading,
        error,
        testing,
        load,
        test,
        add,
        save,
        remove,
    };
}
