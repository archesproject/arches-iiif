<script setup lang="ts">
import { nextTick, ref } from "vue";
import { useGettext } from "vue3-gettext";

import LinkDialog from "@/arches_iiif/ServicePage/components/LinkDialog.vue";

import { insertLink, toggleTag } from "@/arches_iiif/utils/summary-html.ts";

import type { LinkAppliedEvent } from "@/arches_iiif/ServicePage/components/LinkDialog.vue";
import type { FormatTag, TextEdit } from "@/arches_iiif/utils/summary-html.ts";

const EDITED_EVENT = "edited" as const;

export interface SummaryEditedEvent {
    text: string;
}

interface Selection {
    start: number;
    end: number;
}

// The summary's B / I / a tools. They format the text selected in the
// summary's field (found by its id) with the HTML IIIF allows.
const props = defineProps<{
    controlId: string;
    text: string;
    disabled: boolean;
}>();

const emit = defineEmits<{
    (event: typeof EDITED_EVENT, payload: SummaryEditedEvent): void;
}>();

const { $gettext } = useGettext();

const isLinkDialogOpen = ref(false);
// Where the link goes: the selection when the link tool was clicked.
const linkSelection = ref<Selection>({ start: 0, end: 0 });

function field(): HTMLInputElement | HTMLTextAreaElement | null {
    return document.getElementById(props.controlId) as
        HTMLInputElement | HTMLTextAreaElement | null;
}

function selection(): Selection {
    const element = field();
    const length = props.text.length;
    return {
        start: element?.selectionStart ?? length,
        end: element?.selectionEnd ?? length,
    };
}

async function applyEdit(edit: TextEdit): Promise<void> {
    emit(EDITED_EVENT, { text: edit.text });
    await nextTick();
    const element = field();
    element?.focus();
    element?.setSelectionRange(edit.start, edit.end);
}

function format(tag: FormatTag): void {
    const { start, end } = selection();
    void applyEdit(toggleTag(props.text, start, end, tag));
}

function openLinkDialog(): void {
    linkSelection.value = selection();
    isLinkDialogOpen.value = true;
}

function addLink(link: LinkAppliedEvent): void {
    const { start, end } = linkSelection.value;
    void applyEdit(insertLink(props.text, start, end, link.address, link.text));
}
</script>

<template>
    <span
        class="summary-tools"
        role="group"
        :aria-label="$gettext('Formatting')"
    >
        <button
            class="bold"
            type="button"
            :disabled="props.disabled"
            :aria-label="$gettext('Bold')"
            :title="$gettext('Bold')"
            @click="format('b')"
        >
            <span aria-hidden="true">B</span>
        </button>
        <button
            class="italic"
            type="button"
            :disabled="props.disabled"
            :aria-label="$gettext('Italic')"
            :title="$gettext('Italic')"
            @click="format('i')"
        >
            <span aria-hidden="true">I</span>
        </button>
        <button
            class="link-format"
            type="button"
            :disabled="props.disabled"
            :aria-label="$gettext('Link')"
            :title="$gettext('Link')"
            @click="openLinkDialog"
        >
            <span aria-hidden="true">a</span>
        </button>
        <LinkDialog
            v-model:visible="isLinkDialogOpen"
            :selected-text="
                props.text.slice(linkSelection.start, linkSelection.end)
            "
            @applied="addLink"
        />
    </span>
</template>

<style scoped>
.summary-tools {
    display: inline-flex;
    gap: 0.2rem;
}

.summary-tools button {
    inline-size: 2.2rem;
    block-size: 2rem;
    padding: 0;
    border: 0;
    border-radius: 0.3rem;
    background: none;
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
    cursor: pointer;
}

.summary-tools button:hover:not(:disabled) {
    background: var(--p-content-hover-background);
    color: var(--p-text-color);
}

.summary-tools button:disabled {
    cursor: default;
}

.summary-tools .bold {
    font-weight: 700;
}

.summary-tools .italic {
    font-style: italic;
}

.summary-tools .link-format {
    text-decoration: underline;
}
</style>
