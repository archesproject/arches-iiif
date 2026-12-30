import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import { isComplete } from "@/arches_iiif/ServicePage/image-filters.ts";
import {
    anchorIndex,
    stripWindow,
} from "@/arches_iiif/ServicePage/ViewerTab/viewer-navigation.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { ComputedRef, Ref } from "vue";

import type {
    MetadataField,
    SizeBand,
} from "@/arches_iiif/ServicePage/types.ts";
import type { BarSection } from "@/arches_iiif/ServicePage/ViewerTab/types.ts";
import type { Section, ServiceImage } from "@/arches_iiif/types.ts";

// The strip shows up to this many thumbnails around the current image.
const STRIP_SIZE = 12;

export interface ViewerStripInputs {
    images: Ref<ServiceImage[]>;
    // The images the arrows step through: the filtered ones, or all.
    steppedImages: Ref<ServiceImage[]>;
    currentImage: Ref<ServiceImage | null>;
    band: Ref<SizeBand>;
    isFiltered: Ref<boolean>;
    fields: Ref<MetadataField[]>;
    sections: Ref<Section[]>;
}

export interface ViewerStrip {
    stripImages: ComputedRef<ServiceImage[]>;
    hasMoreBefore: ComputedRef<boolean>;
    hasMoreAfter: ComputedRef<boolean>;
    // 13–60 images: every image in the strip, marked.
    isWholeStrip: ComputedRef<boolean>;
    // Over 60 images: the overview bar under the strip.
    hasOverviewBar: ComputedRef<boolean>;
    markedIds: ComputedRef<Set<string>>;
    fadedIds: ComputedRef<Set<string>>;
    sectionStartIds: ComputedRef<Set<string>>;
    barSections: ComputedRef<BarSection[]>;
}

// What the strip and overview bar under the image show (docs/design, "Size
// bands"). Up to 12 images, the strip shows them all. From 13 to 60 it
// still does, marking those missing metadata and fading those outside the
// Images tab's filter. Over 60 it shows a run around the current image
// from the filtered list, and the overview bar shows every image.
export function useViewerStrip(inputs: ViewerStripInputs): ViewerStrip {
    const { $gettext, current } = useGettext();

    const isWholeStrip = computed((): boolean => inputs.band.value === "some");
    const hasOverviewBar = computed(
        (): boolean => inputs.band.value === "many",
    );
    const isMarking = computed(
        (): boolean => isWholeStrip.value || hasOverviewBar.value,
    );

    const shownRange = computed(() => {
        if (isWholeStrip.value) {
            return { start: 0, end: inputs.images.value.length };
        }
        const positions = inputs.steppedImages.value.map(
            (image) => image.position,
        );
        // The strip shows only with an image on screen.
        const current = inputs.currentImage.value as ServiceImage;
        const index = anchorIndex(positions, current.position);
        return stripWindow(positions.length, index, STRIP_SIZE);
    });

    const stripImages = computed((): ServiceImage[] =>
        (isWholeStrip.value
            ? inputs.images.value
            : inputs.steppedImages.value
        ).slice(shownRange.value.start, shownRange.value.end),
    );

    const hasMoreBefore = computed((): boolean => shownRange.value.start > 0);
    const hasMoreAfter = computed(
        (): boolean =>
            !isWholeStrip.value &&
            shownRange.value.end < inputs.steppedImages.value.length,
    );

    const markedIds = computed(
        (): Set<string> =>
            new Set(
                isMarking.value
                    ? inputs.images.value
                          .filter(
                              (image) =>
                                  !isComplete(image, inputs.fields.value),
                          )
                          .map((image) => image.id)
                    : [],
            ),
    );

    // The current image stays bright even when the filter leaves it out.
    const fadedIds = computed((): Set<string> => {
        if (!inputs.isFiltered.value) {
            return new Set();
        }
        const stepped = new Set(
            inputs.steppedImages.value.map((image) => image.id),
        );
        return new Set(
            inputs.images.value
                .filter(
                    (image) =>
                        !stepped.has(image.id) &&
                        image.id !== inputs.currentImage.value?.id,
                )
                .map((image) => image.id),
        );
    });

    const topSections = computed((): Section[] =>
        inputs.sections.value.filter((section) => section.parent === null),
    );

    const sectionStartIds = computed(
        (): Set<string> =>
            new Set(
                isWholeStrip.value
                    ? topSections.value
                          .filter((section) => section.first_position > 1)
                          .map((section) => section.first_image)
                    : [],
            ),
    );

    const barSections = computed((): BarSection[] =>
        topSections.value.map((section) => ({
            id: section.id,
            label:
                textIn(section.label, current) || $gettext("Untitled section"),
            imageCount: section.last_position - section.first_position + 1,
        })),
    );

    return {
        stripImages,
        hasMoreBefore,
        hasMoreAfter,
        isWholeStrip,
        hasOverviewBar,
        markedIds,
        fadedIds,
        sectionStartIds,
        barSections,
    };
}
