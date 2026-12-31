<script setup lang="ts">
import { computed, ref } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { PositionRange } from "@/arches_iiif/ServicePage/SectionsTab/section-tree.ts";
import type { ServiceImage } from "@/arches_iiif/types.ts";

const START_MOVED_EVENT = "start-moved" as const;
const END_MOVED_EVENT = "end-moved" as const;
const CHILD_STARTED_EVENT = "child-started" as const;
const VIEWER_REQUESTED_EVENT = "viewer-requested" as const;
// How many images either side of the section show, to move its edges onto.
const MARGIN = 4;
const THUMBNAIL_SIZE = 120;

interface PositionEvent {
    position: number;
}

interface Tile {
    image: ServiceImage;
    name: string;
    url: string;
    isInSection: boolean;
    isInChild: boolean;
    // "Starts", "Ends" or "".
    edge: string;
}

// An open section's images, with a few either side. Picking one offers to
// move the section's start or end to it, or to start a smaller section there.
const props = defineProps<{
    sectionLabel: string;
    images: ServiceImage[];
    firstPosition: number;
    lastPosition: number;
    // The sections directly inside it.
    childRanges: PositionRange[];
    childNames: string;
    // The section it is inside, and that section's images; blank and
    // unused at the top level. Its edges can't move outside them.
    parentLabel: string;
    parentFirst: number;
    parentLast: number;
    isSaving: boolean;
    // A partner's section: a picked image can be viewed, not made an edge.
    readOnly: boolean;
}>();

const emit = defineEmits<{
    (event: typeof START_MOVED_EVENT, payload: PositionEvent): void;
    (event: typeof END_MOVED_EVENT, payload: PositionEvent): void;
    (event: typeof CHILD_STARTED_EVENT, payload: PositionEvent): void;
    (event: typeof VIEWER_REQUESTED_EVENT, payload: PositionEvent): void;
}>();

const { $gettext, interpolate, current } = useGettext();

const pickedPosition = ref<number | null>(null);

const shownFirst = computed(() => Math.max(1, props.firstPosition - MARGIN));
const shownLast = computed(() =>
    Math.min(props.images.length, props.lastPosition + MARGIN),
);

const tiles = computed((): Tile[] =>
    props.images.slice(shownFirst.value - 1, shownLast.value).map((image) => {
        const position = image.position;
        return {
            image,
            name: imageName(image),
            url: thumbnailUrl(
                image.image_service_url,
                THUMBNAIL_SIZE,
                Math.max(image.width, image.height),
            ),
            isInSection:
                position >= props.firstPosition &&
                position <= props.lastPosition,
            isInChild: props.childRanges.some(
                (range) => position >= range.first && position <= range.last,
            ),
            edge:
                position === props.firstPosition
                    ? $gettext("Starts")
                    : position === props.lastPosition
                      ? $gettext("Ends")
                      : "",
        };
    }),
);

const picked = computed(
    () =>
        tiles.value.find(
            (tile) => tile.image.position === pickedPosition.value,
        ) ?? null,
);

// Why the picked image can't be an edge: it is outside the parent's images.
const parentWarning = computed((): string => {
    const position = (picked.value as Tile).image.position;
    const values = {
        parent: props.parentLabel,
        first: props.parentFirst,
        last: props.parentLast,
    };
    if (!props.parentLabel) {
        return "";
    }
    if (position < props.parentFirst) {
        return interpolate(
            $gettext(
                "An inner section can't start before its parent section: “%{parent}” starts at image %{first}.",
            ),
            values,
        );
    }
    if (position > props.parentLast) {
        return interpolate(
            $gettext(
                "An inner section can't end after its parent section: “%{parent}” ends at image %{last}.",
            ),
            values,
        );
    }
    return "";
});

function imageName(image: ServiceImage): string {
    return (
        textIn(image.label, current) ||
        image.file_name ||
        $gettext("Untitled image")
    );
}

function pick(position: number): void {
    pickedPosition.value = pickedPosition.value === position ? null : position;
}

function moveStart(position: number): void {
    pickedPosition.value = null;
    emit(START_MOVED_EVENT, { position });
}

function moveEnd(position: number): void {
    pickedPosition.value = null;
    emit(END_MOVED_EVENT, { position });
}

function startChild(position: number): void {
    pickedPosition.value = null;
    emit(CHILD_STARTED_EVENT, { position });
}
</script>

