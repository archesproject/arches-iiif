<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import { useToast } from "openvue/usetoast";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";
import ImageFieldsForm from "@/arches_iiif/ServicePage/ImagesTab/components/ImageFieldsForm.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import {
    draftFromImage,
    isSameDraft,
    isValidDate,
} from "@/arches_iiif/ServicePage/ImagesTab/image-drafts.ts";
import { saveImageDraft } from "@/arches_iiif/ServicePage/ImagesTab/image-edits.ts";
import {
    languageName,
    shownLanguage,
    textIn,
} from "@/arches_iiif/utils/language-map.ts";

import type {
    ImageDraft,
    OtherField,
} from "@/arches_iiif/ServicePage/ImagesTab/types.ts";
import type { LanguageMap, ServiceImage } from "@/arches_iiif/types.ts";

const IMAGE_SAVED_EVENT = "image-saved" as const;
const FIELD_VALUE_SAVED_EVENT = "field-value-saved" as const;
const TOAST_LIFE_MS = 6000;
const FORM_ID = "image-edit";

interface ImageSavedEvent {
    image: ServiceImage;
}

interface FieldValueSavedEvent {
    imageId: string;
    fieldId: string;
    value: LanguageMap;
}

// Edits one image's fields. The parent keys it by image, so a new image
// starts a new draft.
const props = defineProps<{
    serviceId: string;
    image: ServiceImage;
    total: number;
    otherFields: OtherField[];
    // The image's Other field values by field id.
    values: Map<string, LanguageMap> | undefined;
}>();

const emit = defineEmits<{
    (event: typeof IMAGE_SAVED_EVENT, payload: ImageSavedEvent): void;
    (
        event: typeof FIELD_VALUE_SAVED_EVENT,
        payload: FieldValueSavedEvent,
    ): void;
}>();

const { $gettext, interpolate, current } = useGettext();
const toast = useToast();
const laterFeatures = useLaterFeatures();

const saved = computed((): ImageDraft =>
    draftFromImage(props.image, props.values, props.otherFields, current),
);

const draft = ref<ImageDraft>(saved.value);
const isSaving = ref(false);
const savedMessage = ref("");

const name = computed(
    (): string => textIn(props.image.label, current) || props.image.file_name,
);

// The language each text field edits: the one it shows (see shownLanguage).
const languages = computed((): Record<string, string> => ({
    label: shownLanguage(props.image.label, current),
    summary: shownLanguage(props.image.summary, current),
    ...Object.fromEntries(
        props.otherFields.map((field) => [
            field.id,
            shownLanguage(props.values?.get(field.id) ?? {}, current),
        ]),
    ),
}));

const isChanged = computed(
    (): boolean => !isSameDraft(draft.value, saved.value),
);

const canSave = computed(
    (): boolean =>
        isChanged.value && isValidDate(draft.value.date) && !isSaving.value,
);

function updateDraft(changed: ImageDraft): void {
    draft.value = changed;
    savedMessage.value = "";
}

function discard(): void {
    updateDraft(saved.value);
}

async function save(): Promise<void> {
    isSaving.value = true;
    try {
        await saveImageDraft(
            props.serviceId,
            props.image,
            props.values,
            draft.value,
            current,
            {
                onImageSaved: (image) => emit(IMAGE_SAVED_EVENT, { image }),
                onFieldValueSaved: (imageId, fieldId, value) =>
                    emit(FIELD_VALUE_SAVED_EVENT, { imageId, fieldId, value }),
            },
        );
        // The parent passes the saved image back down on its next render.
        await nextTick();
        draft.value = saved.value;
        savedMessage.value = $gettext("Saved.");
    } catch (caught) {
        toast.add({
            severity: "error",
            summary: $gettext("The changes weren't all saved"),
            detail: caught instanceof Error ? caught.message : String(caught),
            life: TOAST_LIFE_MS,
        });
    } finally {
        isSaving.value = false;
    }
}
</script>

<template>
    <section
        class="image-edit-panel"
        :aria-label="$gettext('Edit image')"
    >
        <div class="title-row">
            <h2>{{ name }}</h2>
            <span class="position">
                {{
                    interpolate($gettext("#%{position} of %{total}"), {
                        position: props.image.position,
                        total: props.total,
                    })
                }}
            </span>
        </div>
        <span class="details">
            {{
                interpolate($gettext("%{file} · %{width} × %{height}"), {
                    file: props.image.file_name,
                    width: props.image.width,
                    height: props.image.height,
                })
            }}
        </span>
        <div class="languages">
            <span
                class="language"
                :title="
                    $gettext('Follows the language menu at the top of Arches')
                "
            >
                {{ languageName(current, current) }}
            </span>
            <span class="language-note">
                {{ $gettext("set by the Arches language menu") }}
            </span>
            <LaterFeature :message="laterFeatures.languages">
                <button
                    class="add-language"
                    type="button"
                    :disabled="true"
                >
                    {{ $gettext("+ Language") }}
                </button>
            </LaterFeature>
        </div>
        <ImageFieldsForm
            :draft="draft"
            :id-prefix="FORM_ID"
            :other-fields="props.otherFields"
            :languages="languages"
            @update:draft="updateDraft"
        />
        <div class="linked-resource">
            <span class="title">{{ $gettext("Linked resource") }}</span>
            <LaterFeature :message="laterFeatures.resourceLinks">
                <span class="none">{{ $gettext("None") }}</span>
            </LaterFeature>
        </div>
        <div class="actions">
            <Button
                :label="$gettext('Save')"
                :disabled="!canSave"
                :loading="isSaving"
                @click="save"
            />
            <Button
                severity="secondary"
                variant="outlined"
                :label="$gettext('Discard changes')"
                :disabled="!isChanged || isSaving"
                @click="discard"
            />
        </div>
        <p
            class="saved"
            aria-live="polite"
        >
            {{ savedMessage }}
        </p>
    </section>
</template>

<style scoped>
.image-edit-panel {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
}

.image-edit-panel .title-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.8rem;
}

.image-edit-panel h2 {
    overflow-wrap: anywhere;
    font-size: 1.5rem;
}

.image-edit-panel .position {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    white-space: nowrap;
}

.image-edit-panel .details {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.image-edit-panel .languages {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    font-size: 1.2rem;
    font-weight: 600;
}

.image-edit-panel .language-note {
    flex: 1;
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
    font-weight: 400;
}

.image-edit-panel .language,
.image-edit-panel .add-language {
    padding: 0.3rem 0.8rem;
    border: 0;
    border-radius: 10rem;
    font: inherit;
}

.image-edit-panel .language {
    background: var(--p-highlight-background);
    color: var(--p-highlight-color);
}

.image-edit-panel .add-language {
    background: transparent;
    color: var(--p-primary-color);
}

.image-edit-panel .add-language:disabled {
    opacity: 0.6;
}

.image-edit-panel .linked-resource {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

.image-edit-panel .linked-resource .title {
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.image-edit-panel .linked-resource .none {
    color: var(--p-text-muted-color);
}

.image-edit-panel .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.8rem;
}

.image-edit-panel .saved {
    min-block-size: 1.6rem;
    color: var(--iiif-live-color);
    font-size: 1.2rem;
}
</style>
