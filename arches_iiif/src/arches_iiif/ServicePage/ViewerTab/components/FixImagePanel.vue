<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import EditingLanguage from "@/arches_iiif/ServicePage/components/EditingLanguage.vue";
import ImageFieldsForm from "@/arches_iiif/ServicePage/components/ImageFieldsForm.vue";
import ImageHeading from "@/arches_iiif/ServicePage/components/ImageHeading.vue";

import { useImageDraft } from "@/arches_iiif/ServicePage/composables/use-image-draft.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { OtherField } from "@/arches_iiif/ServicePage/types.ts";
import type { LanguageMap, ServiceImage } from "@/arches_iiif/types.ts";

const IMAGE_SAVED_EVENT = "image-saved" as const;
const FIELD_VALUE_SAVED_EVENT = "field-value-saved" as const;
const DRAFT_SAVED_EVENT = "draft-saved" as const;
const NEXT_REQUESTED_EVENT = "next-requested" as const;
const COVER_CHOSEN_EVENT = "cover-chosen" as const;
const START_CHOSEN_EVENT = "start-chosen" as const;
const FORM_ID = "fix-image";

interface ImageSavedEvent {
    image: ServiceImage;
}

interface FieldValueSavedEvent {
    imageId: string;
    fieldId: string;
    value: LanguageMap;
}

interface DraftSavedEvent {
    position: number;
}

interface NextRequestedEvent {
    position: number;
}

interface ImageChosenEvent {
    imageId: string;
}

// Fixes the image on screen in a larger service, then moves on: the panel
// for stepping through a service filling in what is missing. The parent
// keys it by image, and keeps its messages, which outlive it.
const props = defineProps<{
    serviceId: string;
    image: ServiceImage;
    total: number;
    otherFields: OtherField[];
    values: Map<string, LanguageMap> | undefined;
    // Where the image is, such as "in section “Vol. 1”".
    where: string;
    // Where "Save and next" goes: the image itself when it is the last
    // the filter leaves, so the parent can say the filter emptied.
    nextPosition: number;
    nextLabel: string;
    // What was just done, such as "Saved #14."
    message: string;
    tip: string;
    // The image is the service's cover (IIIF thumbnail), or where it opens
    // (IIIF start).
    isCover: boolean;
    isStart: boolean;
    // The service is saving one of those choices.
    isServiceSaving: boolean;
    // The service is paged, so the image has a place in its two-page view.
    showsPageMode: boolean;
}>();

const emit = defineEmits<{
    (event: typeof IMAGE_SAVED_EVENT, payload: ImageSavedEvent): void;
    (
        event: typeof FIELD_VALUE_SAVED_EVENT,
        payload: FieldValueSavedEvent,
    ): void;
    (event: typeof DRAFT_SAVED_EVENT, payload: DraftSavedEvent): void;
    (event: typeof NEXT_REQUESTED_EVENT, payload: NextRequestedEvent): void;
    (event: typeof COVER_CHOSEN_EVENT, payload: ImageChosenEvent): void;
    (event: typeof START_CHOSEN_EVENT, payload: ImageChosenEvent): void;
}>();

const { $gettext, interpolate, current } = useGettext();
const {
    draft,
    languages,
    hints,
    languageValues,
    isSaving,
    isChanged,
    canSave,
    updateDraft,
    discard,
    save,
} = useImageDraft(props, {
    onImageSaved: (image) => emit(IMAGE_SAVED_EVENT, { image }),
    onFieldValueSaved: (imageId, fieldId, value) =>
        emit(FIELD_VALUE_SAVED_EVENT, { imageId, fieldId, value }),
});

const name = computed(
    (): string => textIn(props.image.label, current) || props.image.file_name,
);

const details = computed((): string =>
    interpolate($gettext("%{file} · %{where}"), {
        file: props.image.file_name,
        where: props.where,
    }),
);

async function saveDraft(): Promise<boolean> {
    const saved = await save();
    if (saved) {
        emit(DRAFT_SAVED_EVENT, { position: props.image.position });
    }
    return saved;
}

// Where to go is settled first: saving can take the image out of a
// "missing" filter, and with it the list the arrows step through.
async function saveAndNext(): Promise<void> {
    const next = props.nextPosition;
    if (isChanged.value && !(await saveDraft())) {
        return;
    }
    emit(NEXT_REQUESTED_EVENT, { position: next });
}
</script>

<template>
    <section
        class="fix-image-panel"
        :aria-label="$gettext('Edit image')"
    >
        <ImageHeading
            :name="name"
            :position="props.image.position"
            :total="props.total"
            :details="details"
        />
        <EditingLanguage
            :values="languageValues"
            :can-add="true"
        />
        <ImageFieldsForm
            :draft="draft"
            :id-prefix="FORM_ID"
            :other-fields="props.otherFields"
            :languages="languages"
            :hints="hints"
            :shows-page-mode="props.showsPageMode"
            @update:draft="updateDraft"
        />
        <div class="actions">
            <Button
                variant="outlined"
                :label="$gettext('Save')"
                :disabled="!canSave"
                @click="saveDraft"
            />
            <Button
                :label="props.nextLabel"
                :disabled="isSaving || (isChanged && !canSave)"
                :loading="isSaving"
                @click="saveAndNext"
            />
            <Button
                class="cancel"
                severity="secondary"
                variant="outlined"
                :label="$gettext('Cancel')"
                :disabled="!isChanged || isSaving"
                @click="discard"
            />
        </div>
        <div class="service-links">
            <button
                type="button"
                :disabled="props.isCover || props.isServiceSaving"
                @click="emit(COVER_CHOSEN_EVENT, { imageId: props.image.id })"
            >
                {{
                    props.isCover
                        ? $gettext("Cover image ✓")
                        : $gettext("Use as cover image")
                }}
            </button>
            <button
                type="button"
                :disabled="props.isStart || props.isServiceSaving"
                @click="emit(START_CHOSEN_EVENT, { imageId: props.image.id })"
            >
                {{
                    props.isStart
                        ? $gettext("Service opens here ✓")
                        : $gettext("Open the service here")
                }}
            </button>
        </div>
        <p
            class="message"
            aria-live="polite"
        >
            {{ props.message }}
        </p>
        <p class="tip">{{ props.tip }}</p>
    </section>
</template>

<style scoped>
.fix-image-panel {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
}

.fix-image-panel .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.8rem;
}

.fix-image-panel .service-links {
    display: flex;
    flex-wrap: wrap;
    gap: 1.2rem;
    font-size: 1.2rem;
}

.fix-image-panel .service-links button {
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-primary-color);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
}

/* A choice already made reads as a plain statement. */
.fix-image-panel .service-links button:disabled {
    color: var(--p-text-muted-color);
    text-decoration: none;
    cursor: default;
}

.fix-image-panel .message {
    min-block-size: 1.6rem;
    color: var(--iiif-live-color);
    font-size: 1.2rem;
}

.fix-image-panel .tip {
    padding-block-start: 1rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}
</style>
