<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import { useRoute } from "vue-router";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import { fetchImageServers, fetchServices } from "@/arches_iiif/api.ts";
import { useLibraryLink } from "@/arches_iiif/composables/use-library-link.ts";
import { useServicesChanged } from "@/arches_iiif/composables/use-services-changed.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";

import type { ImageServer } from "@/arches_iiif/types.ts";

const route = useRoute();
const { $gettext, interpolate } = useGettext();
const libraryLink = useLibraryLink();
const { version } = useServicesChanged();

const serviceCount = ref<number | null>(null);
const servers = ref<ImageServer[] | null>(null);

const onServers = computed(
    (): boolean => route.name === routeNames.imageServers,
);
// The services pill covers the library and every service page.
const onServices = computed((): boolean => !onServers.value);
const onLibrary = computed((): boolean => route.name === routeNames.library);

// How many servers are online, or that none is set up.
const serverBadge = computed((): string | null => {
    if (servers.value === null) {
        return null;
    }
    if (servers.value.length === 0) {
        return $gettext("Not set up");
    }
    const online = servers.value.filter(
        (server) => server.status === "online",
    ).length;
    return online > 0
        ? interpolate($gettext("● %{count} online"), { count: online })
        : String(servers.value.length);
});
const showNewButton = computed(
    (): boolean => route.name !== routeNames.newService,
);

watchEffect(async () => {
    void version.value;
    try {
        const result = await fetchServices({ limit: 1 });
        serviceCount.value = result.count;
    } catch {
        // The count is a hint; the page itself reports a failed load.
        serviceCount.value = null;
    }
});

watchEffect(async () => {
    void version.value;
    // Opening the servers page tests them, so look again when leaving it.
    void onServers.value;
    try {
        servers.value = await fetchImageServers();
    } catch {
        servers.value = null;
    }
});
</script>

<template>
    <div class="app-bar">
        <nav
            class="pills"
            :aria-label="$gettext('IIIF manager')"
        >
            <router-link
                class="pill"
                :class="{ active: onServices }"
                :to="libraryLink"
                :aria-current="onLibrary ? 'page' : undefined"
            >
                <span>{{ $gettext("Image services") }}</span>
                <span
                    v-if="serviceCount !== null"
                    class="count"
                >
                    {{ serviceCount }}
                </span>
            </router-link>
            <router-link
                class="pill"
                :class="{ active: onServers }"
                :to="{ name: routeNames.imageServers }"
                :aria-current="onServers ? 'page' : undefined"
            >
                <span>{{ $gettext("Image servers") }}</span>
                <span
                    v-if="serverBadge !== null"
                    class="count"
                    :class="{ warn: servers?.length === 0 }"
                >
                    {{ serverBadge }}
                </span>
            </router-link>
        </nav>
        <Button
            v-if="showNewButton"
            as="router-link"
            class="new-service"
            icon="pi pi-plus"
            :label="$gettext('New image service')"
            :to="{ name: routeNames.newService }"
        />
    </div>
</template>

<style scoped>
.app-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.2rem;
    min-block-size: 5.2rem;
    padding: 0.8rem 2.4rem;
    border-block-end: 0.1rem solid var(--p-content-border-color);
    background: var(--p-content-background);
}

.app-bar .pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
    margin-inline-end: auto;
}

.app-bar .pill {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.6rem 1.4rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 10rem;
    background: var(--p-content-background);
    color: var(--p-text-color);
    font-size: 1.2rem;
    font-weight: 600;
    text-decoration: none;
}

.app-bar .pill.active {
    border-color: var(--p-primary-color);
    background: var(--p-primary-color);
    color: var(--p-primary-contrast-color);
}

.app-bar .pill .count {
    font-weight: 400;
    opacity: 0.75;
}

.app-bar .pill .count.warn {
    padding: 0 0.6rem;
    border-radius: 10rem;
    background: var(--iiif-tag-warn-background);
    color: var(--iiif-tag-warn-color);
    font-weight: 600;
    opacity: 1;
}

.app-bar .new-service {
    color: var(--p-primary-contrast-color);
    text-decoration: none;
}
</style>
