<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import { coverageLevel } from "@/arches_iiif/ServicePage/coverage-level.ts";
import { isComplete } from "@/arches_iiif/ServicePage/image-filters.ts";
import { sectionOutline } from "@/arches_iiif/ServicePage/section-outline.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { CoverageLevel } from "@/arches_iiif/ServicePage/coverage-level.ts";
import type { MetadataField } from "@/arches_iiif/ServicePage/types.ts";
import type { Section, ServiceImage } from "@/arches_iiif/types.ts";

const SECTION_PICKED_EVENT = "section-picked" as const;
const CLOSED_EVENT = "closed" as const;
// Each level of nesting indents a row this much more, in rem.
const BASE_INDENT_REM = 0.8;
const INDENT_STEP_REM = 1.4;
const PERCENT = 100;

interface SectionPickedEvent {
    sectionId: string;
}

interface ContentsRow {
    id: string;
    label: string;
    imageCount: number;
    indent: string;
    // The current image is in this section.
    isHere: boolean;
    // The section pointed out: picked, or the smallest the image is in.
    isFocused: boolean;
    // How much of the section has complete metadata.
    completeShare: number;
    level: CoverageLevel;
}

// The service's sections as a table of contents beside the image, each with
// a bar of how many of its images have complete metadata. Picking one goes
// to it.
const props = defineProps<{
    sections: Section[];
    images: ServiceImage[];
    fields: MetadataField[];
    currentPosition: number;
    focusedId: string | null;
}>();

const emit = defineEmits<{
    (event: typeof SECTION_PICKED_EVENT, payload: SectionPickedEvent): void;
    (event: typeof CLOSED_EVENT): void;
}>();

const { $gettext, interpolate, current } = useGettext();

const rows = computed((): ContentsRow[] =>
    sectionOutline(props.sections).map(({ section, depth }) => {
        const inSection = props.images.filter(
            (image) =>
                image.position >= section.first_position &&
                image.position <= section.last_position,
        );
        const completeCount = inSection.filter((image) =>
            isComplete(image, props.fields),
        ).length;
        // A section runs from its first image to its last, so it has one.
        const imageCount = section.last_position - section.first_position + 1;
        const completeShare = completeCount / imageCount;
        return {
            id: section.id,
            label:
                textIn(section.label, current) || $gettext("Untitled section"),
            imageCount,
            indent: `${BASE_INDENT_REM + INDENT_STEP_REM * depth}rem`,
            isHere:
                props.currentPosition >= section.first_position &&
                props.currentPosition <= section.last_position,
            isFocused: section.id === props.focusedId,
            completeShare,
            level: coverageLevel(completeShare),
        };
    }),
);

function barLabel(row: ContentsRow): string {
    return interpolate(
        $gettext("%{percent}% of the images have complete metadata"),
        { percent: Math.round(row.completeShare * PERCENT) },
    );
}
</script>

<template>
    <nav
        class="contents-panel"
        :aria-label="$gettext('Contents')"
    >
        <div class="heading">
            <strong>{{ $gettext("Contents") }}</strong>
            <button
                class="hide-contents"
                type="button"
                :title="$gettext('Hide contents')"
                :aria-label="$gettext('Hide contents')"
                @click="emit(CLOSED_EVENT)"
            >
                <i
                    class="pi pi-times"
                    aria-hidden="true"
                />
            </button>
        </div>
        <button
            v-for="row in rows"
            :key="row.id"
            class="section-row"
            :class="{ here: row.isHere, focused: row.isFocused }"
            type="button"
            :style="{ paddingInlineStart: row.indent }"
            :aria-current="row.isFocused ? 'true' : undefined"
            @click="emit(SECTION_PICKED_EVENT, { sectionId: row.id })"
        >
            <span class="names">
                <span class="section-label">{{ row.label }}</span>
                <span class="count">{{ row.imageCount }}</span>
            </span>
            <span
                class="bar"
                role="img"
                :aria-label="barLabel(row)"
            >
                <span
                    class="fill"
                    :class="row.level"
                    :style="{ inlineSize: `${row.completeShare * PERCENT}%` }"
                />
            </span>
        </button>
        <p class="note">
            {{
                $gettext(
                    "Bars show how many images in each section have complete metadata.",
                )
            }}
        </p>
    </nav>
</template>

<style scoped>
.contents-panel {
    display: flex;
    flex: 0 1 26rem;
    flex-direction: column;
    gap: 0.2rem;
    /*
     * As tall as the image viewer beside it, scrolling a long list: its
     * content's height doesn't count, so a long list can't make the viewer
     * taller.
     */
    contain: size;
    align-self: stretch;
    /* When it wraps above a narrow viewer. */
    min-block-size: 20rem;
    padding: 1rem;
    overflow-y: auto;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
    box-shadow: var(--iiif-card-shadow);
}

.contents-panel .heading {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding-block-end: 0.4rem;
    padding-inline-start: 0.6rem;
}

.contents-panel .heading strong {
    flex: 1;
    font-size: 1.3rem;
}

.contents-panel .hide-contents {
    display: flex;
    align-items: center;
    justify-content: center;
    inline-size: 2.6rem;
    block-size: 2.6rem;
    padding: 0;
    border: 0;
    border-radius: 0.2rem;
    background: transparent;
    color: var(--p-text-muted-color);
    cursor: pointer;
}

.contents-panel .hide-contents:hover {
    background: var(--p-content-hover-background);
}

.contents-panel .section-row {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding-block: 0.6rem;
    padding-inline-end: 0.8rem;
    border: 0;
    border-radius: 0.2rem;
    background: transparent;
    color: var(--p-text-color);
    font: inherit;
    font-size: 1.3rem;
    text-align: start;
    cursor: pointer;
}

.contents-panel .section-row:hover {
    background: var(--p-content-hover-background);
}

.contents-panel .section-row.here {
    color: var(--p-highlight-color);
    font-weight: 600;
}

.contents-panel .section-row.focused {
    background: var(--p-highlight-background);
}

.contents-panel .names {
    display: flex;
    gap: 0.8rem;
    inline-size: 100%;
}

.contents-panel .section-label {
    flex: 1;
}

.contents-panel .count {
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
    font-weight: 400;
}

.contents-panel .bar {
    display: block;
    inline-size: 100%;
    block-size: 0.3rem;
    overflow: hidden;
    border-radius: 0.2rem;
    background: var(--p-content-border-color);
}

.contents-panel .fill {
    display: block;
    block-size: 100%;
    background: var(--iiif-tag-warn-color);
}

.contents-panel .fill.mostly {
    background: var(--p-primary-color);
}

.contents-panel .fill.complete {
    background: var(--iiif-live-color);
}

.contents-panel .note {
    padding: 0.6rem 0.6rem 0;
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
}
</style>
