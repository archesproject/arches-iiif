<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";

import type { ServiceImage } from "@/arches_iiif/types.ts";

const ADDED_TO_BEFORE_EVENT = "added-to-before" as const;
const ADDED_TO_AFTER_EVENT = "added-to-after" as const;
const SECTION_MADE_EVENT = "section-made" as const;
const VIEWER_REQUESTED_EVENT = "viewer-requested" as const;
const THUMBNAIL_SIZE = 120;

interface PositionEvent {
    position: number;
}

// A run of images that no section holds, beside the outline: its images,
// and for an editable service, ways to give them a section.
const props = defineProps<{
    rangeText: string;
    // The run's images, in order.
    images: ServiceImage[];
    // The sections just before and after it; blank where there is none.
    beforeLabel: string;
    afterLabel: string;
    canEdit: boolean;
    isSaving: boolean;
}>();

const emit = defineEmits<{
    (event: typeof ADDED_TO_BEFORE_EVENT): void;
    (event: typeof ADDED_TO_AFTER_EVENT): void;
    (event: typeof SECTION_MADE_EVENT): void;
    (event: typeof VIEWER_REQUESTED_EVENT, payload: PositionEvent): void;
}>();

const { $gettext, interpolate } = useGettext();

function imageUrl(image: ServiceImage): string {
    return thumbnailUrl(
        image.image_service_url,
        THUMBNAIL_SIZE,
        Math.max(image.width, image.height),
    );
}
</script>

<template>
    <section
        class="gap-panel"
        :aria-label="$gettext('Images not in a section')"
    >
        <div class="panel-header">
            <span class="kicker">{{ $gettext("Not in a section") }}</span>
            <h3>{{ props.rangeText }}</h3>
        </div>
        <div class="panel-body">
            <span class="note">
                {{
                    props.canEdit
                        ? $gettext(
                              "Viewers still show these images, in order; they just aren't in the table of contents. To list them there, add them to a section beside them or make a section of their own.",
                          )
                        : $gettext(
                              "Viewers still show these images, in order; they just aren't in the table of contents.",
                          )
                }}
            </span>
            <ol class="image-tiles">
                <li
                    v-for="image in props.images"
                    :key="image.id"
                >
                    <button
                        class="image-tile"
                        type="button"
                        :title="
                            interpolate(
                                $gettext(
                                    'Open image %{position} in the Viewer',
                                ),
                                { position: image.position },
                            )
                        "
                        @click="
                            emit(VIEWER_REQUESTED_EVENT, {
                                position: image.position,
                            })
                        "
                    >
                        <span class="frame">
                            <img
                                alt=""
                                loading="lazy"
                                :src="imageUrl(image)"
                            />
                        </span>
                        <span class="number">{{ image.position }}</span>
                    </button>
                </li>
            </ol>
            <div
                v-if="props.canEdit"
                class="gap-actions"
            >
                <Button
                    v-if="props.beforeLabel"
                    class="add-to-before"
                    size="small"
                    variant="outlined"
                    :label="
                        interpolate($gettext('Add to “%{section}”'), {
                            section: props.beforeLabel,
                        })
                    "
                    :disabled="props.isSaving"
                    @click="emit(ADDED_TO_BEFORE_EVENT)"
                />
                <Button
                    v-if="props.afterLabel"
                    class="add-to-after"
                    size="small"
                    variant="outlined"
                    :label="
                        interpolate($gettext('Add to “%{section}”'), {
                            section: props.afterLabel,
                        })
                    "
                    :disabled="props.isSaving"
                    @click="emit(ADDED_TO_AFTER_EVENT)"
                />
                <Button
                    class="make-section"
                    size="small"
                    :label="$gettext('Make a section of these')"
                    :disabled="props.isSaving"
                    @click="emit(SECTION_MADE_EVENT)"
                />
            </div>
        </div>
    </section>
</template>

<style scoped>
.gap-panel {
    display: flex;
    flex-direction: column;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.gap-panel .panel-header {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    padding: 1.4rem 2rem;
    border-block-end: 0.1rem solid var(--p-content-border-color);
}

.gap-panel .kicker,
.gap-panel .note {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.gap-panel h3 {
    margin: 0;
    font-size: 1.6rem;
}

.gap-panel .panel-body {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    padding: 1.6rem 2rem;
}

.gap-panel .image-tiles {
    display: grid;
    grid-template-columns: repeat(16, minmax(0, 1fr));
    gap: 0.6rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.gap-panel .image-tile {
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

.gap-panel .frame {
    position: relative;
    display: block;
    aspect-ratio: 3 / 4;
    border-radius: 0.2rem;
    outline: 0.1rem solid var(--p-content-border-color);
    outline-offset: -0.1rem;
    background: var(--p-content-hover-background);
    overflow: hidden;
}

.gap-panel .image-tile:hover .frame {
    outline: 0.2rem solid var(--p-primary-color);
}

/* Out of the flow, so the thumbnail's own size can't stretch the tile. */
.gap-panel .frame img {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
}

.gap-panel .number {
    color: var(--p-text-muted-color);
    font-size: 1rem;
    text-align: center;
}

.gap-panel .gap-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.8rem;
}
</style>
