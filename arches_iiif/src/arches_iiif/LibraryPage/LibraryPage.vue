<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Message from "openvue/message";
import Paginator from "openvue/paginator";
import Skeleton from "openvue/skeleton";
import { useConfirm } from "openvue/useconfirm";
import { useToast } from "openvue/usetoast";

import PartnerServiceDialog from "@/arches_iiif/components/PartnerServiceDialog.vue";
import GetStarted from "@/arches_iiif/LibraryPage/components/GetStarted.vue";
import LibraryFilters from "@/arches_iiif/LibraryPage/components/LibraryFilters.vue";
import ServiceCard from "@/arches_iiif/LibraryPage/components/ServiceCard.vue";
import ServiceTable from "@/arches_iiif/LibraryPage/components/ServiceTable.vue";

import { deleteService } from "@/arches_iiif/api.ts";
import { useServicesChanged } from "@/arches_iiif/composables/use-services-changed.ts";
import { useServiceList } from "@/arches_iiif/LibraryPage/composables/use-service-list.ts";
import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";
import { plainSummary } from "@/arches_iiif/utils/summary-html.ts";

import type {
    LibraryLayout,
    ServiceRow,
} from "@/arches_iiif/LibraryPage/types.ts";
import type { Service, ServiceSource } from "@/arches_iiif/types.ts";

const PAGE_SIZE = 24;
const SEARCH_DELAY_MS = 300;
const COVER_SIZE = 400;
const LOADING_CARD_COUNT = 5;
const LAYOUT_STORAGE_KEY = "arches-iiif.library-layout";
const TOAST_LIFE_MS = 6000;

const { $gettext, interpolate, current } = useGettext();
const confirm = useConfirm();
const toast = useToast();
const servicesChanged = useServicesChanged();

const searchText = ref("");
const search = ref("");
const source = ref<ServiceSource | null>(null);
const page = ref(0);
const isAddingPartner = ref(false);
const layout = ref<LibraryLayout>(
    localStorage.getItem(LAYOUT_STORAGE_KEY) === "list" ? "list" : "gallery",
);

const { services, count, isLoading, error, reload } = useServiceList(
    search,
    page,
    PAGE_SIZE,
    source,
);

const rows = computed((): ServiceRow[] =>
    services.value.map((service) => ({
        serviceId: service.id,
        title:
            textIn(service.label, current) ||
            $gettext("Untitled image service"),
        summary: plainSummary(textIn(service.summary, current)),
        imageCount: service.image_count,
        coverUrl: service.cover_image_service_url
            ? thumbnailUrl(service.cover_image_service_url, COVER_SIZE)
            : null,
        updatedAt: service.updated_at,
        publishedVersion: service.published_version,
        source: sourceOf(service),
    })),
);

const isFiltering = computed(
    (): boolean => search.value.trim() !== "" || source.value !== null,
);
const isFirstVisit = computed(
    (): boolean =>
        !isLoading.value &&
        !error.value &&
        count.value === 0 &&
        !isFiltering.value,
);

const rangeText = computed((): string => {
    const first = page.value * PAGE_SIZE + 1;
    const last = Math.min(count.value, (page.value + 1) * PAGE_SIZE);
    return interpolate(
        $gettext("Showing %{first}–%{last} of %{count} image services"),
        { first, last, count: count.value },
    );
});

const noMatchText = computed((): string =>
    search.value.trim() === ""
        ? $gettext("No image services come from there.")
        : interpolate($gettext("No image services match “%{search}”."), {
              search: search.value.trim(),
          }),
);

let searchTimer: ReturnType<typeof setTimeout> | undefined;
watch(searchText, (text) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
        search.value = text;
        page.value = 0;
    }, SEARCH_DELAY_MS);
});

watch(source, () => {
    page.value = 0;
});

watch(layout, (mode) => {
    localStorage.setItem(LAYOUT_STORAGE_KEY, mode);
});

function sourceOf(service: Service): ServiceRow["source"] {
    if (service.is_linked) {
        return "linked";
    }
    return service.source_url ? "copy" : "hosted";
}

function changePage(event: { page: number }): void {
    page.value = event.page;
}

function titleOf(serviceId: string): string {
    return rows.value.find((row) => row.serviceId === serviceId)?.title ?? "";
}

function requestDelete(serviceId: string): void {
    const title = titleOf(serviceId);
    confirm.require({
        header: $gettext("Delete image service?"),
        message: interpolate(
            $gettext(
                "“%{title}” and its images, sections and fields will be deleted. This can't be undone.",
            ),
            { title },
        ),
        icon: "pi pi-exclamation-triangle",
        rejectProps: {
            label: $gettext("Cancel"),
            severity: "secondary",
            variant: "outlined",
        },
        acceptProps: {
            label: $gettext("Delete"),
            severity: "danger",
        },
        accept: () => removeService(serviceId, title),
    });
}

