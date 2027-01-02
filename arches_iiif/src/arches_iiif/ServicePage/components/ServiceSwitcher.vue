<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import { useGettext } from "vue3-gettext";

import InputText from "openvue/inputtext";
import Popover from "openvue/popover";

import { useLibraryLink } from "@/arches_iiif/composables/use-library-link.ts";
import { useServiceList } from "@/arches_iiif/LibraryPage/composables/use-service-list.ts";
import { useCurrentTab } from "@/arches_iiif/ServicePage/composables/use-current-tab.ts";
import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { Service } from "@/arches_iiif/types.ts";

const LIST_SIZE = 8;
const SEARCH_DELAY_MS = 300;
const SWATCH_SIZE = 64;

const props = defineProps<{
    serviceId: string;
    title: string;
}>();

const { $gettext, interpolate, current } = useGettext();
const libraryLink = useLibraryLink();

const popover = useTemplateRef<InstanceType<typeof Popover>>("popover");
const query = ref("");
const search = ref("");
const firstPage = ref(0);
const isOpen = ref(false);
const filters = computed(() => ({ search: search.value }));
const { services, error } = useServiceList(filters, firstPage, LIST_SIZE);
const currentTab = useCurrentTab();

let searchTimer: ReturnType<typeof setTimeout> | undefined;
watch(query, (text) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
        search.value = text;
    }, SEARCH_DELAY_MS);
});

function toggle(event: Event): void {
    popover.value?.toggle(event);
}

function close(): void {
    popover.value?.hide();
}

function serviceTitle(service: Service): string {
    return textIn(service.label, current) || $gettext("Untitled image service");
}

function swatchUrl(service: Service): string | undefined {
    return service.cover_image_service_url
        ? thumbnailUrl(service.cover_image_service_url, SWATCH_SIZE)
        : undefined;
}

function imageCountLabel(service: Service): string {
    return interpolate($gettext("%{count} images"), {
        count: service.image_count,
    });
}
</script>

<template>
    <span class="service-switcher">
        <button
            class="current"
            type="button"
            aria-haspopup="true"
            :aria-expanded="isOpen"
            :aria-label="
                interpolate($gettext('%{title}: switch to another service'), {
                    title: props.title,
                })
            "
            @click="toggle"
        >
            <span class="title">{{ props.title }}</span>
            <i
                class="pi pi-chevron-down"
                aria-hidden="true"
            />
        </button>
        <Popover
            ref="popover"
            class="service-switcher-panel"
            @show="isOpen = true"
            @hide="isOpen = false"
        >
            <div class="switcher-body">
                <InputText
                    v-model="query"
                    type="search"
                    :placeholder="$gettext('Find a service')"
                    :aria-label="$gettext('Find a service')"
                />
                <p
                    v-if="error"
                    class="message"
                >
                    {{ error }}
                </p>
                <p
                    v-else-if="services.length === 0"
                    class="message"
                >
                    {{ $gettext("No services match.") }}
                </p>
                <ul
                    v-else
                    class="services"
                >
                    <li
                        v-for="service in services"
                        :key="service.id"
                    >
                        <router-link
                            class="service"
                            :class="{
                                selected: service.id === props.serviceId,
                            }"
                            :to="{
                                name: currentTab,
                                params: { serviceId: service.id },
                            }"
                            :aria-current="
                                service.id === props.serviceId
                                    ? 'page'
                                    : undefined
                            "
                            @click="close"
                        >
                            <span
                                class="swatch"
                                aria-hidden="true"
                            >
                                <img
                                    v-if="swatchUrl(service)"
                                    :src="swatchUrl(service)"
                                    alt=""
                                    loading="lazy"
                                />
                            </span>
                            <span class="name">{{
                                serviceTitle(service)
                            }}</span>
                            <span
                                class="count"
                                :title="imageCountLabel(service)"
                            >
                                {{ service.image_count }}
                            </span>
                        </router-link>
                    </li>
                </ul>
                <router-link
                    class="all"
                    :to="libraryLink"
                    @click="close"
                >
                    {{ $gettext("All image services") }}
                </router-link>
            </div>
        </Popover>
    </span>
</template>

<style scoped>
.service-switcher .current {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.2rem 0.6rem;
    border: 0.1rem solid transparent;
    border-radius: 0.2rem;
    background: none;
    color: var(--p-text-color);
    font: inherit;
    font-size: 1.3rem;
    font-weight: 600;
    cursor: pointer;
}

.service-switcher .current:hover {
    border-color: var(--p-content-border-color);
}

.service-switcher .current .pi {
    font-size: 1.2rem;
}

.service-switcher-panel .switcher-body {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    inline-size: 32rem;
    max-inline-size: 100%;
}

.service-switcher-panel .switcher-body .p-inputtext {
    margin-block-end: 0.6rem;
}

.service-switcher-panel .message {
    padding: 0.7rem 0.8rem;
    margin: 0;
    color: var(--p-text-muted-color);
}

.service-switcher-panel .services {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    padding: 0;
    margin: 0;
    list-style: none;
}

.service-switcher-panel .service {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    padding: 0.7rem 0.8rem;
    border-radius: 0.2rem;
    color: var(--p-text-color);
    text-decoration: none;
}

.service-switcher-panel .service:hover {
    background: var(--p-content-hover-background);
}

.service-switcher-panel .service.selected {
    background: var(--p-highlight-background);
    font-weight: 600;
}

.service-switcher-panel .service .swatch {
    display: flex;
    flex: none;
    inline-size: 2.2rem;
    block-size: 1.8rem;
    overflow: hidden;
    border-radius: 0.2rem;
    background: var(--p-content-hover-background);
}

.service-switcher-panel .service .swatch img {
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
}

.service-switcher-panel .service .name {
    flex: 1;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.service-switcher-panel .service .count {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    font-weight: 400;
}

.service-switcher-panel .all {
    padding: 0.8rem 0.8rem 0.2rem;
    margin-block-start: 0.4rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
    color: var(--p-primary-color);
    font-size: 1.2rem;
    text-decoration: none;
}
</style>
