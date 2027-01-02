<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, toRef } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Message from "openvue/message";
import Skeleton from "openvue/skeleton";

import ImageEditPanel from "@/arches_iiif/ServicePage/components/ImageEditPanel.vue";
import SidePanel from "@/arches_iiif/ServicePage/components/SidePanel.vue";
import ContentsPanel from "@/arches_iiif/ServicePage/ViewerTab/components/ContentsPanel.vue";
import FixImagePanel from "@/arches_iiif/ServicePage/ViewerTab/components/FixImagePanel.vue";
import OpenSeadragonViewer from "@/arches_iiif/ServicePage/ViewerTab/components/OpenSeadragonViewer.vue";
import OverviewBar from "@/arches_iiif/ServicePage/ViewerTab/components/OverviewBar.vue";
import ThumbnailStrip from "@/arches_iiif/ServicePage/ViewerTab/components/ThumbnailStrip.vue";
import ViewerToolbar from "@/arches_iiif/ServicePage/ViewerTab/components/ViewerToolbar.vue";

import { routeNames } from "@/arches_iiif/route-names.ts";
import { useFilterLabel } from "@/arches_iiif/ServicePage/composables/use-filter-label.ts";
import { useMetadataFields } from "@/arches_iiif/ServicePage/composables/use-metadata-fields.ts";
import { useOtherFields } from "@/arches_iiif/ServicePage/composables/use-other-fields.ts";
import { useServiceImages } from "@/arches_iiif/ServicePage/composables/use-service-images.ts";
import {
    filterImages,
    isComplete,
    isFiltering,
    noFilters,
} from "@/arches_iiif/ServicePage/image-filters.ts";
import { isPagedService } from "@/arches_iiif/ServicePage/page-modes.ts";
import { sectionOutline } from "@/arches_iiif/ServicePage/section-outline.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";
import {
    BAND_LAYOUTS,
    sizeBand,
} from "@/arches_iiif/ServicePage/size-bands.ts";
import { useImagePreload } from "@/arches_iiif/ServicePage/ViewerTab/composables/use-image-preload.ts";
import { useServiceChoices } from "@/arches_iiif/ServicePage/ViewerTab/composables/use-service-choices.ts";
import { useViewerStrip } from "@/arches_iiif/ServicePage/ViewerTab/composables/use-viewer-strip.ts";
import {
    pageSpreads,
    spreadWith,
} from "@/arches_iiif/ServicePage/ViewerTab/page-spreads.ts";
import { stripThumbnailUrl } from "@/arches_iiif/ServicePage/ViewerTab/strip-thumbnails.ts";
import { stepPosition } from "@/arches_iiif/ServicePage/ViewerTab/viewer-navigation.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type {
    ViewerPage,
    ViewerTool,
} from "@/arches_iiif/ServicePage/ViewerTab/types.ts";
import type {
    LanguageMap,
    Section,
    ServiceChanges,
    ServiceImage,
} from "@/arches_iiif/types.ts";

// The query parameter that says which image is shown, by its position.
const IMAGE_QUERY = "image";
const POSITION_JOINER = " · ";
const PAGE_JOINER = "  |  ";
// OpenSeadragon's own zoom limit: just past the image's full size.
const FULL_SIZE_ZOOM = 1.1;
// How long the strip's thumbnails wait for the first image to start
// showing, at most.
const STRIP_WAIT_MS = 4000;

const props = defineProps<{
    serviceId: string;
}>();

const { $gettext, interpolate, current } = useGettext();
const route = useRoute();
const router = useRouter();
const { service, filters, isReadOnly } = useService();
const {
    images,
    imageFields,
    fieldValues,
    sections,
    isLoading,
    error,
    applyImage,
    applyFieldValue,
} = useServiceImages(toRef(props, "serviceId"));
const fields = useMetadataFields(imageFields, fieldValues);
const otherFields = useOtherFields(imageFields);
const filterLabel = useFilterLabel(filters, fields, sections);
const serviceChoices = useServiceChoices(toRef(props, "serviceId"));
const { preload } = useImagePreload();

const viewerSection = ref<HTMLElement | null>(null);
const deepZoom = ref<InstanceType<typeof OpenSeadragonViewer> | null>(null);
const isFullScreen = ref(false);
const isPanelHidden = ref(false);
const isContentsOpen = ref(true);
// The section last picked from the Contents panel.
const pickedSectionId = ref<string | null>(null);
const isTwoPages = ref(false);
// What the fix panel last did. It outlives the panel, which is replaced
// for each image, so "Saved #14." can still show on #15.
const fixMessage = ref("");
// The strip's thumbnails load once the first image has started to show.
const canLoadStripImages = ref(false);
let stripTimer: ReturnType<typeof setTimeout> | undefined;