<template>
    <div class="section-images">
        <div class="heading-line">
            <strong>{{ $gettext("Its images") }}</strong>
            <span class="note">
                {{
                    interpolate(
                        $gettext(
                            "Images %{first}–%{last}: the section, plus %{margin} on each side so you can move its edges.",
                        ),
                        {
                            first: shownFirst,
                            last: shownLast,
                            margin: MARGIN,
                        },
                    )
                }}
            </span>
            <span
                v-if="props.childRanges.length > 0"
                class="children-legend"
            >
                <span
                    class="legend-mark"
                    aria-hidden="true"
                />
                <span>
                    {{
                        interpolate($gettext("%{sections} (inside)"), {
                            sections: props.childNames,
                        })
                    }}
                </span>
            </span>
        </div>
        <ol class="image-tiles">
            <li
                v-for="tile in tiles"
                :key="tile.image.id"
            >
                <button
                    class="image-tile"
                    type="button"
                    :class="{
                        outside: !tile.isInSection,
                        picked: tile.image.position === pickedPosition,
                    }"
                    :title="`#${tile.image.position} ${tile.name}`"
                    :aria-pressed="tile.image.position === pickedPosition"
                    @click="pick(tile.image.position)"
                >
                    <span class="frame">
                        <img
                            alt=""
                            loading="lazy"
                            :src="tile.url"
                        />
                        <span
                            v-if="tile.edge"
                            class="edge"
                        >
                            {{ tile.edge }}
                        </span>
                    </span>
                    <span
                        class="stripe"
                        :class="{
                            'in-section': tile.isInSection,
                            'in-child': tile.isInChild,
                        }"
                    />
                    <span class="number">{{ tile.image.position }}</span>
                </button>
            </li>
        </ol>
        <span
            v-if="picked && props.readOnly"
            class="picked-view"
        >
            <span>
                {{
                    interpolate($gettext("#%{position} %{name}."), {
                        position: picked.image.position,
                        name: picked.name,
                    })
                }}
            </span>
            <button
                type="button"
                @click="
                    emit(VIEWER_REQUESTED_EVENT, {
                        position: picked.image.position,
                    })
                "
            >
                {{ $gettext("Open it in the Viewer") }}
            </button>
        </span>
        <div
            v-else-if="picked"
            class="edge-moves"
            role="group"
            :aria-label="$gettext('Move an edge')"
        >
            <span class="picked-name">
                {{
                    interpolate($gettext("#%{position} %{name}"), {
                        position: picked.image.position,
                        name: picked.name,
                    })
                }}
            </span>
            <Button
                size="small"
                variant="outlined"
                :label="
                    interpolate($gettext('Start “%{section}” here'), {
                        section: props.sectionLabel,
                    })
                "
                :disabled="
                    props.isSaving ||
                    Boolean(parentWarning) ||
                    picked.image.position > props.lastPosition ||
                    picked.image.position === props.firstPosition
                "
                @click="moveStart(picked.image.position)"
            />
            <Button
                size="small"
                variant="outlined"
                :label="$gettext('End it here')"
                :disabled="
                    props.isSaving ||
                    Boolean(parentWarning) ||
                    picked.image.position < props.firstPosition ||
                    picked.image.position === props.lastPosition
                "
                @click="moveEnd(picked.image.position)"
            />
            <Button
                size="small"
                variant="outlined"
                :label="$gettext('Start a smaller section here')"
                :disabled="props.isSaving || !picked.isInSection"
                @click="startChild(picked.image.position)"
            />
            <span
                v-if="parentWarning"
                class="parent-warning"
                role="note"
            >
                {{ parentWarning }}
            </span>
        </div>
    </div>
</template>

<style scoped>
.section-images {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
}

.section-images .heading-line {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 1rem;
    font-size: 1.2rem;
}

.section-images .heading-line strong {
    font-size: 1.3rem;
}

.section-images .note {
    flex: 1;
    color: var(--p-text-muted-color);
}

.section-images .children-legend {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
}

.section-images .legend-mark {
    inline-size: 1.4rem;
    block-size: 0.4rem;
    border-radius: 0.2rem;
    background: var(--iiif-inside-section);
}

.section-images .image-tiles {
    display: grid;
    grid-template-columns: repeat(16, minmax(0, 1fr));
    gap: 0.6rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.section-images .image-tile {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    inline-size: 100%;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    cursor: pointer;
}

.section-images .image-tile.outside {
    opacity: 0.4;
}

.section-images .frame {
    position: relative;
    display: block;
    aspect-ratio: 3 / 4;
    border-radius: 0.2rem;
    outline: 0.1rem solid var(--p-content-border-color);
    outline-offset: -0.1rem;
    background: var(--p-content-hover-background);
    overflow: hidden;
}

.section-images .image-tile.picked .frame {
    outline: 0.2rem solid var(--p-primary-color);
}

/* Out of the flow, so the thumbnail's own size can't stretch the tile. */
.section-images .frame img {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
}

.section-images .edge {
    position: absolute;
    inset-block-start: 0.2rem;
    inset-inline-start: 0.2rem;
    padding: 0 0.3rem;
    border-radius: 0.2rem;
    background: var(--p-primary-color);
    color: var(--p-primary-contrast-color);
    font-size: 0.9rem;
    font-weight: 700;
}

.section-images .stripe {
    block-size: 0.3rem;
    border-radius: 0.2rem;
}

.section-images .stripe.in-section {
    background: var(--p-primary-color);
}

.section-images .stripe.in-child {
    background: var(--iiif-inside-section);
}

.section-images .number {
    color: var(--p-text-muted-color);
    font-size: 1rem;
    text-align: center;
}

.section-images .picked-view {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.section-images .picked-view button {
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-primary-color);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
}

.section-images .edge-moves {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem;
    padding: 0.8rem 1rem;
    border-radius: 0.4rem;
    background: var(--p-highlight-background);
    font-size: 1.2rem;
}

.section-images .parent-warning {
    flex-basis: 100%;
    color: var(--iiif-tag-warn-color);
}

.section-images .picked-name {
    flex: 1 1 20rem;
}
</style>
