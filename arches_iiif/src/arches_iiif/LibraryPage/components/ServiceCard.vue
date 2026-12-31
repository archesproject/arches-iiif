<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import PublishStatus from "@/arches_iiif/components/PublishStatus.vue";
import DeleteServiceButton from "@/arches_iiif/LibraryPage/components/DeleteServiceButton.vue";

import { routeNames } from "@/arches_iiif/route-names.ts";
import { formatShortDate } from "@/arches_iiif/utils/dates.ts";

import type { ServiceRow } from "@/arches_iiif/LibraryPage/types.ts";

const DELETE_REQUESTED_EVENT = "delete-requested" as const;

const props = defineProps<{
    serviceId: string;
    title: string;
    summary: string;
    imageCount: number;
    coverUrl: string | null;
    updatedAt: string;
    publishedVersion: number | null;
    source: ServiceRow["source"];
    annotatedImageCount: number;
}>();

const emit = defineEmits<{
    (event: typeof DELETE_REQUESTED_EVENT): void;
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
    <article class="service-card">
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
            <span class="image-count">
                <i
                    class="pi pi-images"
                    aria-hidden="true"
                />
                <span>{{ imageCountText }}</span>
            </span>
            <PublishStatus :published-version="props.publishedVersion" />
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
.service-card:focus-within {
    border-color: var(--p-primary-color);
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

.service-card .cover .status {
    position: absolute;
    inset-inline-end: 0.8rem;
    inset-block-start: 0.8rem;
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

.service-card .body .footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.8rem;
    margin-block-start: auto;
    padding-block-start: 1rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
    font-size: 1.2rem;
}

.service-card .body .footer .source {
    color: var(--p-text-muted-color);
    white-space: nowrap;
}

.service-card .body .footer .delete-service-button :deep(.p-button) {
    inline-size: 2.8rem;
    block-size: 2.8rem;
    padding: 0;
    border: 0.1rem solid transparent;
    border-radius: 50%;
}

.service-card
    .body
    .footer
    .delete-service-button
    :deep(.p-button:not(:disabled):hover) {
    border-color: var(--iiif-danger-color);
    background: var(--iiif-tag-danger-background);
}

.service-card .body .footer .delete-service-button :deep(.p-button-icon) {
    font-size: 1.3rem;
}
</style>
