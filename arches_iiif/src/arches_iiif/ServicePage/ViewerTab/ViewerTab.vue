<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, toRef } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Message from "openvue/message";
import Skeleton from "openvue/skeleton";

import ImageEditPanel from "@/arches_iiif/ServicePage/components/ImageEditPanel.vue";
import SidePanel from "@/arches_iiif/ServicePage/components/SidePanel.vue";
import OpenSeadragonViewer from "@/arches_iiif/ServicePage/ViewerTab/components/OpenSeadragonViewer.vue";
import ThumbnailStrip from "@/arches_iiif/ServicePage/ViewerTab/components/ThumbnailStrip.vue";
import ViewerToolbar from "@/arches_iiif/ServicePage/ViewerTab/components/ViewerToolbar.vue";

import { routeNames } from "@/arches_iiif/route-names.ts";
import { useOtherFields } from "@/arches_iiif/ServicePage/composables/use-other-fields.ts";
import { useServiceImages } from "@/arches_iiif/ServicePage/composables/use-service-images.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";
import {
    BAND_LAYOUTS,
    sizeBand,
} from "@/arches_iiif/ServicePage/size-bands.ts";
import {
    stepIndex,
    stripWindow,
} from "@/arches_iiif/ServicePage/ViewerTab/viewer-navigation.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { ViewerTool } from "@/arches_iiif/ServicePage/ViewerTab/types.ts";
import type { ServiceImage } from "@/arches_iiif/types.ts";

// The strip shows up to this many thumbnails around the current image.
const STRIP_SIZE = 12;
// The query parameter that says which image is shown, by its position.
const IMAGE_QUERY = "image";

const props = defineProps<{
    serviceId: string;
}>();

const { $gettext, interpolate, current } = useGettext();
const route = useRoute();
const router = useRouter();
const { service } = useService();
const {
    images,
    imageFields,
    fieldValues,
    isLoading,
    error,
    applyImage,
    applyFieldValue,
} = useServiceImages(toRef(props, "serviceId"));
const otherFields = useOtherFields(imageFields);

const viewerSection = ref<HTMLElement | null>(null);
const deepZoom = ref<InstanceType<typeof OpenSeadragonViewer> | null>(null);
const isFullScreen = ref(false);
const isPanelHidden = ref(false);

const band = computed(() => sizeBand(images.value.length));

// The image in the address, else the service's "open at" image, else the
// first.
const currentImage = computed((): ServiceImage | null => {
    const position = Number(route.query[IMAGE_QUERY]);
    return (
        images.value.find((image) => image.position === position) ??
        images.value.find((image) => image.id === service.value?.start_image) ??
        images.value[0] ??
        null
    );
});

// -1 for an empty service, which shows no strip or arrows.
const currentIndex = computed((): number =>
    images.value.findIndex((image) => image === currentImage.value),
);

const strip = computed(() =>
    stripWindow(images.value.length, currentIndex.value, STRIP_SIZE),
);

// With one image there is nowhere for the arrows to go.
const positionText = computed((): string =>
    images.value.length > 1
        ? interpolate($gettext("Image %{position} of %{total}"), {
              position: currentIndex.value + 1,
              total: images.value.length,
          })
        : "",
);

onMounted(() => {
    document.addEventListener("fullscreenchange", followFullScreen);
});

onBeforeUnmount(() => {
    document.removeEventListener("fullscreenchange", followFullScreen);
});

function imageName(image: ServiceImage): string {
    return textIn(image.label, current) || image.file_name;
}

function show(position: number): void {
    void router.replace({
        query: { ...route.query, [IMAGE_QUERY]: String(position) },
    });
}

function step(by: number): void {
    const index = stepIndex(images.value.length, currentIndex.value, by);
    show(images.value[index].position);
}

function applyTool(tool: ViewerTool): void {
    // The viewer is on screen whenever its toolbar is.
    (deepZoom.value as InstanceType<typeof OpenSeadragonViewer>).applyTool(
        tool,
    );
}

