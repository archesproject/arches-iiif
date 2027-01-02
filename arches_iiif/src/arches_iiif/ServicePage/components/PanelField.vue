<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Message from "openvue/message";

// One field of the side panel's forms: its name, what it becomes in the
// manifest, a line of help, the control (default slot), a hint (a value
// such as an address, in code type) or error under it, then a note. A control with an error should point aria-describedby at
// "<controlId>-error".
const props = withDefaults(
    defineProps<{
        label: string;
        // The id of the control, for the label. The label's own id is
        // "<controlId>-label", for controls that aren't form elements.
        controlId: string;
        // The manifest property it fills, such as "navDate".
        property?: string;
        help?: string;
        // A short name for the language being edited, such as "EN", and
        // what it means.
        language?: string;
        languageTitle?: string;
        hint?: string;
        // Plain words under the control: what the field is for.
        note?: string;
        error?: string;
        missing?: boolean;
    }>(),
    {
        property: "",
        help: "",
        language: "",
        languageTitle: "",
        hint: "",
        note: "",
        error: "",
        missing: false,
    },
);

const { $gettext } = useGettext();
</script>

<template>
    <div class="panel-field">
        <span class="title-row">
            <label
                :id="`${props.controlId}-label`"
                :for="props.controlId"
            >
                {{ props.label }}
            </label>
            <span
                v-if="props.missing"
                class="missing-tag"
            >
                {{ $gettext("missing") }}
            </span>
            <slot name="tools" />
            <span class="spacer" />
            <span
                v-if="props.language"
                class="language-code"
                :title="props.languageTitle"
            >
                {{ props.language }}
            </span>
            <code
                v-if="props.property"
                class="property"
            >
                {{ props.property }}
            </code>
        </span>
        <span
            v-if="props.help"
            class="help"
        >
            {{ props.help }}
        </span>
        <slot />
        <Message
            v-if="props.error"
            :id="`${props.controlId}-error`"
            severity="error"
            variant="simple"
            size="small"
        >
            {{ props.error }}
        </Message>
        <span
            v-else-if="props.hint"
            class="hint"
        >
            {{ props.hint }}
        </span>
        <span
            v-if="props.note"
            class="note"
        >
            {{ props.note }}
        </span>
    </div>
</template>

<style scoped>
.panel-field {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.panel-field .title-row {
    display: flex;
    align-items: center;
    gap: 0.6rem;
}

.panel-field .title-row label {
    display: inline;
    margin: 0;
    font-weight: 600;
}

.panel-field .spacer {
    flex: 1;
}

.panel-field .missing-tag {
    padding: 0.1rem 0.6rem;
    border-radius: 10rem;
    background: var(--iiif-tag-warn-background);
    color: var(--iiif-tag-warn-color);
    font-size: 1rem;
}

.panel-field .property {
    padding: 0;
    background: none;
    color: var(--p-text-muted-color);
    font-size: 1rem;
    font-weight: 400;
}

.panel-field .language-code {
    padding: 0 0.4rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.2rem;
    color: var(--p-text-muted-color);
    font-size: 1rem;
    letter-spacing: 0.04em;
}

.panel-field :is(.help, .note) {
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
    font-weight: 400;
}

.panel-field .hint {
    overflow-wrap: anywhere;
    color: var(--p-text-muted-color);
    font-family: ui-monospace, Menlo, monospace;
    font-size: 1rem;
    font-weight: 400;
}
</style>
