import { computed, ref } from "vue";
import { useGettext } from "vue3-gettext";

import { useToast } from "openvue/usetoast";

import {
    createSection,
    deleteSection,
    fetchSections,
    indentSection,
    outdentSection,
    replaceSections,
    updateSection,
} from "@/arches_iiif/api.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";
import {
    ancestorsOf,
    descendantsOf,
} from "@/arches_iiif/ServicePage/SectionsTab/section-tree.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { ComputedRef, Ref } from "vue";

import type { PlannedSection } from "@/arches_iiif/ServicePage/SectionsTab/section-grouping.ts";
import type { PositionRange } from "@/arches_iiif/ServicePage/SectionsTab/section-tree.ts";
import type {
    DeleteSectionChildren,
    LanguageMap,
    Section,
    SectionChanges,
    SectionTreeEntry,
    ServiceImage,
} from "@/arches_iiif/types.ts";

const TOAST_LIFE_MS = 6000;

type SectionEdges = Pick<Section, "first_image" | "last_image">;
type ValuesBySection = Map<string, Map<string, LanguageMap>>;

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
    resize: (
        section: Section,
        range: PositionRange,
        doneMessage: string,
    ) => Promise<boolean>;
    indent: (section: Section) => Promise<void>;
    outdent: (section: Section) => Promise<void>;
    remove: (
        section: Section,
        children: DeleteSectionChildren,
    ) => Promise<void>;
    // Replaces every section with those planned, such as from the images'
    // labels or fields.
    createFrom: (
        planned: PlannedSection[],
        doneMessage: string,
    ) => Promise<boolean>;
    // Whether the last change to the outline can be undone, and undoing it.
    canUndo: ComputedRef<boolean>;
    undo: () => Promise<void>;
    // Called after any other change, which Undo would otherwise lose.
    forgetUndo: () => void;
    // Saves a section's own fields. Resolves to the error to show beside
    // them, or "" when saved.
    change: (section: Section, changes: SectionChanges) => Promise<string>;
    // The edges as image ids, for a change.
    rangeChanges: (range: PositionRange) => SectionEdges;
}

function errorText(caught: unknown): string {
    return caught instanceof Error ? caught.message : String(caught);
}

// The sections as they are, as a tree that brings them back with their ids
// and Other field values.
function treeOf(
    sections: Section[],
    values: ValuesBySection,
): SectionTreeEntry[] {
    return sections.map((section) => ({
        key: section.id,
        id: section.id,
        parent: section.parent,
        first_image: section.first_image,
        last_image: section.last_image,
        label: section.label,
        summary: section.summary,
        rights: section.rights,
        required_statement: section.required_statement,
        nav_date: section.nav_date,
        behavior: section.behavior,
        range_id: section.range_id,
        linked_resource: section.linked_resource,
        extra_properties: section.extra_properties,
        field_values: [...(values.get(section.id) ?? new Map())].map(
            ([definition, value]) => ({ definition, value }),
        ),
    }));
}

// Changes to a service's sections, each saved straight away. After each the
// tab's sections are loaded again, since one change can move several
// (indent can stretch the section above; delete can move those inside).
// The last change to the outline (add, indent, outdent, delete, create) can
// be undone by putting back the tree from before it.
export function useSectionEditing(
    serviceId: Ref<string>,
    sections: Ref<Section[]>,
    images: Ref<ServiceImage[]>,
    sectionFieldValues: Ref<ValuesBySection>,
): SectionEditing {
    const { $gettext, $ngettext, interpolate, current } = useGettext();
    const toast = useToast();
    const { reload: reloadService, editingLanguage } = useService();

    const isSaving = ref(false);
    const message = ref("");
    // The tree from before the last outline change.
    const undoTree = ref<SectionTreeEntry[] | null>(null);

    const canUndo = computed((): boolean => undoTree.value !== null);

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
        const before = treeOf(sections.value, sectionFieldValues.value);
        isSaving.value = true;
        try {
            const result = await work();
            undoTree.value = before;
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
        const label: LanguageMap = {
            [editingLanguage.value]: [$gettext("New section")],
        };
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

    // Moves a section's edges as one undoable change, such as growing it
    // over the images beside it.
    async function resize(
        section: Section,
        range: PositionRange,
        doneMessage: string,
    ): Promise<boolean> {
        const resized = await save(
            () =>
                updateSection(serviceId.value, section.id, rangeChanges(range)),
            () => doneMessage,
        );
        return resized !== null;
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

    async function createFrom(
        planned: PlannedSection[],
        doneMessage: string,
    ): Promise<boolean> {
        const tree = planned.map((section): SectionTreeEntry => ({
            key: section.key,
            parent: section.parent,
            label: { [editingLanguage.value]: [section.label] },
            ...rangeChanges(section),
        }));
        const created = await save(
            () => replaceSections(serviceId.value, tree),
            () => doneMessage,
        );
        return created !== null;
    }

    async function undo(): Promise<void> {
        const tree = undoTree.value as SectionTreeEntry[];
        const restored = await save(
            () => replaceSections(serviceId.value, tree),
            () => $gettext("Undone."),
        );
        if (restored) {
            // Undo is one step: it can't be undone in turn.
            undoTree.value = null;
            const values: ValuesBySection = new Map(sectionFieldValues.value);
            for (const entry of tree) {
                values.set(
                    entry.id as string,
                    new Map(
                        entry.field_values?.map(({ definition, value }) => [
                            definition,
                            value,
                        ]),
                    ),
                );
            }
            sectionFieldValues.value = values;
        }
    }

    function forgetUndo(): void {
        undoTree.value = null;
    }

    async function change(
        section: Section,
        changes: SectionChanges,
    ): Promise<string> {
        isSaving.value = true;
        try {
            await updateSection(serviceId.value, section.id, changes);
            forgetUndo();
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
        resize,
        indent,
        outdent,
        remove,
        createFrom,
        canUndo,
        undo,
        forgetUndo,
        change,
        rangeChanges,
    };
}
