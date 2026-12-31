<script setup lang="ts">
import { useGettext } from "vue3-gettext";

const PICKED_EVENT = "picked" as const;
const CHILDREN_TOGGLED_EVENT = "children-toggled" as const;
// The twisty's arrow: pointing right when the sections inside are hidden.
const TWISTY_CLOSED = "M4.5 3l3 3-3 3";
const TWISTY_OPEN = "M3 4.5l3 3 3-3";

// One section in the outline: a twisty that shows or hides the sections
// inside it, and its name, which selects it for the panel beside the
// outline.
const props = defineProps<{
    label: string;
    rangeText: string;
    // Such as "2 smaller sections inside"; blank for none.
    note: string;
    // How many sections inside are hidden; 0 when they show.
    hiddenCount: number;
    hasChildren: boolean;
    areChildrenHidden: boolean;
    isSelected: boolean;
}>();

const emit = defineEmits<{
    (event: typeof PICKED_EVENT): void;
    (event: typeof CHILDREN_TOGGLED_EVENT): void;
}>();

const { $gettext, interpolate } = useGettext();
</script>

<template>
    <div
        class="section-row"
        :class="{ 'is-selected': props.isSelected }"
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

.section-row .summary-line {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.6rem 0.8rem;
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

.section-row .summary .hidden-tag {
    padding: 0.1rem 0.6rem;
    border-radius: 10rem;
    background: var(--iiif-tag-secondary-background);
    color: var(--iiif-tag-secondary-color);
    font-size: 1.1rem;
    font-weight: 600;
}
</style>
