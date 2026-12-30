<script setup lang="ts">
import { computed, reactive, ref, shallowRef, watch, watchEffect } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Message from "openvue/message";
import Skeleton from "openvue/skeleton";

import ServiceHeader from "@/arches_iiif/ServicePage/components/ServiceHeader.vue";

import { ApiError, fetchService } from "@/arches_iiif/api.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";
import { opensOnViewer } from "@/arches_iiif/ServicePage/size-bands.ts";
import { noFilters } from "@/arches_iiif/ServicePage/image-filters.ts";
import { provideService } from "@/arches_iiif/ServicePage/service-context.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { ServiceEdits } from "@/arches_iiif/ServicePage/service-context.ts";
import type { Service } from "@/arches_iiif/types.ts";

const HTTP_NOT_FOUND = 404;

const props = defineProps<{
    serviceId: string;
}>();

const { $gettext, current } = useGettext();
const route = useRoute();
const router = useRouter();

const service = ref<Service | null>(null);
const error = ref<string | null>(null);
const reloads = ref(0);

const filters = reactive(noFilters());
const edits = shallowRef<ServiceEdits | null>(null);

provideService({ service, reload, applyService, filters, edits });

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

// Each service starts unfiltered.
watch(
    () => props.serviceId,
    () => Object.assign(filters, noFilters()),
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

function reload(): void {
    reloads.value += 1;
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
            :can-save="edits?.hasChanges.value ?? false"
            :is-saving="edits?.isSaving.value ?? false"
            :has-edits="edits !== null"
            @save-requested="edits?.save()"
        />
        <div
            v-else
            class="header-placeholder"
        >
            <router-link :to="{ name: routeNames.library }">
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
            <router-view v-else-if="service" />
        </main>
    </div>
</template>

<style scoped>
.service-page {
    display: flex;
    flex: 1;
    flex-direction: column;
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

/* Each tab sets its own padding, so side panels can reach the edges. */
.service-page .tab-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-inline-size: 0;
}

.service-page .load-error {
    margin: 1.8rem 2.4rem;
}
</style>
