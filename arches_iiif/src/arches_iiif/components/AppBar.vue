<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import { useRoute } from "vue-router";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { fetchImageServers, fetchServices } from "@/arches_iiif/api.ts";
import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { useServicesChanged } from "@/arches_iiif/composables/use-services-changed.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";

const route = useRoute();
const { $gettext } = useGettext();
const laterFeatures = useLaterFeatures();
const { version } = useServicesChanged();

const serviceCount = ref<number | null>(null);
const serverCount = ref<number | null>(null);

const onLibrary = computed((): boolean => route.name === routeNames.library);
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
    try {
        const servers = await fetchImageServers();
        serverCount.value = servers.length;
    } catch {
        serverCount.value = null;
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
                class="pill active"
                :to="{ name: routeNames.library }"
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
            <LaterFeature :message="laterFeatures.imageServers">
                <span
                    class="pill disabled"
                    aria-disabled="true"
                >
                    <span>{{ $gettext("Image servers") }}</span>
                    <span
                        v-if="serverCount !== null"
                        class="count"
                    >
                        {{ serverCount }}
                    </span>
                </span>
            </LaterFeature>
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

.app-bar .pill.disabled {
    cursor: default;
    opacity: 0.6;
}

.app-bar .pill .count {
    font-weight: 400;
    opacity: 0.75;
}

.app-bar .new-service {
    color: var(--p-primary-contrast-color);
    text-decoration: none;
}
</style>
