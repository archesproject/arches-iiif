import { ref } from "vue";
import { useGettext } from "vue3-gettext";

import { useToast } from "openvue/usetoast";

import { createField, setFieldValue } from "@/arches_iiif/api.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";
import { textIn, withEditedText } from "@/arches_iiif/utils/language-map.ts";

import type { Ref } from "vue";

import type { FieldDefinition, LanguageMap } from "@/arches_iiif/types.ts";

const TOAST_LIFE_MS = 6000;

export interface SectionFields {
    isSaving: Ref<boolean>;
    // Sets a section's value for a field, in the language shown. Blank
    // removes it.
    setValue: (
        sectionId: string,
        fieldId: string,
        text: string,
    ) => Promise<void>;
    // Gives a section a value for the field of that name, setting the field
    // up for the service's sections first if it is new.
    addValue: (sectionId: string, label: string, text: string) => Promise<void>;
}

// Saves sections' Other fields, and shows what was saved. A failure is
// shown as a toast.
export function useSectionFields(
    serviceId: Ref<string>,
    fields: Ref<FieldDefinition[]>,
    values: Ref<Map<string, Map<string, LanguageMap>>>,
    applyValue: (
        sectionId: string,
        fieldId: string,
        value: LanguageMap,
    ) => void,
): SectionFields {
    const { $gettext, current } = useGettext();
    const { editingLanguage } = useService();
    const toast = useToast();

    const isSaving = ref(false);

    function showFailure(caught: unknown): void {
        toast.add({
            severity: "error",
            summary: $gettext("The field wasn't saved"),
            detail: caught instanceof Error ? caught.message : String(caught),
            life: TOAST_LIFE_MS,
        });
    }

    async function save(
        sectionId: string,
        fieldId: string,
        text: string,
    ): Promise<void> {
        const existing = values.value.get(sectionId)?.get(fieldId) ?? {};
        const value = withEditedText(existing, editingLanguage.value, text);
        await setFieldValue(serviceId.value, fieldId, value, {
            section: sectionId,
        });
        applyValue(sectionId, fieldId, value);
    }

    async function setValue(
        sectionId: string,
        fieldId: string,
        text: string,
    ): Promise<void> {
        isSaving.value = true;
        try {
            await save(sectionId, fieldId, text);
        } catch (caught) {
            showFailure(caught);
        } finally {
            isSaving.value = false;
        }
    }

    async function addValue(
        sectionId: string,
        label: string,
        text: string,
    ): Promise<void> {
        isSaving.value = true;
        try {
            const name = label.toLocaleLowerCase();
            let field = fields.value.find(
                (each) =>
                    textIn(each.label, current).toLocaleLowerCase() === name,
            );
            if (!field) {
                field = await createField(serviceId.value, "section", {
                    [editingLanguage.value]: [label],
                });
                fields.value = [...fields.value, field];
            }
            await save(sectionId, field.id, text);
        } catch (caught) {
            showFailure(caught);
        } finally {
            isSaving.value = false;
        }
    }

    return { isSaving, setValue, addValue };
}