async function removeService(serviceId: string, title: string): Promise<void> {
    try {
        await deleteService(serviceId);
        toast.add({
            severity: "success",
            summary: interpolate($gettext("Deleted “%{title}”"), { title }),
            life: TOAST_LIFE_MS,
        });
        servicesChanged.notify();
        reload();
    } catch (caught) {
        toast.add({
            severity: "error",
            summary: interpolate($gettext("“%{title}” wasn't deleted"), {
                title,
            }),
            detail: caught instanceof Error ? caught.message : String(caught),
            life: TOAST_LIFE_MS,
        });
    }
}
</script>

<template>
    <main class="library-page">
        <div class="page-intro">
            <div class="intro-text">
                <h1 class="title">{{ $gettext("Image services") }}</h1>
                <p class="subtitle">
                    {{
                        $gettext(
                            "IIIF manifests, the images they serve, and the resources that use them.",
                        )
                    }}
                </p>
            </div>
            <Button
                variant="outlined"
                :label="$gettext('Add a partner\'s service')"
                @click="isAddingPartner = true"
            />
        </div>

        <GetStarted
            v-if="isFirstVisit"
            @partner-requested="isAddingPartner = true"
        />

        <template v-else>
            <LibraryFilters
                v-model:search="searchText"
                v-model:source="source"
                v-model:layout="layout"
            />

            <Message
                v-if="error"
                severity="error"
            >
                <div class="error">
                    <span>
                        {{
                            interpolate(
                                $gettext(
                                    "Image services could not be loaded: %{error}",
                                ),
                                { error },
                            )
                        }}
                    </span>
                    <Button
                        size="small"
                        severity="secondary"
                        :label="$gettext('Try again')"
                        @click="reload"
                    />
                </div>
            </Message>

            <div
                v-else-if="isLoading && rows.length === 0"
                class="service-grid"
                aria-busy="true"
                :aria-label="$gettext('Loading image services')"
            >
                <Skeleton
                    v-for="index in LOADING_CARD_COUNT"
                    :key="index"
                    height="28rem"
                />
            </div>

            <p
                v-else-if="count === 0"
                class="no-match"
            >
                {{ noMatchText }}
            </p>

            <template v-else>
                <ul
                    v-if="layout === 'gallery'"
                    class="service-grid"
                    :aria-label="$gettext('Image services')"
                >
                    <li
                        v-for="row in rows"
                        :key="row.serviceId"
                    >
                        <ServiceCard
                            :service-id="row.serviceId"
                            :title="row.title"
                            :summary="row.summary"
                            :image-count="row.imageCount"
                            :cover-url="row.coverUrl"
                            :updated-at="row.updatedAt"
                            :published-version="row.publishedVersion"
                            :source="row.source"
                            @delete-requested="requestDelete(row.serviceId)"
                        />
                    </li>
                </ul>
                <ServiceTable
                    v-else
                    :rows="rows"
                    @delete-requested="requestDelete"
                />
                <div class="page-footer">
                    <p
                        class="range"
                        aria-live="polite"
                    >
                        {{ rangeText }}
                    </p>
                    <Paginator
                        v-if="count > PAGE_SIZE"
                        :rows="PAGE_SIZE"
                        :total-records="count"
                        :first="page * PAGE_SIZE"
                        @page="changePage"
                    />
                </div>
            </template>
        </template>

        <PartnerServiceDialog v-model:visible="isAddingPartner" />
    </main>
</template>

<style scoped>
.library-page {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
    inline-size: 100%;
    max-inline-size: 136rem;
    margin-inline: auto;
    padding: 2.4rem 2.4rem 4rem;
}

.library-page .page-intro {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1.6rem;
}

.library-page .page-intro .intro-text {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
}

.library-page .page-intro .title {
    font-size: 2.2rem;
}

.library-page .page-intro .subtitle,
.library-page .range,
.library-page .no-match {
    color: var(--p-text-muted-color);
}

.library-page .no-match {
    padding-block: 4.8rem;
    text-align: center;
}

.library-page .error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.2rem;
}

.library-page .service-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(23.2rem, 1fr));
    gap: 1.6rem;
    padding: 0;
    list-style: none;
}

.library-page .page-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 1.2rem;
}

.library-page .page-footer :deep(.p-paginator) {
    padding: 0;
    background: transparent;
}
</style>
