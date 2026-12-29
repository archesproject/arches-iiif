<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import { useGettext } from "vue3-gettext";

import Message from "openvue/message";
import Skeleton from "openvue/skeleton";

import { ApiError, fetchService } from "@/arches_iiif/api.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { Service } from "@/arches_iiif/types.ts";

const HTTP_NOT_FOUND = 404;

const props = defineProps<{
    serviceId: string;
}>();

const { $gettext, $ngettext, interpolate, current } = useGettext();

const service = ref<Service | null>(null);
const error = ref<string | null>(null);

const title = computed((): string =>
    service.value
        ? textIn(service.value.label, current) ||
          $gettext("Untitled image service")
        : "",
);

const imageCountText = computed((): string => {
    const imageCount = service.value?.image_count ?? 0;
    return interpolate(
        $ngettext("%{count} image", "%{count} images", imageCount),
        { count: imageCount },
    );
});

watchEffect(async () => {
    service.value = null;
    error.value = null;
    try {
        service.value = await fetchService(props.serviceId);
    } catch (caught) {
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
</script>

<template>
    <main class="service-page">
        <nav
            class="crumbs"
            :aria-label="$gettext('Breadcrumb')"
        >
            <router-link :to="{ name: routeNames.library }">
                {{ $gettext("Image services") }}
            </router-link>
        </nav>

        <Message
            v-if="error"
            severity="error"
        >
            {{ error }}
        </Message>
        <Skeleton
            v-else-if="!service"
            width="32rem"
            height="3.2rem"
        />
        <header
            v-else
            class="service-header"
        >
            <h1 class="title">{{ title }}</h1>
            <p class="meta">{{ imageCountText }}</p>
        </header>
    </main>
</template>

<style scoped>
.service-page {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
    inline-size: 100%;
    max-inline-size: 136rem;
    margin-inline: auto;
    padding: 2.4rem 2.4rem 4rem;
}

.service-page .crumbs a {
    text-decoration: none;
}

.service-page .service-header {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
}

.service-page .service-header .title {
    font-size: 2.2rem;
}

.service-page .service-header .meta {
    color: var(--p-text-muted-color);
}
</style>
