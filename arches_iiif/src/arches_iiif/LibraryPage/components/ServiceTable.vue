<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Column from "openvue/column";
import DataTable from "openvue/datatable";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";
import DeleteServiceButton from "@/arches_iiif/LibraryPage/components/DeleteServiceButton.vue";
import PublishStatusLine from "@/arches_iiif/LibraryPage/components/PublishStatusLine.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";
import { formatShortDate } from "@/arches_iiif/utils/dates.ts";

import type { ServiceRow } from "@/arches_iiif/LibraryPage/types.ts";

const DELETE_REQUESTED_EVENT = "delete-requested" as const;

defineProps<{
    rows: ServiceRow[];
}>();

const emit = defineEmits<{
    (event: typeof DELETE_REQUESTED_EVENT, serviceId: string): void;
}>();

const { $gettext, current } = useGettext();
const laterFeatures = useLaterFeatures();

const sourceNames = computed((): Record<ServiceRow["source"], string> => ({
    hosted: $gettext("Hosted here"),
    linked: $gettext("Linked to a partner"),
    copy: $gettext("Partner copy"),
}));

function updatedText(isoDate: string): string {
    return formatShortDate(isoDate, current, {
        today: $gettext("Today"),
        yesterday: $gettext("Yesterday"),
    });
}
</script>

<template>
    <div class="service-table">
        <DataTable
            data-key="serviceId"
            table-class="services-table"
            :value="rows"
        >
            <Column
                header-class="service-column"
                :header="$gettext('Image service')"
            >
                <template #body="{ data }">
                    <div class="service">
                        <div class="cover-thumbnail">
                            <img
                                v-if="data.coverUrl"
                                :src="data.coverUrl"
                                alt=""
                                loading="lazy"
                            />
                            <i
                                v-else
                                class="pi pi-image"
                                aria-hidden="true"
                            />
                        </div>
                        <div class="text">
                            <router-link
                                class="title"
                                :to="{
                                    name: routeNames.service,
                                    params: { serviceId: data.serviceId },
                                }"
                            >
                                {{ data.title }}
                            </router-link>
                            <span
                                v-if="data.summary"
                                class="summary"
                            >
                                {{ data.summary }}
                            </span>
                        </div>
                    </div>
                </template>
            </Column>
            <Column
                field="imageCount"
                header-class="images-column"
                :header="$gettext('Images')"
            />
            <Column
                header-class="status-column"
                :header="$gettext('Status')"
            >
                <template #body="{ data }">
                    <PublishStatusLine
                        :service-id="data.serviceId"
                        :published-version="data.publishedVersion"
                        :published-at="data.publishedAt"
                        :has-changes="data.hasUnpublishedChanges"
                        :is-linked="data.source === 'linked'"
                        :stacked="false"
                    />
                </template>
            </Column>
            <Column
                header-class="source-column"
                :header="$gettext('Source')"
            >
                <template #body="{ data }">
                    <span>{{
                        sourceNames[data.source as ServiceRow["source"]]
                    }}</span>
                </template>
            </Column>
            <Column
                header-class="linked-column"
                :header="$gettext('Linked resources')"
            >
                <template #body>
                    <LaterFeature :message="laterFeatures.resourceLinks">
                        <span class="muted">—</span>
                    </LaterFeature>
                </template>
            </Column>
            <Column
                header-class="updated-column"
                :header="$gettext('Updated')"
            >
                <template #body="{ data }">
                    <span class="muted">{{ updatedText(data.updatedAt) }}</span>
                </template>
            </Column>
            <Column header-class="actions-column">
                <template #header>
                    <span class="visually-hidden">{{
                        $gettext("Actions")
                    }}</span>
                </template>
                <template #body="{ data }">
                    <DeleteServiceButton
                        :title="data.title"
                        :annotated-image-count="data.annotatedImageCount"
                        @delete-requested="
                            emit(DELETE_REQUESTED_EVENT, data.serviceId)
                        "
                    />
                </template>
            </Column>
        </DataTable>
    </div>
</template>

<style scoped>
.service-table {
    overflow-x: auto;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: var(--p-content-border-radius);
    background: var(--p-content-background);
}

.service-table :deep(.services-table) {
    min-inline-size: 98rem;
    table-layout: fixed;
}

.service-table :deep(.p-datatable-tbody > tr:last-child > td) {
    border-block-end: 0;
}

.service-table :deep(.p-datatable-column-title) {
    font-weight: 600;
}

.service-table :deep(.service-column) {
    inline-size: 30%;
}

.service-table :deep(.images-column) {
    inline-size: 8%;
}

.service-table :deep(.status-column) {
    inline-size: 19%;
}

.service-table :deep(.updated-column) {
    inline-size: 11%;
}

.service-table :deep(.source-column),
.service-table :deep(.linked-column) {
    inline-size: 13%;
}

.service-table :deep(.actions-column) {
    inline-size: 6%;
}

.service-table .service {
    display: flex;
    align-items: center;
    gap: 1.2rem;
}

.service-table .service .cover-thumbnail {
    display: grid;
    flex: none;
    place-items: center;
    inline-size: 5.2rem;
    block-size: 4rem;
    overflow: hidden;
    border-radius: 0.2rem;
    background: var(--p-content-hover-background);
    color: var(--p-text-muted-color);
}

.service-table .service .cover-thumbnail img {
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
}

.service-table .service .text {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    min-inline-size: 0;
}

.service-table .service .text .title {
    font-weight: 600;
    text-decoration: none;
}

.service-table .service .text .summary,
.service-table .muted {
    color: var(--p-text-muted-color);
}

.service-table .service .text .summary {
    font-size: 1.2rem;
}

.service-table .visually-hidden {
    position: absolute;
    inline-size: 0.1rem;
    block-size: 0.1rem;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
}
</style>
