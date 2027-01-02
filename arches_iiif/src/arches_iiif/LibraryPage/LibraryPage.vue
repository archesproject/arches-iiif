<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Message from "openvue/message";
import Paginator from "openvue/paginator";
import Skeleton from "openvue/skeleton";
import { useToast } from "openvue/usetoast";

import DeleteServiceDialog from "@/arches_iiif/components/DeleteServiceDialog.vue";
import BulkConfirmDialog from "@/arches_iiif/LibraryPage/components/BulkConfirmDialog.vue";
import BulkProgressLine from "@/arches_iiif/LibraryPage/components/BulkProgressLine.vue";
import BulkResultPanel from "@/arches_iiif/LibraryPage/components/BulkResultPanel.vue";
import GetStarted from "@/arches_iiif/LibraryPage/components/GetStarted.vue";
import LibraryFilters from "@/arches_iiif/LibraryPage/components/LibraryFilters.vue";
import SelectionBar from "@/arches_iiif/LibraryPage/components/SelectionBar.vue";
import ServiceCard from "@/arches_iiif/LibraryPage/components/ServiceCard.vue";
import ServiceTable from "@/arches_iiif/LibraryPage/components/ServiceTable.vue";

import { useServiceDeletion } from "@/arches_iiif/composables/use-service-deletion.ts";
import { useServicesChanged } from "@/arches_iiif/composables/use-services-changed.ts";
import {
    useBulkRun,
    useBulkSummary,
} from "@/arches_iiif/LibraryPage/composables/use-bulk-actions.ts";
import { useServiceList } from "@/arches_iiif/LibraryPage/composables/use-service-list.ts";
import { useServiceSelection } from "@/arches_iiif/LibraryPage/composables/use-service-selection.ts";
import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";
import {
    editedSince,
    libraryQueryOf,
    libraryStateOf,
    rememberLibraryQuery,
} from "@/arches_iiif/utils/library-query.ts";
import { plainSummary } from "@/arches_iiif/utils/summary-html.ts";

import type {
    BulkItemState,
    BulkOutcome,
} from "@/arches_iiif/LibraryPage/composables/use-bulk-actions.ts";
import type {
    LibraryLayout,
    ServiceRow,
} from "@/arches_iiif/LibraryPage/types.ts";
import type {
    BulkAction,
    BulkSummary,
    Service,
    ServiceFilters,
    ServiceOrder,
    ServiceSource,
    ServiceStatus,
} from "@/arches_iiif/types.ts";
import type { EditedWithin } from "@/arches_iiif/utils/library-query.ts";

const PAGE_SIZE = 24;
const SEARCH_DELAY_MS = 300;
const COVER_SIZE = 400;
const LOADING_CARD_COUNT = 5;
const LAYOUT_STORAGE_KEY = "arches-iiif.library-layout";
const TOAST_LIFE_MS = 6000;

const route = useRoute();
const router = useRouter();
const { $gettext, $ngettext, interpolate, current } = useGettext();
const toast = useToast();
const servicesChanged = useServicesChanged();

// What the address asks for: returning to the library shows it as it was.
const asked = libraryStateOf(route.query);

const searchText = ref(asked.search);
const search = ref(asked.search);
const source = ref<ServiceSource | null>(asked.source);
const status = ref<ServiceStatus | null>(asked.status);
const server = ref<string | null>(asked.server);
const edited = ref<EditedWithin | null>(asked.edited);
const order = ref<ServiceOrder>(asked.order);
const page = ref(asked.page);
const layout = ref<LibraryLayout>(
    asked.layout ??
        (localStorage.getItem(LAYOUT_STORAGE_KEY) === "list"
            ? "list"
            : "gallery"),
);

const filters = computed((): ServiceFilters => ({
    search: search.value,
    source: source.value,
    status: status.value,
    server: server.value,
    editedSince: edited.value ? editedSince(edited.value, new Date()) : null,
    order: order.value,
}));

const { services, count, isLoading, error, reload } = useServiceList(
    filters,
    page,
    PAGE_SIZE,
);
const deletion = useServiceDeletion(reload);
const selection = useServiceSelection(filters, count);
const bulkSummary = useBulkSummary(selection.selection);
const bulkRun = useBulkRun(finishBulkAction);

