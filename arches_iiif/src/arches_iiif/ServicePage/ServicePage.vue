<script setup lang="ts">
import {
    computed,
    onUnmounted,
    reactive,
    ref,
    shallowRef,
    watch,
    watchEffect,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Message from "openvue/message";
import Skeleton from "openvue/skeleton";

import PartnerNote from "@/arches_iiif/ServicePage/components/PartnerNote.vue";
import PreviewManifestDialog from "@/arches_iiif/ServicePage/components/PreviewManifestDialog.vue";
import ServiceHeader from "@/arches_iiif/ServicePage/components/ServiceHeader.vue";

import { ApiError, fetchService, onServiceEdited } from "@/arches_iiif/api.ts";
import { useLibraryLink } from "@/arches_iiif/composables/use-library-link.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";
import { opensOnViewer } from "@/arches_iiif/ServicePage/size-bands.ts";
import { noFilters } from "@/arches_iiif/ServicePage/image-filters.ts";
import { provideService } from "@/arches_iiif/ServicePage/service-context.ts";
import { useSourceWording } from "@/arches_iiif/ServicePage/composables/use-source-wording.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { MovedSection } from "@/arches_iiif/ServicePage/section-moves.ts";
import type { ServiceEdits } from "@/arches_iiif/ServicePage/service-context.ts";
import type { Service } from "@/arches_iiif/types.ts";

const HTTP_NOT_FOUND = 404;
// A linked service has Source where others have Publish.
const LAST_TAB = {
    linked: routeNames.serviceSource,
    other: routeNames.servicePublish,
} as const;

const props = defineProps<{
    serviceId: string;
}>();

const { $gettext, current } = useGettext();
const route = useRoute();
const router = useRouter();
const libraryLink = useLibraryLink();
const { hostOf, hostName, checkedText } = useSourceWording();

const service = ref<Service | null>(null);
const error = ref<string | null>(null);
const reloads = ref(0);

const filters = reactive(noFilters());
const movedSections = ref<MovedSection[]>([]);
const edits = shallowRef<ServiceEdits | null>(null);
const isPreviewOpen = ref(false);
const editingLanguage = ref(current);
const unsavedEditors = reactive(new Set<symbol>());

const isReadOnly = computed((): boolean => !!service.value?.is_linked);

provideService({
    service,
    isReadOnly,
    reload,
    applyService,
    filters,
    movedSections,
    edits,
    editingLanguage,
    unsavedEditors,
});

const title = computed((): string =>
    service.value
        ? textIn(service.value.label, current) ||
          $gettext("Untitled image service")
        : "",
);

watchEffect(async () => {
    // The previous service stays on screen until the next one arrives, so
    // stepping between services doesn't flash an empty header.
    void reloads.value;
    const serviceId = props.serviceId;
    error.value = null;
    try {
        const loaded = await fetchService(serviceId);
        if (serviceId === props.serviceId) {
            service.value = loaded;
        }
    } catch (caught) {
        if (serviceId !== props.serviceId) {
            return;
        }
        service.value = null;
        error.value =
            caught instanceof ApiError && caught.status === HTTP_NOT_FOUND
                ? $gettext(
                      "This image service doesn't exist. It may have been deleted.",
                  )
                : caught instanceof Error
                  ? caught.message
                  : String(caught);
    }
});

// Read only while the service is shown.
const host = computed(() => hostOf((service.value as Service).source_servers));

// Each service starts unfiltered, with no moved sections to point out.
watch(
    () => props.serviceId,
    () => {
        Object.assign(filters, noFilters());
        movedSections.value = [];
    },
);

// A link to the service itself opens the tab that suits its size.
watch([service, () => route.name], ([loaded, routeName]) => {
    if (
        loaded &&
        loaded.id === props.serviceId &&
        routeName === routeNames.service
    ) {
        void router.replace({
            name: opensOnViewer(loaded.image_count)
                ? routeNames.serviceViewer
                : routeNames.serviceImages,
            params: { serviceId: loaded.id },
        });
    }
});

// Publish and Source are the same tab's place: a link to the wrong one, or
// a service that stops being linked, goes to the right one.
watch([service, () => route.name], ([loaded, routeName]) => {
    if (!loaded || loaded.id !== props.serviceId) {
        return;
    }
    const lastTab = loaded.is_linked ? LAST_TAB.linked : LAST_TAB.other;
    const wrongTab = loaded.is_linked ? LAST_TAB.other : LAST_TAB.linked;
    if (routeName === wrongTab) {
        void router.replace({
            name: lastTab,
            params: { serviceId: loaded.id },
        });
    }
});

const stopListening = onServiceEdited(markEdited);

onUnmounted(stopListening);

function reload(): void {
    reloads.value += 1;
}

// A saved edit is waiting to be published, as the server now records too.
function markEdited(serviceId: string): void {
    if (service.value?.id === serviceId) {
        service.value = { ...service.value, has_unpublished_changes: true };
    }
}

function applyService(changed: Service): void {
    if (changed.id === props.serviceId) {
        service.value = changed;
    }
}
</script>

<template>
    <div class="service-page">
        <ServiceHeader
            v-if="service"
            :service-id="service.id"
            :title="title"
            :image-count="service.image_count"
            :section-count="service.section_count"
            :published-version="service.published_version"
            :has-unpublished-changes="service.has_unpublished_changes"
            :is-publish-tab="route.name === routeNames.servicePublish"
            :is-linked="service.is_linked"
            :source-url="service.source_url"
            :can-save="edits?.hasChanges.value ?? false"
            :is-saving="edits?.isSaving.value ?? false"
            :has-edits="edits !== null"
            @save-requested="edits?.save()"
            @preview-requested="isPreviewOpen = true"
        />
        <div
            v-else
            class="header-placeholder"
        >
            <router-link :to="libraryLink">
                {{ $gettext("Image services") }}
            </router-link>
            <Skeleton
                v-if="!error"
                width="24rem"
                height="2.2rem"
            />
        </div>
        <main class="tab-body">
            <Message
                v-if="error"
                class="load-error"
                severity="error"
            >
                {{ error }}
            </Message>
            <template v-else-if="service">
                <PartnerNote
                    v-if="isReadOnly"
                    :service-id="service.id"
                    :host-name="host ? hostName(host) : null"
                    :host-server-id="host?.id ?? null"
                    :checked-text="
                        checkedText(
                            service.source_checked_at,
                            service.source_updated_at,
                        )
                    "
                    :show-source-link="route.name !== routeNames.serviceSource"
                />
                <router-view />
                <PreviewManifestDialog
                    v-model:visible="isPreviewOpen"
                    :service-id="service.id"
                    :has-unsaved-changes="edits?.hasChanges.value ?? false"
                />
            </template>
        </main>
    </div>
</template>

<style scoped>
/* As tall as the app leaves it: the header stays and the tab scrolls. */
.service-page {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-block-size: 0;
}

.service-page .header-placeholder {
    display: flex;
    align-items: center;
    gap: 1.2rem;
    min-block-size: 5rem;
    padding: 0 2.4rem;
    border-block-end: 0.1rem solid var(--p-content-border-color);
    background: var(--p-content-background);
}

.service-page .header-placeholder a {
    text-decoration: none;
}

/* Each tab sets its own padding, so side panels can reach the edges. A tab
   that doesn't scroll its own parts (as the Images grid does) scrolls here. */
.service-page .tab-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-inline-size: 0;
    min-block-size: 0;
    overflow-y: auto;
}

.service-page .load-error {
    margin: 1.8rem 2.4rem;
}
</style>