const band = computed(() => sizeBand(images.value.length));
const isLarge = computed(
    (): boolean => band.value === "some" || band.value === "many",
);

// Sections are listed beside the image in larger services.
// One or Two pages, for a service whose images are pages.
const canShowTwoPages = computed(
    (): boolean => isPagedService(service.value) && images.value.length > 1,
);

const spreads = computed((): ServiceImage[][] => pageSpreads(images.value));

// The site's zoom limit, or OpenSeadragon's own until the service loads.
const maxZoom = computed(
    (): number => service.value?.max_zoom ?? FULL_SIZE_ZOOM,
);

// What the deep-zoom viewer shows: the current image, or the spread it is in.
// The viewer shows only with an image.
const shownPages = computed((): ServiceImage[] =>
    canShowTwoPages.value && isTwoPages.value
        ? spreadWith(spreads.value, shownImage())
        : [shownImage()],
);

const viewerPages = computed((): ViewerPage[] =>
    shownPages.value.map((image) => ({
        imageServiceUrl: image.image_service_url,
        width: image.width,
        height: image.height,
        placeholderUrl: stripThumbnailUrl(image),
    })),
);

const currentPageIndex = computed((): number =>
    shownPages.value.findIndex((image) => image.id === shownImage().id),
);

const pagesCaption = computed((): string =>
    shownPages.value.map((image) => imageName(image)).join(PAGE_JOINER),
);

// A partner's service has them too: they only move around its images.
const hasContents = computed(
    (): boolean => isLarge.value && sections.value.length > 0,
);

const filteredImages = computed(() =>
    filterImages(images.value, filters, fields.value, sections.value),
);

// The Images tab's filter, while anything matches it.
const isFiltered = computed(
    (): boolean => isFiltering(filters) && filteredImages.value.length > 0,
);

// The images the arrows step through.
const steppedImages = computed((): ServiceImage[] =>
    isFiltered.value ? filteredImages.value : images.value,
);

const steppedPositions = computed((): number[] =>
    steppedImages.value.map((image) => image.position),
);

// The image in the address, else the service's "open at" image, else the
// first the arrows step through. The address wins over the filter, so an
// image fixed under a "missing" filter stays on screen.
const currentImage = computed((): ServiceImage | null => {
    const position = Number(route.query[IMAGE_QUERY]);
    return (
        images.value.find((image) => image.position === position) ??
        images.value.find((image) => image.id === service.value?.start_image) ??
        steppedImages.value[0] ??
        null
    );
});

const strip = useViewerStrip({
    images,
    steppedImages,
    currentImage,
    band,
    isFiltered,
    fields,
    sections,
});

// The top-level section the current image is in, if any.
const currentSection = computed(() =>
    sections.value.find(
        (section) =>
            section.parent === null &&
            currentImage.value !== null &&
            section.first_position <= currentImage.value.position &&
            section.last_position >= currentImage.value.position,
    ),
);

// The section the Contents panel and the strip point out: the one picked
// while the current image is in it, else the smallest one the image is in.
// Only shown with an image.
const focusedSection = computed((): Section | null => {
    const image = currentImage.value as ServiceImage;
    const holding = sectionOutline(sections.value)
        .map(({ section }) => section)
        .filter(
            (section) =>
                section.first_position <= image.position &&
                section.last_position >= image.position,
        );
    return (
        holding.find((section) => section.id === pickedSectionId.value) ??
        holding.at(-1) ??
        null
    );
});

// Its images, marked in the strip.
const focusedImageIds = computed((): Set<string> => {
    const section = focusedSection.value;
    return new Set(
        section
            ? images.value
                  .filter(
                      (image) =>
                          image.position >= section.first_position &&
                          image.position <= section.last_position,
                  )
                  .map((image) => image.id)
            : [],
    );
});

