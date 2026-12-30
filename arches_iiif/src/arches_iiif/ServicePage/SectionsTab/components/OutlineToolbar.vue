<script setup lang="ts">
import { useGettext } from "vue3-gettext";

const INDENTED_EVENT = "indented" as const;
const OUTDENTED_EVENT = "outdented" as const;
const ADDED_AFTER_EVENT = "added-after" as const;
const ADDED_INSIDE_EVENT = "added-inside" as const;
const DELETE_REQUESTED_EVENT = "delete-requested" as const;

// What can be done to the selected section: move it in or out a level, add
// a section next to it or inside it, or delete it.
const props = defineProps<{
    // Such as "Vol. 4 › Index".
    path: string;
    canIndent: boolean;
    canOutdent: boolean;
    // Why, or what it would do.
    indentTitle: string;
    outdentTitle: string;
    isSaving: boolean;
}>();

const emit = defineEmits<{
    (event: typeof INDENTED_EVENT): void;
    (event: typeof OUTDENTED_EVENT): void;
    (event: typeof ADDED_AFTER_EVENT): void;
    (event: typeof ADDED_INSIDE_EVENT): void;
    (event: typeof DELETE_REQUESTED_EVENT): void;
}>();

const { $gettext } = useGettext();
</script>

<template>
    <div
        class="outline-toolbar"
        role="toolbar"
        :aria-label="$gettext('Selected section')"
    >
        <span class="selected-path">
            <span class="muted">{{ $gettext("Selected:") }}</span>
            <strong>{{ props.path }}</strong>
        </span>
        <button
            class="action outdent-action"
            type="button"
            :title="props.outdentTitle"
            :disabled="!props.canOutdent || props.isSaving"
            @click="emit(OUTDENTED_EVENT)"
        >
            <svg
                aria-hidden="true"
                viewBox="0 0 18 18"
            >
                <path d="M3 4h12M8 9h7M3 14h12M6 7L3 9l3 2" />
            </svg>
            <span>{{ $gettext("Outdent") }}</span>
        </button>
        <button
            class="action indent-action"
            type="button"
            :title="props.indentTitle"
            :disabled="!props.canIndent || props.isSaving"
            @click="emit(INDENTED_EVENT)"
        >
            <svg
                aria-hidden="true"
                viewBox="0 0 18 18"
            >
                <path d="M3 4h12M8 9h7M3 14h12M3 7l3 2-3 2" />
            </svg>
            <span>{{ $gettext("Indent") }}</span>
        </button>
        <span
            class="separator"
            aria-hidden="true"
        />
        <button
            class="action add-after"
            type="button"
            :disabled="props.isSaving"
            @click="emit(ADDED_AFTER_EVENT)"
        >
            <span>{{ $gettext("+ Section after") }}</span>
        </button>
        <button
            class="action add-inside"
            type="button"
            :disabled="props.isSaving"
            @click="emit(ADDED_INSIDE_EVENT)"
        >
            <span>{{ $gettext("+ Smaller section inside") }}</span>
        </button>
        <button
            class="action delete"
            type="button"
            :disabled="props.isSaving"
            @click="emit(DELETE_REQUESTED_EVENT)"
        >
            <span>{{ $gettext("Delete…") }}</span>
        </button>
    </div>
</template>

<style scoped>
.outline-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    padding: 0.6rem 0.8rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.4rem;
    background: var(--p-content-hover-background);
    font-size: 1.2rem;
}

.outline-toolbar .selected-path {
    display: flex;
    flex: 1 1 22rem;
    gap: 0.4rem;
    min-inline-size: 0;
}

.outline-toolbar .muted {
    color: var(--p-text-muted-color);
}

.outline-toolbar .action {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
    block-size: 2.8rem;
    padding: 0 1.2rem;
    border: 0.1rem solid var(--p-button-outlined-primary-border-color);
    border-radius: 0.2rem;
    background: transparent;
    color: var(--p-primary-color);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
}

.outline-toolbar .action:hover:not(:disabled) {
    background: var(--p-button-outlined-primary-hover-background);
}

.outline-toolbar .action:disabled {
    cursor: default;
    opacity: 0.45;
}

.outline-toolbar .action.delete {
    color: var(--p-red-700);
}

.outline-toolbar svg {
    inline-size: 1.4rem;
    block-size: 1.4rem;
    fill: none;
    stroke: currentcolor;
    stroke-width: 1.7;
}

.outline-toolbar .separator {
    inline-size: 0.1rem;
    block-size: 2rem;
    background: var(--p-content-border-color);
}
</style>