// The action the confirm dialog asks about; null while it's closed.
const confirmAction = ref<BulkAction | null>(null);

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
        publishedAt: service.published_at,
        hasUnpublishedChanges: service.has_unpublished_changes,
        source: sourceOf(service),
        annotatedImageCount: service.annotations.image_count,
    })),
);

const pageIds = computed((): string[] =>
    rows.value.map((row) => row.serviceId),
);

const pageSelection = computed(() => selection.pageSelection(pageIds.value));

const selectedPageIds = computed((): string[] =>
    pageIds.value.filter(selection.isSelected),
);

const runningAction = computed(
    (): BulkAction | null => bulkRun.progress.value?.action ?? null,
);

const bulkStates = computed((): Record<string, BulkItemState> => {
    const states: Record<string, BulkItemState> = {};
    for (const serviceId of pageIds.value) {
        const state = bulkRun.stateOf(serviceId);
        if (state !== null) {
            states[serviceId] = state;
        }
    }
    return states;
});

// What's left after an action that didn't do everything.
const unfinished = computed((): BulkOutcome | null => {
    const outcome = bulkRun.outcome.value;
    return outcome &&
        (outcome.failed.length > 0 || outcome.remaining.length > 0)
        ? outcome
        : null;
});

const isFiltering = computed(
    (): boolean =>
        search.value.trim() !== "" ||
        source.value !== null ||
        status.value !== null ||
        server.value !== null ||
        edited.value !== null,
);

const libraryQuery = computed(() =>
    libraryQueryOf({
        search: search.value,
        source: source.value,
        status: status.value,
        server: server.value,
        edited: edited.value,
        order: order.value,
        page: page.value,
        layout: layout.value,
    }),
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

const noMatchText = computed((): string => {
    if (search.value.trim() !== "") {
        return interpolate($gettext("No image services match “%{search}”."), {
            search: search.value.trim(),
        });
    }
    const onlySource =
        status.value === null && server.value === null && edited.value === null;
    return onlySource
        ? $gettext("No image services come from there.")
        : $gettext("No image services match these filters.");
});

let searchTimer: ReturnType<typeof setTimeout> | undefined;
watch(searchText, (text) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
        search.value = text;
        page.value = 0;
    }, SEARCH_DELAY_MS);
});

watch([source, status, server, edited, order], () => {
    page.value = 0;
});

// A page past the end, say after deletions or from an old address: the
// last page instead.
watch([count, isLoading], () => {
    const lastPage = Math.max(0, Math.ceil(count.value / PAGE_SIZE) - 1);
    if (!isLoading.value && page.value > lastPage) {
        page.value = lastPage;
    }
});

watch(
    libraryQuery,
    (query) => {
        rememberLibraryQuery(query);
        void router.replace({ query });
    },
    { immediate: true },
);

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

function requestBulkAction(action: BulkAction): void {
    confirmAction.value = action;
}

// The dialog confirms only with a summary, which names the services.
function confirmBulkAction(): void {
    const action = confirmAction.value as BulkAction;
    const ids = (bulkSummary.summary.value as BulkSummary)[action].ids;
    confirmAction.value = null;
    void bulkRun.start(action, ids);
}

function finishBulkAction(outcome: BulkOutcome): void {
    selection.clear();
    reload();
    servicesChanged.notify();
    if (outcome.failed.length > 0 || outcome.remaining.length > 0) {
        return;
    }
    const words =
        outcome.action === "publish"
            ? $ngettext(
                  "Published %{count} image service",
                  "Published %{count} image services",
                  outcome.done,
              )
            : $ngettext(
                  "Deleted %{count} image service",
                  "Deleted %{count} image services",
                  outcome.done,
              );
    toast.add({
        severity: "success",
        summary: interpolate(words, { count: outcome.done }),
        life: TOAST_LIFE_MS,
    });
    bulkRun.dismiss();
}

// Those that failed and are still there, and those not reached. The panel
// shows only for an unfinished outcome.
function retryableIds(): string[] {
    const outcome = unfinished.value as BulkOutcome;
    return [
        ...outcome.failed
            .filter((failure) => Object.keys(failure.label).length > 0)
            .map((failure) => failure.id),
        ...outcome.remaining,
    ];
}