// The toolbar and strip go full screen with the image.
async function toggleFullScreen(): Promise<void> {
    try {
        if (document.fullscreenElement) {
            await document.exitFullscreen();
        } else {
            // The section is on screen whenever its toolbar is.
            await (viewerSection.value as HTMLElement).requestFullscreen();
        }
    } catch {
        // The browser refused (an embedded frame, say): the view stays as
        // it is, which the button already shows.
    }
}

function followFullScreen(): void {
    isFullScreen.value =
        document.fullscreenElement !== null &&
        document.fullscreenElement === viewerSection.value;
}
</script>

<template>
    <div class="viewer-tab">
        <div class="viewer-main">
            <Message
                v-if="error"
                severity="error"
            >
                {{ error }}
            </Message>
            <Skeleton
                v-else-if="isLoading && images.length === 0"
                height="44rem"
            />
            <div
                v-else-if="!currentImage"
                class="no-images"
            >
                <span>{{ $gettext("This service has no images yet.") }}</span>
                <router-link
                    :to="{
                        name: routeNames.serviceImages,
                        params: { serviceId: props.serviceId },
                    }"
                >
                    {{ $gettext("Add images on the Images tab") }}
                </router-link>
            </div>
            <section
                v-else
                ref="viewerSection"
                class="image-viewer"
                :class="{ 'one-image': band === 'one' }"
                :aria-label="$gettext('Image viewer')"
            >
                <ViewerToolbar
                    :position-text="positionText"
                    :is-full-screen="isFullScreen"
                    @tool-used="applyTool($event.tool)"
                    @full-screen-toggled="toggleFullScreen"
                    @stepped="step($event.step)"
                />
                <OpenSeadragonViewer
                    ref="deepZoom"
                    :image-service-url="currentImage.image_service_url"
                    :caption="imageName(currentImage)"
                />
                <ThumbnailStrip
                    v-if="images.length > 1"
                    :images="images.slice(strip.start, strip.end)"
                    :current-id="currentImage.id"
                    :has-more-before="strip.start > 0"
                    :has-more-after="strip.end < images.length"
                    :aspect-ratio="BAND_LAYOUTS[band].aspectRatio"
                    @image-picked="show($event.position)"
                />
            </section>
        </div>
        <SidePanel
            v-if="!error && currentImage"
            v-model:hidden="isPanelHidden"
            :label="$gettext('Image metadata')"
            :rail-label="$gettext('Image details')"
            :hide-title="
                $gettext('Hide this panel, to give the image more room')
            "
        >
            <ImageEditPanel
                :key="currentImage.id"
                :service-id="props.serviceId"
                :image="currentImage"
                :total="images.length"
                :other-fields="otherFields"
                :values="fieldValues.get(currentImage.id)"
                @image-saved="applyImage($event.image)"
                @field-value-saved="
                    applyFieldValue(
                        $event.imageId,
                        $event.fieldId,
                        $event.value,
                    )
                "
            />
            <p
                v-if="images.length > 1"
                class="panel-note"
            >
                {{
                    $gettext(
                        "The image arrows in the viewer step through the images and this panel follows.",
                    )
                }}
            </p>
        </SidePanel>
    </div>
</template>

<style scoped>
.viewer-tab {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    min-block-size: 0;
}

.viewer-tab .viewer-main {
    display: flex;
    flex: 999 1 56rem;
    flex-direction: column;
    gap: 1.4rem;
    min-inline-size: 0;
    padding: 1.8rem 2.4rem;
}

.viewer-tab .image-viewer {
    display: flex;
    flex-direction: column;
    block-size: 54rem;
    overflow: hidden;
    border-radius: 0.4rem;
    background: var(--iiif-viewer-background);
}

/* A single image has no strip, so the stage takes its room as well. */
.viewer-tab .image-viewer.one-image {
    block-size: 60rem;
}

.viewer-tab .image-viewer:fullscreen {
    block-size: 100vh;
    border-radius: 0;
}

.viewer-tab .no-images {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.8rem;
    padding: 4.8rem 2.4rem;
    color: var(--p-text-muted-color);
}

.viewer-tab .panel-note {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}
</style>
