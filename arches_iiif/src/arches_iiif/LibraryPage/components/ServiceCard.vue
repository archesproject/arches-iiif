<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Checkbox from "openvue/checkbox";

import DeleteServiceButton from "@/arches_iiif/LibraryPage/components/DeleteServiceButton.vue";
import PublishStatusLine from "@/arches_iiif/LibraryPage/components/PublishStatusLine.vue";

import { routeNames } from "@/arches_iiif/route-names.ts";
import { formatShortDate } from "@/arches_iiif/utils/dates.ts";

import type { BulkItemState } from "@/arches_iiif/LibraryPage/composables/use-bulk-actions.ts";
import type { ServiceRow } from "@/arches_iiif/LibraryPage/types.ts";
import type { BulkAction } from "@/arches_iiif/types.ts";

const DELETE_REQUESTED_EVENT = "delete-requested" as const;
const SELECTION_TOGGLED_EVENT = "selection-toggled" as const;

const props = defineProps<{
    serviceId: string;
    title: string;
    summary: string;
    imageCount: number;
    coverUrl: string | null;
    updatedAt: string;
    publishedVersion: number | null;
    publishedAt: string | null;
    hasUnpublishedChanges: boolean;
    source: ServiceRow["source"];
    annotatedImageCount: number;
    isSelected: boolean;
    // Some service is selected: every card shows its checkbox.
    isSelecting: boolean;
    // The bulk action under way, and this service's part in it (null when
    // it has none). No service can be selected meanwhile.
    bulkAction: BulkAction | null;
    bulkState: BulkItemState | null;
}>();

const emit = defineEmits<{
    (event: typeof DELETE_REQUESTED_EVENT): void;
    (event: typeof SELECTION_TOGGLED_EVENT): void;
}>();

const { $gettext, $ngettext, interpolate, current } = useGettext();

const imageCountText = computed((): string =>
    interpolate(
        $ngettext("%{count} image", "%{count} images", props.imageCount),
        { count: props.imageCount },
    ),
);

const sourceNames = computed((): Record<ServiceRow["source"], string> => ({
    hosted: $gettext("Hosted"),
    linked: $gettext("Linked"),
    copy: $gettext("Partner copy"),
}));

// Shown only for a service in the run under way.
const bulkStateText = computed((): string => {
    const words: Record<BulkAction, Record<BulkItemState, string>> = {
        publish: {
            done: $gettext("Published"),
            busy: $gettext("Publishing…"),
            queued: $gettext("Waiting"),
        },
        delete: {
            done: $gettext("Deleted"),
            busy: $gettext("Deleting…"),
            queued: $gettext("Waiting"),
        },
    };
    return words[props.bulkAction as BulkAction][
        props.bulkState as BulkItemState
    ];
});

const selectLabel = computed((): string =>
    interpolate($gettext("Select “%{title}”"), { title: props.title }),
);

const sourceText = computed((): string =>
    interpolate($gettext("%{source} · %{date}"), {
        source: sourceNames.value[props.source],
        date: formatShortDate(props.updatedAt, current, {
            today: $gettext("Today"),
            yesterday: $gettext("Yesterday"),
        }),
    }),
);
</script>

<template>
    <article
        class="service-card"
        :class="{
            'is-selected': props.isSelected,
            'is-selecting': props.isSelecting,
        }"
    >
        <div class="cover">
            <img
                v-if="coverUrl"
                class="cover-image"
                :src="coverUrl"
                alt=""
                loading="lazy"
            />
            <i
                v-else
                class="pi pi-image cover-placeholder"
                aria-hidden="true"
            />
            <span
                v-if="props.bulkAction === null"
                class="select-box"
            >
                <Checkbox
                    :binary="true"
                    :model-value="props.isSelected"
                    :aria-label="selectLabel"
                    @update:model-value="emit(SELECTION_TOGGLED_EVENT)"
                />
            </span>
            <span
                v-else-if="props.bulkState !== null"
                class="bulk-state"
                :class="`is-${props.bulkState}`"
            >
                {{ bulkStateText }}
            </span>
            <span class="image-count">
                <i
                    class="pi pi-images"
                    aria-hidden="true"
                />
                <span>{{ imageCountText }}</span>
            </span>
        </div>
        <div class="body">
            <div class="heading-row">
                <router-link
                    class="title"
                    :to="{ name: routeNames.service, params: { serviceId } }"
                >
                    {{ title }}
                </router-link>
            </div>
            <p
                v-if="summary"
                class="summary"
            >
                {{ summary }}
            </p>
            <PublishStatusLine
                class="status-row"
                :service-id="serviceId"
                :published-version="props.publishedVersion"
                :published-at="props.publishedAt"
                :has-changes="props.hasUnpublishedChanges"
                :is-linked="props.source === 'linked'"
                :stacked="true"
            />
            <div class="footer">
                <span class="source">{{ sourceText }}</span>
                <DeleteServiceButton
                    :title="title"
                    :annotated-image-count="props.annotatedImageCount"
                    @delete-requested="emit(DELETE_REQUESTED_EVENT)"
                />
            </div>
        </div>
    </article>
