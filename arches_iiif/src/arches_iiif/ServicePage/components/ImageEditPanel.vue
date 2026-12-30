<script setup lang="ts">
import { computed, ref } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";
import EditingLanguage from "@/arches_iiif/ServicePage/components/EditingLanguage.vue";
import ImageFieldsForm from "@/arches_iiif/ServicePage/components/ImageFieldsForm.vue";
import ImageHeading from "@/arches_iiif/ServicePage/components/ImageHeading.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { useImageDraft } from "@/arches_iiif/ServicePage/composables/use-image-draft.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type {
    ImageDraft,
    OtherField,
} from "@/arches_iiif/ServicePage/types.ts";
import type { LanguageMap, ServiceImage } from "@/arches_iiif/types.ts";

const IMAGE_SAVED_EVENT = "image-saved" as const;
const FIELD_VALUE_SAVED_EVENT = "field-value-saved" as const;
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
const props = withDefaults(
    defineProps<{
        serviceId: string;
        image: ServiceImage;
        total: number;
        otherFields: OtherField[];
        // The image's Other field values by field id.
        values: Map<string, LanguageMap> | undefined;
        // The service is paged, so the image has a place in its two-page
        // view.
        showsPageMode: boolean;
        // The image comes from a partner's manifest: its fields show but
        // can't be changed.
        readOnly?: boolean;
    }>(),
    { readOnly: false },
);

const emit = defineEmits<{
    (event: typeof IMAGE_SAVED_EVENT, payload: ImageSavedEvent): void;
    (
        event: typeof FIELD_VALUE_SAVED_EVENT,
        payload: FieldValueSavedEvent,
    ): void;
}>();

const { $gettext, interpolate, current } = useGettext();
const laterFeatures = useLaterFeatures();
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

const savedMessage = ref("");

const name = computed(
    (): string => textIn(props.image.label, current) || props.image.file_name,
);

const details = computed((): string =>
    interpolate($gettext("%{file} · %{width} × %{height}"), {
        file: props.image.file_name,
        width: props.image.width,
        height: props.image.height,
    }),
);

function edit(changed: ImageDraft): void {
    updateDraft(changed);
    savedMessage.value = "";
}

function discardChanges(): void {
    discard();
    savedMessage.value = "";
}

async function saveChanges(): Promise<void> {
    if (await save()) {
        savedMessage.value = $gettext("Saved.");
    }
}
</script>

<template>
    <section
        class="image-edit-panel"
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
            :can-add="!props.readOnly"
        />
        <ImageFieldsForm
            :draft="draft"
            :id-prefix="FORM_ID"
            :other-fields="props.otherFields"
            :languages="languages"
            :hints="hints"
            :shows-page-mode="props.showsPageMode"
            :read-only="props.readOnly"
            @update:draft="edit"
        />
        <div class="linked-resource">
            <span class="title">{{ $gettext("Linked resource") }}</span>
            <LaterFeature :message="laterFeatures.resourceLinks">
                <span class="none">{{ $gettext("None") }}</span>
            </LaterFeature>
        </div>
        <p
            v-if="props.readOnly"
            class="read-only-note"
        >
            {{
                $gettext(
                    "From the partner’s manifest, so these fields are read only. Ask the partner to change them, or make an editable copy.",
                )
            }}
        </p>
        <div
            v-else
            class="actions"
        >
            <Button
                :label="$gettext('Save')"
                :disabled="!canSave"
                :loading="isSaving"
                @click="saveChanges"
            />
            <Button
                severity="secondary"
                variant="outlined"
                :label="$gettext('Discard changes')"
                :disabled="!isChanged || isSaving"
                @click="discardChanges"
            />
        </div>
        <p
            v-if="!props.readOnly"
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

.image-edit-panel .read-only-note {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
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