// "Image 2 of 3" for a few images. A larger service gives the image's
// number, its section, and its place in the filter.
const positionText = computed((): string => {
    const image = currentImage.value;
    if (!image || images.value.length < 2) {
        return "";
    }
    if (!isLarge.value) {
        return interpolate($gettext("Image %{position} of %{total}"), {
            position: steppedPositions.value.indexOf(image.position) + 1,
            total: steppedImages.value.length,
        });
    }
    const parts: string[] = [];
    const index = steppedPositions.value.indexOf(image.position);
    if (isFiltered.value && index >= 0) {
        parts.push(
            interpolate($gettext("%{index} of %{count}"), {
                index: index + 1,
                count: steppedImages.value.length,
            }),
        );
    }
    if (currentSection.value) {
        parts.push(sectionName(currentSection.value.label));
    }
    parts.push(
        interpolate($gettext("#%{position} of %{total}"), {
            position: image.position,
            total: images.value.length,
        }),
    );
    return parts.join(POSITION_JOINER);
});

// What the filter is called on the strip: its chips, or the search.
const filterName = computed(
    (): string =>
        filterLabel.value ||
        interpolate($gettext("Search: “%{search}”"), {
            search: filters.search.trim(),
        }),
);

const filterNote = computed((): string => {
    if (!isFiltered.value) {
        return "";
    }
    const values = {
        count: steppedImages.value.length,
        filter: filterName.value,
    };
    return strip.isWholeStrip.value
        ? interpolate(
              $gettext(
                  "The arrows step through the %{count} images filtered on the Images tab (%{filter}); the rest are faded.",
              ),
              values,
          )
        : interpolate(
              $gettext(
                  "Showing the %{count} images filtered on the Images tab (%{filter}).",
              ),
              values,
          );
});

const fadedNote = computed((): string =>
    isFiltered.value ? $gettext("Faded: outside the filter") : "",
);

const isCurrentIncomplete = computed(
    (): boolean =>
        isLarge.value &&
        currentImage.value !== null &&
        !isComplete(currentImage.value, fields.value),
);

const missingField = computed(() =>
    fields.value.find((field) => field.key === filters.missingKey),
);

// Where the fix panel's "Save and next" goes: the next image the arrows
// would show, or this one when it is the last the filter leaves.
const nextPosition = computed((): number =>
    // The fix panel, which alone asks, shows only with an image.
    stepPosition(steppedPositions.value, shownImage().position, 1),
);

const nextLabel = computed((): string =>
    missingField.value
        ? interpolate($gettext("Save, next missing %{field}"), {
              field: missingField.value.label,
          })
        : $gettext("Save and next"),
);

const fixTip = computed((): string =>
    missingField.value
        ? interpolate(
              $gettext(
                  "You are stepping through the images missing: %{field}. Each one you fix drops out of the list.",
              ),
              { field: missingField.value.label },
          )
        : $gettext(
              "Fields with an orange outline are empty. Changes are saved here; viewers see them once the service is published.",
          ),
);

// The service's cover (IIIF thumbnail) and the image it opens at (IIIF
// start). Without a choice, viewers use the first image for both. Only the
// fix panel asks, and it shows only with an image.
const isCover = computed(
    (): boolean =>
        shownImage().id ===
        (service.value?.thumbnail_image ?? images.value[0].id),
);

const isStart = computed(
    (): boolean =>
        shownImage().id === (service.value?.start_image ?? images.value[0].id),
);

// Where the image is, for the fix panel: its section, or its size when the
// service has no sections.
const imageWhere = computed((): string => {
    if (currentSection.value) {
        return interpolate($gettext("in section “%{section}”"), {
            section: sectionName(currentSection.value.label),
        });
    }
    if (sections.value.length > 0) {
        return $gettext("not in a section");
    }
    // The fix panel, which alone asks, shows only with an image.
    const image = shownImage();
    return interpolate($gettext("%{width} × %{height}"), {
        width: image.width,
        height: image.height,
    });
});

onMounted(() => {
    document.addEventListener("fullscreenchange", followFullScreen);
    stripTimer = setTimeout(loadStripImages, STRIP_WAIT_MS);
});

onBeforeUnmount(() => {
    document.removeEventListener("fullscreenchange", followFullScreen);
    clearTimeout(stripTimer);
});

// The image on screen, for what shows only with one: the toolbar, the
// strip and the panel.
function shownImage(): ServiceImage {
    return currentImage.value as ServiceImage;
}

function loadStripImages(): void {
    canLoadStripImages.value = true;
}

// Once an image shows, the strip may load, and the next image after those
// shown is fetched ahead, with the page beside it in two-page view.
function imageShown(): void {
    loadStripImages();
    const lastShown = Math.max(
        ...shownPages.value.map((page) => page.position),
    );
    const nextPosition = stepPosition(steppedPositions.value, lastShown, 1);
    const next = images.value.find((image) => image.position === nextPosition);
    if (!next || shownPages.value.includes(next)) {
        return;
    }
    preload(
        canShowTwoPages.value && isTwoPages.value
            ? spreadWith(spreads.value, next)
            : [next],
    );
}