</template>

<style scoped>
.service-card {
    display: flex;
    flex-direction: column;
    block-size: 100%;
    overflow: hidden;
    border: 0.2rem solid var(--iiif-card-border);
    border-radius: var(--p-content-border-radius);
    background: var(--p-content-background);
    box-shadow: var(--iiif-card-shadow);
    transition: border-color 0.15s;
}

.service-card:hover,
.service-card:focus-within,
.service-card.is-selected {
    border-color: var(--p-primary-color);
}

/* The checkbox shows on a hovered or focused card, and on every card once
   one is selected. */
.service-card .cover .select-box {
    position: absolute;
    inset-block-start: 0.8rem;
    inset-inline-start: 0.8rem;
    z-index: 1;
    display: grid;
    place-items: center;
    inline-size: 3.2rem;
    block-size: 3.2rem;
    border-radius: var(--p-content-border-radius);
    background: var(--iiif-overlay-light-background);
    box-shadow: var(--iiif-card-shadow);
    opacity: 0;
    transition: opacity 0.15s;
}

.service-card:hover .cover .select-box,
.service-card:focus-within .cover .select-box,
.service-card.is-selecting .cover .select-box {
    opacity: 1;
}

.service-card .cover .bulk-state {
    position: absolute;
    inset-block-start: 0.8rem;
    inset-inline-end: 0.8rem;
    z-index: 1;
    padding: 0.2rem 0.8rem;
    border-radius: 1rem;
    background: var(--p-content-background);
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    font-weight: 600;
}

.service-card .cover .bulk-state.is-busy {
    color: var(--p-primary-color);
}

.service-card .cover .bulk-state.is-done {
    color: var(--iiif-success-color);
}

@media (prefers-reduced-motion: reduce) {
    .service-card .cover .select-box {
        transition: none;
    }
}

.service-card .cover {
    position: relative;
    display: grid;
    place-items: center;
    aspect-ratio: 4 / 3;
    background: var(--p-content-hover-background);
}

.service-card .cover .cover-image {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
}

.service-card .cover .cover-placeholder {
    font-size: 3.2rem;
    color: var(--p-text-muted-color);
}

.service-card .cover .image-count {
    position: absolute;
    inset-inline-start: 0.8rem;
    inset-block-end: 0.8rem;
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.2rem 0.6rem;
    border-radius: 0.2rem;
    background: var(--iiif-overlay-badge-background);
    color: var(--iiif-overlay-badge-color);
    font-size: 1.2rem;
    font-weight: 600;
}

.service-card .cover .image-count .pi {
    font-size: 1.2rem;
}

.service-card .body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.4rem;
    padding: 1.2rem;
}

.service-card .body .heading-row {
    display: flex;
    align-items: flex-start;
    gap: 0.4rem;
}

.service-card .body .heading-row .title {
    flex: 1;
    min-inline-size: 0;
    font-size: 1.4rem;
    font-weight: 600;
    text-decoration: none;
}

.service-card .body .summary {
    display: -webkit-box;
    overflow: hidden;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
}

.service-card .body .status-row {
    margin-block-start: auto;
    padding-block-start: 1rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
}

.service-card .body .footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.8rem;
    font-size: 1.2rem;
}

.service-card .body .footer .source {
    color: var(--p-text-muted-color);
    white-space: nowrap;
}
</style>
