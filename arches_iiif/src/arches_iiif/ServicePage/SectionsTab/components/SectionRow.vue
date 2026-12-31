<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import TrashButton from "@/arches_iiif/components/TrashButton.vue";

const PICKED_EVENT = "picked" as const;
const CHILDREN_TOGGLED_EVENT = "children-toggled" as const;
const SAVE_REQUESTED_EVENT = "save-requested" as const;
const DELETE_REQUESTED_EVENT = "delete-requested" as const;
// The twisty's arrow: pointing right when the sections inside are hidden.
const TWISTY_CLOSED = "M4.5 3l3 3-3 3";
const TWISTY_OPEN = "M3 4.5l3 3 3-3";
const CHEVRON_DOWN = "M3 4.5l3 3 3-3";
const CHEVRON_UP = "M3 7.5l3-3 3 3";

// One section in the outline: a summary that opens it, a twisty when it has
// sections inside, and its editor (the default slot) while it is open. An
// open, editable section has Save and Delete on its summary line.
const props = defineProps<{
    label: string;
    rangeText: string;
    // Such as "2 smaller sections inside"; blank for none.
    note: string;
    // How many sections inside are hidden; 0 when they show.
    hiddenCount: number;
    hasChildren: boolean;
    areChildrenHidden: boolean;
    isOpen: boolean;
    // A few of its first images, as thumbnail URLs.
    thumbnails: string[];
    canEdit: boolean;
    isSaving: boolean;
    // Just saved by its Save.
    isSaved: boolean;
}>();

const emit = defineEmits<{
    (event: typeof PICKED_EVENT): void;
    (event: typeof CHILDREN_TOGGLED_EVENT): void;
    (event: typeof SAVE_REQUESTED_EVENT): void;
    (event: typeof DELETE_REQUESTED_EVENT): void;
}>();

const { $gettext, interpolate } = useGettext();
</script>

<template>
    <div
        class="section-row"
        :class="{ 'is-open': props.isOpen }"
    >
        <div class="summary-line">
            <button
                v-if="props.hasChildren"
                class="twisty"
                type="button"
                :aria-label="
                    interpolate(
                        props.areChildrenHidden
                            ? $gettext('Show the sections inside %{section}')
                            : $gettext('Hide the sections inside %{section}'),
                        { section: props.label },
                    )
                "
                :aria-expanded="!props.areChildrenHidden"
                @click="emit(CHILDREN_TOGGLED_EVENT)"
            >
                <svg
                    aria-hidden="true"
                    viewBox="0 0 12 12"
                >
                    <path
                        :d="
                            props.areChildrenHidden
                                ? TWISTY_CLOSED
                                : TWISTY_OPEN
                        "
                    />
                </svg>
            </button>
            <span
                v-else
                class="twisty-space"
                aria-hidden="true"
            />
            <button
                class="summary"
                type="button"
                :aria-expanded="props.isOpen"
                @click="emit(PICKED_EVENT)"
            >
                <span class="name">{{ props.label }}</span>
                <span class="muted">{{ props.rangeText }}</span>
                <span
                    v-if="props.note"
                    class="muted"
                >
                    {{ props.note }}
                </span>
                <span
                    v-if="props.hiddenCount > 0"
                    class="hidden-tag"
                >
                    {{
                        interpolate($gettext("%{count} hidden"), {
                            count: props.hiddenCount,
                        })
                    }}
                </span>
                <span class="spacer" />
                <span class="thumbnails">
                    <img
                        v-for="url in props.thumbnails"
                        :key="url"
                        alt=""
                        loading="lazy"
                        :src="url"
                    />
                </span>
                <svg
                    class="chevron"
                    aria-hidden="true"
                    viewBox="0 0 12 12"
                >
                    <path :d="props.isOpen ? CHEVRON_UP : CHEVRON_DOWN" />
                </svg>
            </button>
            <div
                v-if="props.isOpen && props.canEdit"
                class="row-actions"
            >
                <span
                    v-if="props.isSaved"
                    class="saved"
                    role="status"
                >
                    <i
                        class="pi pi-check"
                        aria-hidden="true"
                    />
                    <span>{{ $gettext("Saved") }}</span>
                </span>
                <!-- Keeps the focus in the field, so Save saves what is
                     being typed rather than leaving the field saving it. -->
                <Button
                    class="save"
                    size="small"
                    :label="$gettext('Save')"
                    :loading="props.isSaving"
                    :disabled="props.isSaving"
                    @mousedown.prevent
                    @click="emit(SAVE_REQUESTED_EVENT)"
                />
                <TrashButton
                    class="delete"
                    :label="
                        interpolate($gettext('Delete %{section}'), {
                            section: props.label,
                        })
                    "
                    :tooltip="$gettext('Delete this section')"
                    :disabled="props.isSaving"
                    @clicked="emit(DELETE_REQUESTED_EVENT)"
                />
            </div>
        </div>
        <div
            v-if="props.isOpen"
            class="details"
        >
            <slot />
        </div>
    </div>
</template>

<style scoped>
.section-row {
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.section-row.is-open {
    border-color: var(--p-primary-color);
    background: var(--p-highlight-background);
}

.section-row .summary-line {
    display: flex;
    align-items: center;
    gap: 1rem;
    padding: 0.8rem 1rem;
}

.section-row .summary-line .row-actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: 0.6rem;
}

.section-row .summary-line .saved {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    color: var(--iiif-success-color);
    font-size: 1.2rem;
    font-weight: 600;
}

.section-row .twisty,
.section-row .twisty-space {
    flex: none;
    inline-size: 2.2rem;
    block-size: 2.2rem;
}

.section-row .twisty {
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: 0.4rem;
    background: none;
    color: var(--p-text-muted-color);
    cursor: pointer;
}

.section-row .twisty:hover {
    background: var(--p-content-hover-background);
}

.section-row svg {
    inline-size: 1.2rem;
    block-size: 1.2rem;
    fill: none;
    stroke: currentcolor;
    stroke-width: 1.8;
}

.section-row .summary {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 1rem;
    min-inline-size: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-text-color);
    font: inherit;
    text-align: start;
    cursor: pointer;
}

.section-row .summary .name {
    font-weight: 600;
}

.section-row .summary .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.section-row .summary .hidden-tag {
    padding: 0.1rem 0.6rem;
    border-radius: 10rem;
    background: var(--iiif-tag-secondary-background);
    color: var(--iiif-tag-secondary-color);
    font-size: 1.1rem;
    font-weight: 600;
}

.section-row .summary .spacer {
    flex: 1;
}

.section-row .summary .thumbnails {
    display: flex;
    gap: 0.3rem;
}

.section-row .summary .thumbnails img {
    inline-size: 1.8rem;
    block-size: 2.2rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.2rem;
    background: var(--p-content-hover-background);
    object-fit: cover;
}

.section-row .summary .chevron {
    flex: none;
    color: var(--p-text-muted-color);
    stroke-width: 1.6;
}

.section-row .details {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    padding: 1.4rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
    border-end-start-radius: 0.4rem;
    border-end-end-radius: 0.4rem;
    background: var(--p-content-background);
}
</style>
