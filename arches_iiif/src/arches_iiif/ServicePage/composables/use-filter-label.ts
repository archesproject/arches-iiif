import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { ComputedRef, Ref } from "vue";

import type {
    ImageFilters,
    MetadataField,
} from "@/arches_iiif/ServicePage/types.ts";
import type { Section } from "@/arches_iiif/types.ts";

const FILTER_JOINER = " · ";

// Names the filter set on the Images tab, such as "Missing: Label", for the
// Images tab's results bar and the Viewer's strip. A search isn't named: it
// shows in its own box on the Images tab.
export function useFilterLabel(
    filters: ImageFilters,
    fields: Ref<MetadataField[]>,
    sections: Ref<Section[]>,
): ComputedRef<string> {
    const { $gettext, interpolate, current } = useGettext();

    return computed((): string => {
        const parts: string[] = [];
        if (filters.onlyIds !== null) {
            parts.push(
                filters.onlyReason === "not-responding"
                    ? $gettext("Not responding")
                    : $gettext("Just added"),
            );
        }
        const field = fields.value.find(
            (candidate) => candidate.key === filters.missingKey,
        );
        if (field) {
            parts.push(
                interpolate($gettext("Missing: %{field}"), {
                    field: field.label,
                }),
            );
        }
        const section = sections.value.find(
            (candidate) => candidate.id === filters.sectionId,
        );
        if (section) {
            parts.push(
                interpolate($gettext("Section: %{section}"), {
                    section:
                        textIn(section.label, current) ||
                        $gettext("Untitled section"),
                }),
            );
        }
        if (filters.outsideSections) {
            parts.push($gettext("Not in a section"));
        }
        return parts.join(FILTER_JOINER);
    });
}