function selectFailed(): void {
    selection.selectOnly(retryableIds());
    bulkRun.dismiss();
}

function retryFailed(): void {
    const action = (unfinished.value as BulkOutcome).action;
    void bulkRun.start(action, retryableIds());
}

// The card and the table ask only for services they show.
function requestDelete(serviceId: string): void {
    const row = rows.value.find(
        (candidate) => candidate.serviceId === serviceId,
    ) as ServiceRow;
    deletion.request({
        serviceId,
        title: row.title,
        imageCount: row.imageCount,
        publishedVersion: row.publishedVersion,
    });
}
</script>

<template>
    <main class="library-page">
        <div class="page-intro">
            <div class="intro-text">
                <h1 class="title">{{ $gettext("Image services") }}</h1>
                <p class="subtitle">
                    {{ $gettext("IIIF manifests and the images they serve.") }}
                </p>
            </div>
        </div>

        <GetStarted v-if="isFirstVisit" />

        <template v-else>
            <LibraryFilters
                v-model:search="searchText"
                v-model:source="source"
                v-model:status="status"
                v-model:server="server"
                v-model:edited="edited"
                v-model:order="order"
                v-model:layout="layout"
                :locked="selection.isActive.value || runningAction !== null"
            >
                <BulkProgressLine
                    v-if="bulkRun.progress.value"
                    :action="bulkRun.progress.value.action"
                    :done="bulkRun.progress.value.done"
                    :total="bulkRun.progress.value.total"
                    :is-stopping="bulkRun.progress.value.isStopping"
                    @stop-requested="bulkRun.stop"
                />
                <SelectionBar
                    v-else
                    :count="selection.count.value"
                    :is-all-matching="selection.isAllMatching.value"
                    :page-count="pageIds.length"
                    :total="count"
                    :page-selection="pageSelection"
                    :summary="bulkSummary.summary.value"
                    :check-error="bulkSummary.error.value"
                    @page-toggled="selection.togglePage(pageIds)"
                    @all-matching-selected="selection.selectAllMatching"
                    @page-only-selected="selection.selectOnly(pageIds)"
                    @cleared="selection.clear"
                    @action-requested="requestBulkAction"
                />
            </LibraryFilters>

            <BulkResultPanel
                v-if="unfinished"
                :action="unfinished.action"
                :total="unfinished.total"
                :done="unfinished.done"
                :failed="unfinished.failed"
                :not-attempted="unfinished.remaining.length"
                :error="unfinished.error"
                @select-failed="selectFailed"
                @retry="retryFailed"
                @dismissed="bulkRun.dismiss"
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
                            :published-at="row.publishedAt"
                            :has-unpublished-changes="row.hasUnpublishedChanges"
                            :source="row.source"
                            :annotated-image-count="row.annotatedImageCount"
                            :is-selected="selection.isSelected(row.serviceId)"
                            :is-selecting="selection.isActive.value"
                            :bulk-action="runningAction"
                            :bulk-state="bulkStates[row.serviceId] ?? null"
                            @delete-requested="requestDelete(row.serviceId)"
                            @selection-toggled="selection.toggle(row.serviceId)"
                        />
                    </li>
                </ul>
                <ServiceTable
                    v-else
                    :rows="rows"
                    :selected-ids="selectedPageIds"
                    :page-selection="pageSelection"
                    :bulk-action="runningAction"
                    :bulk-states="bulkStates"
                    @delete-requested="requestDelete"
                    @selection-toggled="selection.toggle"
                    @page-toggled="selection.togglePage(pageIds)"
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

        <BulkConfirmDialog
            v-if="bulkSummary.summary.value"
            :action="confirmAction"
            :summary="bulkSummary.summary.value"
            @confirmed="confirmBulkAction"
            @cancelled="confirmAction = null"
        />

        <DeleteServiceDialog
            :visible="deletion.target.value !== null"
            :title="deletion.target.value?.title ?? ''"
            :image-count="deletion.target.value?.imageCount ?? 0"
            :published-version="deletion.target.value?.publishedVersion ?? null"
            :is-deleting="deletion.isDeleting.value"
            @confirmed="deletion.confirm"
            @cancelled="deletion.cancel"
        />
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
