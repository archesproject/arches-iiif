<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import { routeNames } from "@/arches_iiif/route-names.ts";

interface ServiceTab {
    routeName: string;
    label: string;
    count: number | null;
}

const props = defineProps<{
    serviceId: string;
    imageCount: number;
    sectionCount: number;
    // A linked service has Source in place of Publish.
    isLinked: boolean;
}>();

const { $gettext } = useGettext();

const tabs = computed((): ServiceTab[] => [
    {
        routeName: routeNames.serviceImages,
        label: $gettext("Images"),
        count: props.imageCount,
    },
    {
        routeName: routeNames.serviceViewer,
        label: $gettext("Viewer"),
        count: null,
    },
    {
        routeName: routeNames.serviceSections,
        label: $gettext("Sections"),
        count: props.sectionCount || null,
    },
    {
        routeName: routeNames.serviceDetails,
        label: $gettext("Details"),
        count: null,
    },
    props.isLinked
        ? {
              routeName: routeNames.serviceSource,
              label: $gettext("Source"),
              count: null,
          }
        : {
              routeName: routeNames.servicePublish,
              label: $gettext("Publish"),
              count: null,
          },
]);
</script>

<template>
    <nav
        class="service-tabs"
        :aria-label="$gettext('Service sections')"
    >
        <router-link
            v-for="tab in tabs"
            v-slot="{ href, navigate, isActive }"
            :key="tab.routeName"
            custom
            :to="{
                name: tab.routeName,
                params: { serviceId: props.serviceId },
            }"
        >
            <a
                class="tab"
                :class="{ active: isActive }"
                :href="href"
                :aria-current="isActive ? 'page' : undefined"
                @click="navigate"
            >
                <span>{{ tab.label }}</span>
                <span
                    v-if="tab.count !== null"
                    class="count"
                >
                    {{ tab.count }}
                </span>
            </a>
        </router-link>
    </nav>
</template>

<style scoped>
.service-tabs {
    display: flex;
    align-self: stretch;
    gap: 2rem;
}

.service-tabs .tab {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0 0.2rem;
    border-block-end: 0.2rem solid transparent;
    color: var(--p-text-muted-color);
    text-decoration: none;
}

.service-tabs .tab:hover {
    color: var(--p-text-color);
}

.service-tabs .tab.active {
    border-block-end-color: var(--p-primary-color);
    color: var(--p-primary-color);
    font-weight: 600;
}

/* Counts are chips: grey, or the primary colour on the active tab. */
.service-tabs .tab .count {
    padding: 0.1rem 0.7rem;
    border-radius: 1rem;
    background: var(--iiif-tag-secondary-background);
    color: var(--iiif-tag-secondary-color);
    font-size: 1.1rem;
    font-weight: 600;
    line-height: 1.6rem;
}

.service-tabs .tab.active .count {
    background: var(--iiif-tag-primary-background);
    color: var(--iiif-tag-primary-color);
}
</style>