function imageName(image: ServiceImage): string {
    return textIn(image.label, current) || image.file_name;
}

function sectionName(label: LanguageMap): string {
    return textIn(label, current) || $gettext("Untitled section");
}

// Picking an image outside the filter clears the filter, so the arrows go
// on from there.
function show(position: number): void {
    if (isFiltered.value && !steppedPositions.value.includes(position)) {
        Object.assign(filters, noFilters());
    }
    fixMessage.value = "";
    goTo(position);
}

function goTo(position: number): void {
    void router.replace({
        query: { ...route.query, [IMAGE_QUERY]: String(position) },
    });
}

function step(by: 1 | -1): void {
    fixMessage.value = "";
    goTo(stepPosition(steppedPositions.value, shownImage().position, by));
}

// The first image of the section the arrows would stop at, else its first
// image (which clears the filter).
function openSection(sectionId: string): void {
    // The section was picked from the list.
    const section = sections.value.find(
        (candidate) => candidate.id === sectionId,
    ) as Section;
    pickedSectionId.value = section.id;
    const stop = steppedPositions.value.find(
        (position) =>
            position >= section.first_position &&
            position <= section.last_position,
    );
    show(stop ?? section.first_position);
}

async function chooseForService(
    changes: ServiceChanges,
    message: string,
): Promise<void> {
    if (await serviceChoices.choose(changes)) {
        fixMessage.value = message;
    }
}

function chooseCover(imageId: string): void {
    void chooseForService(
        { thumbnail_image: imageId },
        interpolate(
            $gettext("#%{position} is now the cover image (IIIF thumbnail)."),
            { position: shownImage().position },
        ),
    );
}

function chooseStart(imageId: string): void {
    void chooseForService(
        { start_image: imageId },
        interpolate(
            $gettext("The service now opens at #%{position} (IIIF start)."),
            { position: shownImage().position },
        ),
    );
}

function showAll(): void {
    Object.assign(filters, noFilters());
}

function savedDraft(position: number): void {
    fixMessage.value = interpolate($gettext("Saved #%{position}."), {
        position,
    });
}

