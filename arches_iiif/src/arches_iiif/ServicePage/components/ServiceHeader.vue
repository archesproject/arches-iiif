<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Tag from "openvue/tag";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";
import ServiceStepper from "@/arches_iiif/ServicePage/components/ServiceStepper.vue";
import ServiceSwitcher from "@/arches_iiif/ServicePage/components/ServiceSwitcher.vue";
import ServiceTabs from "@/arches_iiif/ServicePage/components/ServiceTabs.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";

const SAVE_REQUESTED_EVENT = "save-requested" as const;

const props = defineProps<{
    serviceId: string;
    title: string;
    imageCount: number;
    sectionCount: number;
    // Save saves the open tab's changes to the service: the Details tab's.
    // The other tabs save as they go.
    hasEdits: boolean;
    canSave: boolean;
    isSaving: boolean;
}>();

const emit = defineEmits<{
    (event: typeof SAVE_REQUESTED_EVENT): void;
}>();

const { $gettext } = useGettext();
const laterFeatures = useLaterFeatures();

const saveTitle = computed((): string => {
    if (!props.hasEdits) {
        return $gettext(
            "The Images, Viewer and Sections tabs save each change as you make it.",
        );
    }
    return props.canSave ? "" : $gettext("No changes to save.");
});
</script>

<template>
    <header class="service-header">
        <div class="identity">
            <router-link
                class="back"
                :to="{ name: routeNames.library }"
                :title="$gettext('Back to all image services')"
            >
                <i
                    class="pi pi-chevron-left"
                    aria-hidden="true"
                />
                <span>{{ $gettext("Image services") }}</span>
            </router-link>
            <span
                class="separator"
                aria-hidden="true"
            >
                /
            </span>
            <h1 class="title">
                <ServiceSwitcher
                    :service-id="props.serviceId"
                    :title="props.title"
                />
            </h1>
            <LaterFeature :message="laterFeatures.publishing">
                <Tag
                    class="status"
                    severity="secondary"
                    :value="$gettext('Draft')"
                />
            </LaterFeature>
            <ServiceStepper :service-id="props.serviceId" />
        </div>
        <span
            class="divider"
            aria-hidden="true"
        />
        <ServiceTabs
            :service-id="props.serviceId"
            :image-count="props.imageCount"
            :section-count="props.sectionCount"
        />
        <div class="actions">
            <LaterFeature :message="laterFeatures.manifestPreview">
                <Button
                    size="small"
                    variant="outlined"
                    :label="$gettext('Preview manifest')"
                    :disabled="true"
                />
            </LaterFeature>
            <span :title="saveTitle">
                <Button
                    size="small"
                    :label="$gettext('Save')"
                    :loading="props.isSaving"
                    :disabled="!props.canSave || props.isSaving"
                    @click="emit(SAVE_REQUESTED_EVENT)"
                />
            </span>
        </div>
    </header>
</template>

<style scoped>
.service-header {
    display: flex;
    flex-wrap: wrap;
    align-items: stretch;
    column-gap: 1rem;
    min-block-size: 5rem;
    padding: 0 2.4rem;
    border-block-end: 0.1rem solid var(--p-content-border-color);
    background: var(--p-content-background);
}

.service-header .identity {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem;
    padding: 0.8rem 0;
}

.service-header .back {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    text-decoration: none;
}

.service-header .back .pi {
    font-size: 1.2rem;
}

.service-header .separator {
    color: var(--p-text-muted-color);
}

.service-header .title {
    font-size: inherit;
}

.service-header .divider {
    inline-size: 0.1rem;
    margin: 1.2rem 0.6rem;
    background: var(--p-content-border-color);
}

.service-header .actions {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    padding: 0.8rem 0;
    margin-inline-start: auto;
}

.service-header .actions .p-button {
    min-block-size: 3rem;
}
</style>
