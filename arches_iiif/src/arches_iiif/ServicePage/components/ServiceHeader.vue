<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Tag from "openvue/tag";

import PublishChangesButton from "@/arches_iiif/components/PublishChangesButton.vue";
import PublishStatus from "@/arches_iiif/components/PublishStatus.vue";
import ServiceStepper from "@/arches_iiif/ServicePage/components/ServiceStepper.vue";
import ServiceSwitcher from "@/arches_iiif/ServicePage/components/ServiceSwitcher.vue";
import ServiceTabs from "@/arches_iiif/ServicePage/components/ServiceTabs.vue";

import { routeNames } from "@/arches_iiif/route-names.ts";

const SAVE_REQUESTED_EVENT = "save-requested" as const;
const PREVIEW_REQUESTED_EVENT = "preview-requested" as const;

const props = defineProps<{
    serviceId: string;
    title: string;
    imageCount: number;
    sectionCount: number;
    publishedVersion: number | null;
    hasUnpublishedChanges: boolean;
    // On the Publish tab the tab itself is where edits are published.
    isPublishTab: boolean;
    // A service linked to a partner's manifest: read only, so it has the
    // partner's manifest and Make a copy where others have Save.
    isLinked: boolean;
    sourceUrl: string;
    // Save saves the open tab's changes to the service: the Details tab's.
    // The other tabs save as they go.
    hasEdits: boolean;
    canSave: boolean;
    isSaving: boolean;
}>();

const emit = defineEmits<{
    (event: typeof SAVE_REQUESTED_EVENT): void;
    (event: typeof PREVIEW_REQUESTED_EVENT): void;
}>();

const { $gettext } = useGettext();

// A draft is all unpublished, so only a published service offers this.
const showsPublishChanges = computed(
    (): boolean =>
        props.publishedVersion !== null &&
        props.hasUnpublishedChanges &&
        !props.isPublishTab,
);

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
            <Tag
                v-if="props.isLinked"
                class="partner-tag"
                severity="warn"
                :value="$gettext('Partner · read only')"
            />
            <template v-else>
                <PublishStatus :published-version="props.publishedVersion" />
                <PublishChangesButton
                    v-if="showsPublishChanges"
                    :service-id="props.serviceId"
                    :published-version="props.publishedVersion as number"
                />
            </template>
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
            :is-linked="props.isLinked"
        />
        <div
            v-if="props.isLinked"
            class="actions"
        >
            <Button
                as="a"
                size="small"
                variant="outlined"
                target="_blank"
                rel="noopener"
                :href="props.sourceUrl"
                :label="$gettext('Partner’s manifest')"
                :title="$gettext('Open the partner’s IIIF manifest')"
            />
            <Button
                as="router-link"
                size="small"
                :label="$gettext('Make a copy')"
                :title="$gettext('Make an editable copy of this service')"
                :to="{
                    name: routeNames.serviceSource,
                    params: { serviceId: props.serviceId },
                }"
            />
        </div>
        <div
            v-else
            class="actions"
        >
            <Button
                size="small"
                variant="outlined"
                :label="$gettext('Preview manifest')"
                @click="emit(PREVIEW_REQUESTED_EVENT)"
            />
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

.service-header .actions a.p-button {
    text-decoration: none;
}
</style>
