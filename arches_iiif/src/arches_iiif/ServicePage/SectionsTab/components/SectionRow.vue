<script setup lang="ts">
import { useGettext } from "vue3-gettext";

const PICKED_EVENT = "picked" as const;
const CHILDREN_TOGGLED_EVENT = "children-toggled" as const;
const INDENTED_EVENT = "indented" as const;
const OUTDENTED_EVENT = "outdented" as const;
const ADDED_AFTER_EVENT = "added-after" as const;
const ADDED_INSIDE_EVENT = "added-inside" as const;
const REVIEWED_EVENT = "reviewed" as const;
// The twisty's arrow: pointing right when the sections inside are hidden.
const TWISTY_CLOSED = "M4.5 3l3 3-3 3";
const TWISTY_OPEN = "M3 4.5l3 3 3-3";

// One section in the outline: a twisty that shows or hides the sections
// inside it, and its name, which selects it for the panel beside the
// outline. The selected, editable one has links under its name to move it
// in or out a level and to add a section next to it or inside it.
const props = defineProps<{
    label: string;
    rangeText: string;
    // How many sections inside are hidden; 0 when they show.
    hiddenCount: number;
    hasChildren: boolean;
    areChildrenHidden: boolean;
    isSelected: boolean;
    canEdit: boolean;
    canIndent: boolean;
    canOutdent: boolean;
    // Why, or what it would do.
    indentTitle: string;
    outdentTitle: string;
    isSaving: boolean;
    // What it held before images were moved, while it is pointed out as
    // changed by the move; empty otherwise.
    movedNote: string;
}>();

const emit = defineEmits<{
    (event: typeof PICKED_EVENT): void;
    (event: typeof CHILDREN_TOGGLED_EVENT): void;
    (event: typeof INDENTED_EVENT): void;
    (event: typeof OUTDENTED_EVENT): void;
    (event: typeof ADDED_AFTER_EVENT): void;
    (event: typeof ADDED_INSIDE_EVENT): void;
    (event: typeof REVIEWED_EVENT): void;
}>();

const { $gettext, interpolate } = useGettext();
</script>

<template>
    <div
        class="section-row"
        :class="{
            'is-selected': props.isSelected,
            'is-moved': props.movedNote !== '',
        }"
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
                :aria-current="props.isSelected ? 'true' : undefined"
                @click="emit(PICKED_EVENT)"
            >
                <span class="name">{{ props.label }}</span>
                <span class="muted">{{ props.rangeText }}</span>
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
                <span
                    v-if="props.movedNote !== ''"
                    class="moved-tag"
                >
                    {{ $gettext("Images changed") }}
                </span>
            </button>
        </div>
        <p
            v-if="props.movedNote !== ''"
            class="moved-note"
        >
            <span>{{ props.movedNote }}</span>
            <button
                class="reviewed"
                type="button"
                :aria-label="
                    interpolate($gettext('Mark %{section} as reviewed'), {
                        section: props.label,
                    })
                "
                @click="emit(REVIEWED_EVENT)"
            >
                {{ $gettext("Reviewed") }}
            </button>
        </p>
        <div
            v-if="props.isSelected && props.canEdit"
            class="row-actions"
            role="toolbar"
            :aria-label="
                interpolate($gettext('Change %{section}'), {
                    section: props.label,
                })
            "
        >
            <button
                class="outdent-action"
                type="button"
                :title="props.outdentTitle"
                :disabled="!props.canOutdent || props.isSaving"
                @click="emit(OUTDENTED_EVENT)"
            >
                {{ $gettext("Outdent") }}
            </button>
            <button
                class="indent-action"
                type="button"
                :title="props.indentTitle"
                :disabled="!props.canIndent || props.isSaving"
                @click="emit(INDENTED_EVENT)"
            >
                {{ $gettext("Indent") }}
            </button>
            <button
                class="add-after"
                type="button"
                :disabled="props.isSaving"
                @click="emit(ADDED_AFTER_EVENT)"
            >
                {{ $gettext("+ Section after") }}
            </button>
            <button
                class="add-inside"
                type="button"
                :disabled="props.isSaving"
                @click="emit(ADDED_INSIDE_EVENT)"
            >
                {{ $gettext("+ Inner section") }}
            </button>
        </div>
    </div>
</template>

<style scoped>
.section-row {
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.section-row:hover {
    background: var(--p-content-hover-background);
}

.section-row.is-selected {
    border-color: var(--p-primary-color);
    background: var(--p-highlight-background);
}

/* Its images changed when images were moved: worth a look, not wrong. */
.section-row.is-moved {
    border-inline-start: 0.4rem solid var(--iiif-tag-warn-color);
}

.section-row.is-moved:not(.is-selected) {
    background: var(--iiif-tag-warn-background);
}

.section-row .summary-line {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.6rem 0.8rem;
}

/* Under the name, past the twisty's space. */
.section-row .row-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1.4rem;
    padding: 0 0.8rem 0.8rem 3.6rem;
}

.section-row .row-actions button {
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-primary-color);
    font: inherit;
    font-size: 1.2rem;
    font-weight: 600;
    cursor: pointer;
}

.section-row .row-actions button:hover:not(:disabled) {
    text-decoration: underline;
}

.section-row .row-actions button:disabled {
    color: var(--p-text-muted-color);
    cursor: default;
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
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.2rem 0.8rem;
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

.section-row .summary .moved-tag {
    padding: 0.1rem 0.6rem;
    border-radius: 10rem;
    background: var(--p-content-background);
    color: var(--iiif-tag-warn-color);
    font-size: 1.1rem;
    font-weight: 600;
}

/* Under the name, past the twisty's space. */
.section-row .moved-note {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.2rem 1.2rem;
    margin: 0;
    padding: 0 0.8rem 0.6rem 3.6rem;
    color: var(--p-text-color);
    font-size: 1.2rem;
}

.section-row .moved-note .reviewed {
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-primary-color);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
}

.section-row .moved-note .reviewed:hover {
    text-decoration: underline;
}

.section-row .summary .hidden-tag {
    padding: 0.1rem 0.6rem;
    border-radius: 10rem;
    background: var(--iiif-tag-secondary-background);
    color: var(--iiif-tag-secondary-color);
    font-size: 1.1rem;
    font-weight: 600;
}
</style>
