import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { ComputedRef, Ref } from "vue";

import type { MetadataField } from "@/arches_iiif/ServicePage/ImagesTab/types.ts";
import type {
    FieldDefinition,
    LanguageMap,
    ServiceImage,
} from "@/arches_iiif/types.ts";

function isEmptyMap(value: Record<string, string[]>): boolean {
    return Object.values(value).every((strings) =>
        strings.every((text) => !text.trim()),
    );
}

// The fields every image should have: label, summary, date and rights,
// then the service's Other fields for images.
export function useMetadataFields(
    imageFields: Ref<FieldDefinition[]>,
    fieldValues: Ref<Map<string, Map<string, LanguageMap>>>,
): ComputedRef<MetadataField[]> {
    const { $gettext, interpolate, current } = useGettext();

    return computed((): MetadataField[] => [
        {
            key: "label",
            label: $gettext("Label"),
            missingBadge: $gettext("No label"),
            isMissing: (image: ServiceImage) => isEmptyMap(image.label),
        },
        {
            key: "summary",
            label: $gettext("Summary"),
            missingBadge: $gettext("No summary"),
            isMissing: (image: ServiceImage) => isEmptyMap(image.summary),
        },
        {
            key: "date",
            label: $gettext("Date"),
            missingBadge: $gettext("No date"),
            isMissing: (image: ServiceImage) => !image.nav_date,
        },
        {
            key: "rights",
            label: $gettext("Rights"),
            missingBadge: $gettext("No rights"),
            isMissing: (image: ServiceImage) => !image.rights,
        },
        ...imageFields.value.map((field): MetadataField => {
            const label =
                textIn(field.label, current) || $gettext("Untitled field");
            return {
                key: `field:${field.id}`,
                label,
                missingBadge: interpolate($gettext("No %{field}"), {
                    field: label,
                }),
                isMissing: (image: ServiceImage) =>
                    !fieldValues.value.get(image.id)?.has(field.id),
            };
        }),
    ]);
}