// After "Save and next". If that emptied the filter (the last image
// missing a label got one), the filter is cleared and the panel says so.
function moveOn(position: number): void {
    if (isFiltering(filters) && filteredImages.value.length === 0) {
        Object.assign(filters, noFilters());
        fixMessage.value = interpolate(
            $gettext(
                "%{saved} No images match the filter now, so it was cleared.",
            ),
            { saved: fixMessage.value },
        );
    }
    goTo(position);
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
            <div
                v-else
                class="viewer-row"
            >
                <ContentsPanel
                    v-if="hasContents && isContentsOpen"
                    :sections="sections"
                    :images="images"
                    :fields="fields"
                    :current-position="currentImage.position"
                    :focused-id="focusedSection?.id ?? null"
                    @section-picked="openSection($event.sectionId)"
                    @closed="isContentsOpen = false"
                />
                <section
                    ref="viewerSection"
                    class="image-viewer"
                    :class="{ 'one-image': band === 'one' }"
                    :aria-label="$gettext('Image viewer')"
                >
                    <ViewerToolbar
                        :position-text="positionText"
                        :is-full-screen="isFullScreen"
                        :has-contents="hasContents"
                        :is-contents-open="isContentsOpen"
                        :can-show-two-pages="canShowTwoPages"
                        :is-two-pages="isTwoPages"
                        @tool-used="applyTool($event.tool)"
                        @full-screen-toggled="toggleFullScreen"
                        @stepped="step($event.step)"
                        @contents-toggled="isContentsOpen = !isContentsOpen"
                        @layout-picked="isTwoPages = $event.isTwoPages"
                    />
                    <OpenSeadragonViewer
                        ref="deepZoom"
                        :pages="viewerPages"
                        :current-index="currentPageIndex"
                        :caption="pagesCaption"
                        :max-zoom="maxZoom"
                        @page-picked="show(shownPages[$event.index].position)"
                        @image-shown="imageShown"
                    />
                    <div
                        v-if="images.length > 1"
                        class="strip-area"
                    >
                        <p
                            v-if="filterNote"
                            class="filter-note"
                        >
                            <span>{{ filterNote }}</span>
                            <button
                                type="button"
                                @click="showAll"
                            >
                                {{
                                    interpolate($gettext("Show all %{total}"), {
                                        total: images.length,
                                    })
                                }}
                            </button>
                        </p>
                        <ThumbnailStrip
                            :images="strip.stripImages.value"
                            :current-id="currentImage.id"
                            :has-more-before="strip.hasMoreBefore.value"
                            :has-more-after="strip.hasMoreAfter.value"
                            :aspect-ratio="BAND_LAYOUTS[band].aspectRatio"
                            :is-whole="strip.isWholeStrip.value"
                            :marked-ids="strip.markedIds.value"
                            :faded-ids="strip.fadedIds.value"
                            :section-start-ids="strip.sectionStartIds.value"
                            :section-image-ids="focusedImageIds"
                            :section-name="
                                focusedSection
                                    ? sectionName(focusedSection.label)
                                    : ''
                            "
                            :faded-note="fadedNote"
                            :can-load-images="canLoadStripImages"
                            @image-picked="show($event.position)"
                        />
                        <OverviewBar
                            v-if="strip.hasOverviewBar.value"
                            :images="images"
                            :current-id="currentImage.id"
                            :marked-ids="strip.markedIds.value"
                            :faded-ids="strip.fadedIds.value"
                            :sections="strip.barSections.value"
                            :faded-note="fadedNote"
                            @image-picked="show($event.position)"
                        />
                    </div>
                </section>
            </div>
        </div>
        <SidePanel
            v-if="!error && currentImage"
            v-model:hidden="isPanelHidden"
            :label="$gettext('Image metadata')"
            :rail-label="$gettext('Image details')"
            :hide-title="
                $gettext('Hide this panel, to give the image more room')
            "
            :rail-marked="isCurrentIncomplete"
        >
            <FixImagePanel
                v-if="isLarge && !isReadOnly"
                :key="currentImage.id"
                :service-id="props.serviceId"
                :image="currentImage"
                :total="images.length"
                :other-fields="otherFields"
                :values="fieldValues.get(currentImage.id)"
                :where="imageWhere"
                :next-position="nextPosition"
                :next-label="nextLabel"
                :message="fixMessage"
                :tip="fixTip"
                :is-cover="isCover"
                :is-start="isStart"
                :is-service-saving="serviceChoices.isSaving.value"
                :shows-page-mode="isPagedService(service)"
                @image-saved="applyImage($event.image)"
                @field-value-saved="
                    applyFieldValue(
                        $event.imageId,
                        $event.fieldId,
                        $event.value,
                    )
                "
                @draft-saved="savedDraft($event.position)"
                @next-requested="moveOn($event.position)"
                @cover-chosen="chooseCover($event.imageId)"
                @start-chosen="chooseStart($event.imageId)"
            />
            <template v-else>
                <ImageEditPanel
                    :key="currentImage.id"
                    :service-id="props.serviceId"
                    :image="currentImage"
                    :total="images.length"
                    :other-fields="otherFields"
                    :values="fieldValues.get(currentImage.id)"
                    :shows-page-mode="isPagedService(service)"
                    :read-only="isReadOnly"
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
            </template>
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

/* Fills the rest of viewer-main's height, and the image viewer with it. */
.viewer-tab .viewer-row {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 1.4rem;
}

.viewer-tab .image-viewer {
    display: flex;
    flex: 999 1 52rem;
    min-inline-size: 0;
    flex-direction: column;
    align-self: stretch;
    overflow: hidden;
    border-radius: 0.4rem;
    background: var(--iiif-viewer-background);
}

/* The stage takes whatever height the toolbar and strip leave in the tab,
   which the app keeps within Arches' plugin area. Below 30rem the tab
   scrolls instead. */
.viewer-tab .image-viewer .deep-zoom {
    flex: 1;
    min-block-size: 30rem;
}

.viewer-tab .image-viewer:fullscreen {
    block-size: 100vh;
    border-radius: 0;
}

.viewer-tab .strip-area {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding: 0.8rem 1rem;
    border-block-start: 0.1rem solid var(--iiif-viewer-divider);
}

.viewer-tab .filter-note {
    color: var(--iiif-viewer-text);
    font-size: 1.2rem;
}

.viewer-tab .filter-note button {
    margin-inline-start: 0.4rem;
    padding: 0;
    border: 0;
    background: none;
    color: var(--iiif-viewer-link);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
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
