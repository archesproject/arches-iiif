import { ref } from "vue";
import { useGettext } from "vue3-gettext";

import { useToast } from "openvue/usetoast";

import {
    createSection,
    deleteSection,
    fetchSections,
    indentSection,
    outdentSection,
    updateSection,
} from "@/arches_iiif/api.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";
import {
    ancestorsOf,
    descendantsOf,
} from "@/arches_iiif/ServicePage/SectionsTab/section-tree.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { Ref } from "vue";

import type { PositionRange } from "@/arches_iiif/ServicePage/SectionsTab/section-tree.ts";
import type {
    DeleteSectionChildren,
    LanguageMap,
    Section,
    SectionChanges,
    ServiceImage,
} from "@/arches_iiif/types.ts";

const TOAST_LIFE_MS = 6000;

type SectionEdges = Pick<Section, "first_image" | "last_image">;

export interface SectionEditing {
    isSaving: Ref<boolean>;
    // What the last change did, such as "Deleted “Index”."
    message: Ref<string>;
    // Each resolves to the new section, or null when it failed (shown as a
    // toast).
    add: (
        range: PositionRange,
        parentId: string | null,
        doneMessage: string,
    ) => Promise<Section | null>;
    indent: (section: Section) => Promise<void>;
    outdent: (section: Section) => Promise<void>;
    remove: (
        section: Section,
        children: DeleteSectionChildren,
    ) => Promise<void>;
    // Saves a section's own fields. Resolves to the error to show beside
    // them, or "" when saved.
    change: (section: Section, changes: SectionChanges) => Promise<string>;
    // The edges as image ids, for a change.
    rangeChanges: (range: PositionRange) => SectionEdges;
}

function errorText(caught: unknown): string {
    return caught instanceof Error ? caught.message : String(caught);
}

// Changes to a service's sections, each saved straight away. After each the
// tab's sections are loaded again, since one change can move several
// (indent can stretch the section above; delete can move those inside).
export function useSectionEditing(
    serviceId: Ref<string>,
    sections: Ref<Section[]>,
    images: Ref<ServiceImage[]>,
): SectionEditing {
    const { $gettext, $ngettext, interpolate, current } = useGettext();
    const toast = useToast();
    const { reload: reloadService } = useService();

    const isSaving = ref(false);
    const message = ref("");

    function nameOf(section: Section): string {
        return textIn(section.label, current) || $gettext("Untitled section");
    }

    function rangeChanges(range: PositionRange): SectionEdges {
        return {
            first_image: images.value[range.first - 1].id,
            last_image: images.value[range.last - 1].id,
        };
    }

    async function refresh(): Promise<void> {
        sections.value = await fetchSections(serviceId.value);
        // The header counts the top-level sections.
        reloadService();
    }

    // Runs a change to the tree; a failure leaves the sections as they were.
    async function save<Result>(
        work: () => Promise<Result>,
        doneMessage: (result: Result) => string,
    ): Promise<Result | null> {
        isSaving.value = true;
        try {
            const result = await work();
            await refresh();
            message.value = doneMessage(result);
            return result;
        } catch (caught) {
            toast.add({
                severity: "error",
                summary: $gettext("The sections weren't changed"),
                detail: errorText(caught),
                life: TOAST_LIFE_MS,
            });
            return null;
        } finally {
            isSaving.value = false;
        }
    }

    function add(
        range: PositionRange,
        parentId: string | null,
        doneMessage: string,
    ): Promise<Section | null> {
        const label: LanguageMap = { [current]: [$gettext("New section")] };
        return save(
            () =>
                createSection(serviceId.value, {
                    ...rangeChanges(range),
                    parent: parentId,
                    label,
                }),
            () => doneMessage,
        );
    }

    async function indent(section: Section): Promise<void> {
        await save(
            () => indentSection(serviceId.value, section.id),
            (result) => {
                // The section it went into, as it is now.
                const parent = sections.value.find(
                    (each) => each.id === result.section.parent,
                ) as Section;
                const values = {
                    section: nameOf(section),
                    parent: nameOf(parent),
                    last: parent.last_position,
                };
                return result.parent_grew
                    ? interpolate(
                          $gettext(
                              "“%{section}” is now inside “%{parent}”, which now runs to image %{last} to hold it.",
                          ),
                          values,
                      )
                    : interpolate(
                          $gettext("“%{section}” is now inside “%{parent}”."),
                          values,
                      );
            },
        );
    }

    async function outdent(section: Section): Promise<void> {
        const ancestors = ancestorsOf(sections.value, section);
        // Outdent is offered only inside another section.
        const grandparent = ancestors.at(-2);
        await save(
            () => outdentSection(serviceId.value, section.id),
            () =>
                grandparent
                    ? interpolate(
                          $gettext(
                              "“%{section}” moved up a level, into “%{parent}”.",
                          ),
                          {
                              section: nameOf(section),
                              parent: nameOf(grandparent),
                          },
                      )
                    : interpolate(
                          $gettext(
                              "“%{section}” moved up a level, to the top.",
                          ),
                          { section: nameOf(section) },
                      ),
        );
    }

    async function remove(
        section: Section,
        children: DeleteSectionChildren,
    ): Promise<void> {
        const directCount = sections.value.filter(
            (each) => each.parent === section.id,
        ).length;
        const insideCount = descendantsOf(sections.value, section).length;
        await save(
            () => deleteSection(serviceId.value, section.id, children),
            () => {
                const parts = [
                    interpolate($gettext("Deleted “%{section}”."), {
                        section: nameOf(section),
                    }),
                ];
                if (insideCount > 0 && children === "keep") {
                    parts.push(
                        interpolate(
                            $ngettext(
                                "%{count} smaller section moved up a level.",
                                "%{count} smaller sections moved up a level.",
                                directCount,
                            ),
                            { count: directCount },
                        ),
                    );
                } else if (insideCount > 0) {
                    parts.push(
                        interpolate(
                            $ngettext(
                                "%{count} smaller section deleted with it.",
                                "%{count} smaller sections deleted with it.",
                                insideCount,
                            ),
                            { count: insideCount },
                        ),
                    );
                }
                parts.push($gettext("Its images are still in the service."));
                return parts.join(" ");
            },
        );
    }

    async function change(
        section: Section,
        changes: SectionChanges,
    ): Promise<string> {
        isSaving.value = true;
        try {
            await updateSection(serviceId.value, section.id, changes);
            await refresh();
            return "";
        } catch (caught) {
            return errorText(caught);
        } finally {
            isSaving.value = false;
        }
    }

    return {
        isSaving,
        message,
        add,
        indent,
        outdent,
        remove,
        change,
        rangeChanges,
    };
}
