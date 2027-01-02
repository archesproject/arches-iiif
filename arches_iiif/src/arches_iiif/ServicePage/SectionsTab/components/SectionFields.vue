<script setup lang="ts">
import { computed, ref } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import InputText from "openvue/inputtext";

import type { SectionFieldRow } from "@/arches_iiif/ServicePage/SectionsTab/types.ts";

const VALUE_CHANGED_EVENT = "value-changed" as const;
const FIELD_ADDED_EVENT = "field-added" as const;

interface ValueChangedEvent {
    fieldId: string;
    // Blank removes the value.
    value: string;
}

interface FieldAddedEvent {
    label: string;
    value: string;
}

// A section's Other fields (IIIF metadata on its range). The fields are
// shared by every section of the service, so a row shows the field's name,
// not an input; a new row names a field, picking an existing one or
// creating it.
const props = defineProps<{
    sectionId: string;
    rows: SectionFieldRow[];
    // The service's other section fields, to suggest for a new row.
    suggestions: string[];
    isSaving: boolean;
    // A partner's section: its fields are shown, not edited.
    readOnly: boolean;
}>();

const emit = defineEmits<{
    (event: typeof VALUE_CHANGED_EVENT, payload: ValueChangedEvent): void;
    (event: typeof FIELD_ADDED_EVENT, payload: FieldAddedEvent): void;
}>();

const { $gettext, interpolate } = useGettext();

const isAdding = ref(false);
const newLabel = ref("");
const newValue = ref("");

const canAdd = computed(
    (): boolean =>
        newLabel.value.trim() !== "" &&
        newValue.value.trim() !== "" &&
        !props.isSaving,
);

const suggestionsId = computed(() => `section-field-names-${props.sectionId}`);

function changeValue(fieldId: string, event: Event): void {
    emit(VALUE_CHANGED_EVENT, {
        fieldId,
        value: (event.target as HTMLInputElement).value,
    });
}

function startAdding(): void {
    newLabel.value = "";
    newValue.value = "";
    isAdding.value = true;
}

function add(): void {
    emit(FIELD_ADDED_EVENT, {
        label: newLabel.value.trim(),
        value: newValue.value.trim(),
    });
    isAdding.value = false;
}
</script>

<template>
    <div class="section-fields">
        <div class="heading-line">
            <strong>{{ $gettext("Other fields for this section") }}</strong>
            <span class="muted">
                {{ $gettext("IIIF “metadata” on the range") }}
            </span>
        </div>
        <span
            v-if="props.rows.length === 0 && !isAdding"
            class="muted none"
        >
            {{
                $gettext(
                    "None. Viewers show these when someone opens the section, e.g. its dates.",
                )
            }}
        </span>
        <div
            v-for="row in props.rows"
            :key="row.fieldId"
            class="field-row"
        >
            <label
                class="field-name"
                :for="`section-field-${props.sectionId}-${row.fieldId}`"
            >
                {{ row.label }}
            </label>
            <InputText
                :id="`section-field-${props.sectionId}-${row.fieldId}`"
                :class="{ 'read-only': props.readOnly }"
                :model-value="row.value"
                :disabled="props.isSaving"
                :readonly="props.readOnly"
                @change="changeValue(row.fieldId, $event)"
            />
            <button
                v-if="!props.readOnly"
                class="remove-field"
                type="button"
                :aria-label="
                    interpolate($gettext('Remove %{field}'), {
                        field: row.label,
                    })
                "
                :disabled="props.isSaving"
                @click="
                    emit(VALUE_CHANGED_EVENT, {
                        fieldId: row.fieldId,
                        value: '',
                    })
                "
            >
                <span aria-hidden="true">×</span>
            </button>
        </div>
        <form
            v-if="isAdding"
            class="field-row new-field"
            @submit.prevent="add"
        >
            <InputText
                v-model="newLabel"
                class="field-name-input"
                :placeholder="$gettext('Field name')"
                :aria-label="$gettext('Field name')"
                :list="suggestionsId"
            />
            <datalist :id="suggestionsId">
                <option
                    v-for="suggestion in props.suggestions"
                    :key="suggestion"
                    :value="suggestion"
                />
            </datalist>
            <InputText
                v-model="newValue"
                :placeholder="$gettext('Value')"
                :aria-label="$gettext('Value')"
            />
            <span class="new-actions">
                <Button
                    type="submit"
                    size="small"
                    :label="$gettext('Add')"
                    :disabled="!canAdd"
                />
                <Button
                    size="small"
                    variant="text"
                    :label="$gettext('Cancel')"
                    @click="isAdding = false"
                />
            </span>
        </form>
        <button
            v-else-if="!props.readOnly"
            class="add-field"
            type="button"
            :disabled="props.isSaving"
            @click="startAdding"
        >
            {{ $gettext("+ Add field") }}
        </button>
    </div>
</template>

<style scoped>
.section-fields {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.6rem;
    padding-block-start: 1.2rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
}

.section-fields .heading-line {
    display: flex;
    align-items: baseline;
    gap: 0.8rem;
    align-self: stretch;
}

.section-fields .heading-line strong {
    flex: 1;
    font-size: 1.3rem;
}

.section-fields .muted {
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
}

.section-fields .none {
    font-size: 1.2rem;
}

.section-fields .field-row {
    display: grid;
    grid-template-columns: 18rem minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.6rem;
    align-self: stretch;
}

.section-fields .field-name {
    font-weight: 600;
}

.section-fields .field-name-input {
    font-weight: 600;
}

.section-fields .remove-field {
    inline-size: 2.8rem;
    block-size: 2.8rem;
    padding: 0;
    border: 0;
    border-radius: 0.4rem;
    background: none;
    color: var(--p-text-muted-color);
    font: inherit;
    font-size: 1.6rem;
    cursor: pointer;
}

.section-fields .remove-field:hover:not(:disabled) {
    background: var(--p-content-hover-background);
}

.section-fields .new-actions {
    display: flex;
    gap: 0.4rem;
}

.section-fields .add-field {
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-primary-color);
    font: inherit;
    font-size: 1.2rem;
    text-decoration: underline;
    cursor: pointer;
}

/* Read-only text looks disabled, as on the image panels, but can still be
   selected and copied. */
.section-fields .read-only {
    background: var(--p-inputtext-disabled-background);
    color: var(--p-inputtext-disabled-color);
}
</style>
