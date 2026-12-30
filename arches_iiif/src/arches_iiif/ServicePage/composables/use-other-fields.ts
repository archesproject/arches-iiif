import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { ComputedRef, Ref } from "vue";

import type { OtherField } from "@/arches_iiif/ServicePage/types.ts";
import type { FieldDefinition } from "@/arches_iiif/types.ts";

// The Other fields set up for a service's images, named in the language
// Arches shows, for the image panels' forms.
export function useOtherFields(
    imageFields: Ref<FieldDefinition[]>,
): ComputedRef<OtherField[]> {
    const { $gettext, current } = useGettext();
    return computed((): OtherField[] =>
        imageFields.value.map((field) => ({
            id: field.id,
            label: textIn(field.label, current) || $gettext("Untitled field"),
        })),
    );
}
