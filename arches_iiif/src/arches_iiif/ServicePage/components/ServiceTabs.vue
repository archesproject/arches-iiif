<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";

interface LiveTab {
    routeName: string;
    label: string;
    count: number | null;
}

interface LaterTab {
    id: string;
    label: string;
    count: number | null;
    message: string;
}

const props = defineProps<{
    serviceId: string;
    imageCount: number;
    sectionCount: number;
}>();

const { $gettext } = useGettext();
const laterFeatures = useLaterFeatures();

const liveTabs = computed((): LiveTab[] => [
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
]);

// The tabs later releases switch on, in the boards' order after Viewer.
const laterTabs = computed((): LaterTab[] => [
    {
        id: "sections",
        label: $gettext("Sections"),
        count: props.sectionCount || null,
        message: laterFeatures.sectionsTab,
    },
    {
        id: "details",
        label: $gettext("Details"),
        count: null,
        message: laterFeatures.detailsTab,
    },
    {
        id: "publish",
        label: $gettext("Publish"),
        count: null,
        message: laterFeatures.publishing,
    },
]);
</script>

<template>
    <nav
        class="service-tabs"
        :aria-label="$gettext('Service sections')"
    >
        <router-link
            v-for="tab in liveTabs"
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
        <LaterFeature
            v-for="tab in laterTabs"
            :key="tab.id"
            :message="tab.message"
        >
            <span
                class="tab disabled"
                aria-disabled="true"
            >
                <span>{{ tab.label }}</span>
                <span
                    v-if="tab.count !== null"
                    class="count"
                >
                    {{ tab.count }}
                </span>
            </span>
        </LaterFeature>
    </nav>
</template>

<style scoped>
.service-tabs {
    display: flex;
    align-self: stretch;
    gap: 2rem;
}

.service-tabs .later-feature {
    align-self: stretch;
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

.service-tabs .tab.disabled {
    cursor: default;
    opacity: 0.6;
}

.service-tabs .tab.disabled:hover {
    color: var(--p-text-muted-color);
}

.service-tabs .tab .count {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    font-weight: 400;
}
</style>
