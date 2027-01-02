<script setup lang="ts">
import { computed, onBeforeUnmount, ref, toRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Message from "openvue/message";
import Skeleton from "openvue/skeleton";

import DeleteSectionDialog from "@/arches_iiif/ServicePage/SectionsTab/components/DeleteSectionDialog.vue";
import GapPanel from "@/arches_iiif/ServicePage/SectionsTab/components/GapPanel.vue";
import GapRow from "@/arches_iiif/ServicePage/SectionsTab/components/GapRow.vue";
import SectionEditor from "@/arches_iiif/ServicePage/SectionsTab/components/SectionEditor.vue";
import SectionFields from "@/arches_iiif/ServicePage/SectionsTab/components/SectionFields.vue";
import SectionImages from "@/arches_iiif/ServicePage/SectionsTab/components/SectionImages.vue";
import SectionPanel from "@/arches_iiif/ServicePage/SectionsTab/components/SectionPanel.vue";
import SectionRow from "@/arches_iiif/ServicePage/SectionsTab/components/SectionRow.vue";

import {
    OUTSIDE_SECTIONS_QUERY,
    routeNames,
} from "@/arches_iiif/route-names.ts";
import { useServiceImages } from "@/arches_iiif/ServicePage/composables/use-service-images.ts";
import { noFilters } from "@/arches_iiif/ServicePage/image-filters.ts";
import { sectionOutline } from "@/arches_iiif/ServicePage/section-outline.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";
import { sizeBand } from "@/arches_iiif/ServicePage/size-bands.ts";
import { useSectionEditing } from "@/arches_iiif/ServicePage/SectionsTab/composables/use-section-editing.ts";
import { useSectionFields } from "@/arches_iiif/ServicePage/SectionsTab/composables/use-section-fields.ts";
import { labelRuns } from "@/arches_iiif/ServicePage/SectionsTab/section-grouping.ts";
import {
    ancestorsOf,
    descendantsOf,
    gapsIn,
    imagesOutsideSections,
    previousSibling,
    rangeAfter,
    rangeAtEnd,
    rangeFrom,
    rangeInside,
    sectionEndingAt,
    sectionStartingAt,
    sectionsIn,
} from "@/arches_iiif/ServicePage/SectionsTab/section-tree.ts";
import {
    editableText,
    editedLanguage,
    languageName,
    otherLanguageHint,
    textIn,
    withEditedText,
} from "@/arches_iiif/utils/language-map.ts";

import type { PlannedSection } from "@/arches_iiif/ServicePage/SectionsTab/section-grouping.ts";
import type { PositionRange } from "@/arches_iiif/ServicePage/SectionsTab/section-tree.ts";
import type { SectionFieldRow } from "@/arches_iiif/ServicePage/SectionsTab/types.ts";
import type {
    DeleteSectionChildren,
    LanguageMap,
    Section,
    SectionChanges,
} from "@/arches_iiif/types.ts";

interface OutlineRow {
    section: Section;
    label: string;
    rangeText: string;
    hiddenCount: number;
    hasChildren: boolean;
    areChildrenHidden: boolean;
    indent: string;
}

// The outline lists the sections, and between the top-level ones, the runs
// of images that no section holds.
type OutlineEntry =
    | { kind: "section"; key: string; row: OutlineRow }
    | { kind: "gap"; key: string; gap: PositionRange };

const PATH_JOINER = " › ";
const NAME_JOINER = ", ";
// Each level of nesting indents a row this much more, in rem.
const INDENT_STEP_REM = 2.6;
// Below this depth (0 is the top level) the outline gets a note.
const DEEP_LEVEL = 3;
// How long a section's "Saved" shows.
const SAVED_SHOWN_MS = 3000;
// IIIF's key for text in no particular language.
const NO_LANGUAGE = "none";
// Labels shown in the empty outline, as examples.
const EXAMPLE_LABELS = 2;

const props = defineProps<{
    serviceId: string;
}>();

const { $gettext, $ngettext, interpolate, current } = useGettext();
const route = useRoute();
const router = useRouter();
const { filters, isReadOnly, editingLanguage, movedSections } = useService();
const {
    images,
    sections,
    sectionFields,
    sectionFieldValues,
    isLoading,
    error,
    applySectionFieldValue,
} = useServiceImages(toRef(props, "serviceId"));
const {
    isSaving,
    message: doneMessage,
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
} = useSectionEditing(
    toRef(props, "serviceId"),
    sections,
    images,
    sectionFieldValues,
);
const {
    isSaving: isSavingField,
    setValue: setFieldText,
    addValue: addFieldValue,
} = useSectionFields(
    toRef(props, "serviceId"),
    sectionFields,
    sectionFieldValues,
    applySectionFieldValue,
);

// The section picked in the outline; the first one is selected until one is.
const pickedId = ref<string | null>(null);
// The run of images picked in the outline, by its first image; while it is
// picked, the panel shows it instead of a section.
const pickedGapFirst = ref<number | null>(null);
// Sections whose smaller sections are hidden.
const collapsedIds = ref(new Set<string>());
const editorError = ref("");
const deleteDialogVisible = ref(false);
// The selected section's editor, in the panel.
const editor = ref<InstanceType<typeof SectionEditor> | null>(null);
// The section just saved by its Save, while "Saved" shows.
const savedId = ref<string | null>(null);
let savedTimer: ReturnType<typeof setTimeout> | undefined;

const band = computed(() => sizeBand(images.value.length));
// A partner's sections can't be changed here.
const canAdd = computed(
    (): boolean => band.value !== "one" && !isReadOnly.value,
);
const outline = computed(() => sectionOutline(sections.value));

const selected = computed(
    (): Section | null =>
        sections.value.find((section) => section.id === pickedId.value) ??
        outline.value[0]?.section ??
        null,
);

const rows = computed((): OutlineRow[] =>
    outline.value
        .filter(
            ({ section }) =>
                !ancestorsOf(sections.value, section).some((ancestor) =>
                    collapsedIds.value.has(ancestor.id),
                ),
        )
        .map(({ section, depth }) => {
            const childCount = sections.value.filter(
                (each) => each.parent === section.id,
            ).length;
            const areChildrenHidden = collapsedIds.value.has(section.id);
            return {
                section,
                label: nameOf(section),
                rangeText: rangeText(section),
                hiddenCount: areChildrenHidden
                    ? descendantsOf(sections.value, section).length
                    : 0,
                hasChildren: childCount > 0,
                areChildrenHidden,
                indent: `${depth * INDENT_STEP_REM}rem`,
            };
        }),
);

const gaps = computed((): PositionRange[] =>
    gapsIn(sections.value, images.value.length),
);

const entries = computed((): OutlineEntry[] => {
    const waiting = [...gaps.value];
    const listed: OutlineEntry[] = [];
    function listGapsBefore(position: number): void {
        while (waiting.length > 0 && waiting[0].first < position) {
            const gap = waiting.shift() as PositionRange;
            listed.push({ kind: "gap", key: `gap-${gap.first}`, gap });
        }
    }
    for (const row of rows.value) {
        if (row.section.parent === null) {
            listGapsBefore(row.section.first_position);
        }
        listed.push({ kind: "section", key: row.section.id, row });
    }
    listGapsBefore(Number.POSITIVE_INFINITY);
    return listed;
});

const selectedGap = computed(
    (): PositionRange | null =>
        gaps.value.find((gap) => gap.first === pickedGapFirst.value) ?? null,
);

// These three are read only while a gap is selected.
const selectedGapImages = computed(() => {
    const gap = selectedGap.value as PositionRange;
    return images.value.slice(gap.first - 1, gap.last);
});

const gapBefore = computed((): Section | null =>
    sectionEndingAt(
        sections.value,
        (selectedGap.value as PositionRange).first - 1,
    ),
);

const gapAfter = computed((): Section | null =>
    sectionStartingAt(
        sections.value,
        (selectedGap.value as PositionRange).last + 1,
    ),
);

const outsideCount = computed((): number =>
    imagesOutsideSections(sections.value, images.value.length),
);

const countLabel = computed((): string => {
    const topCount = sections.value.filter(
        (section) => section.parent === null,
    ).length;
    const insideCount = sections.value.length - topCount;
    const top = interpolate(
        $ngettext("%{count} section", "%{count} sections", topCount),
        { count: topCount },
    );
    const counted =
        insideCount > 0
            ? interpolate(
                  $ngettext(
                      "%{top}, %{count} inside it",
                      "%{top}, %{count} inside them",
                      topCount,
                  ),
                  { top, count: insideCount },
              )
            : top;
    // The outline shows where they are; this says how many in all.
    return outsideCount.value > 0
        ? interpolate(
              $ngettext(
                  "%{sections} · %{count} image not in a section",
                  "%{sections} · %{count} images not in a section",
                  outsideCount.value,
              ),
              { sections: counted, count: outsideCount.value },
          )
        : counted;
});

// The images' labels, in the language shown.
const imageLabels = computed((): string[] =>
    images.value.map((image) => textIn(image.label, current)),
);

// One section per run of images whose labels start the same way.
const labelGroups = computed(() =>
    labelRuns(
        imageLabels.value,
        images.value.map((image) => image.file_name),
    ),
);

// Offered for services of 13 images or more, when the labels fall into
// runs: at least two, and not one per image.
const canCreateFromLabels = computed(
    (): boolean =>
        (band.value === "some" || band.value === "many") &&
        !isReadOnly.value &&
        labelGroups.value.length >= 2 &&
        labelGroups.value.length < images.value.length,
);

const labelsTitle = computed((): string =>
    interpolate(
        $ngettext(
            "Makes one section per run of images whose labels start the same way (%{count} section)",
            "Makes one section per run of images whose labels start the same way (%{count} sections)",
            labelGroups.value.length,
        ),
        { count: labelGroups.value.length },
    ),
);

const emptyText = computed((): string => {
    if (isReadOnly.value) {
        return $gettext(
            "The partner’s manifest has no sections. They show here if the partner adds them.",
        );
    }
    if (band.value === "one") {
        return $gettext(
            "Sections group two or more images, so a single image can’t have them. Add more images (other views, the back, details) and you can group them here.",
        );
    }
    if (canCreateFromLabels.value) {
        return interpolate(
            $gettext(
                "Your labels start with %{examples}… Create from labels would make %{count} sections from them, which you can then rename or merge.",
            ),
            {
                examples: labelGroups.value
                    .slice(0, EXAMPLE_LABELS)
                    .map((group) =>
                        interpolate($gettext("“%{label}”"), {
                            label: group.label,
                        }),
                    )
                    .join(NAME_JOINER),
                count: labelGroups.value.length,
            },
        );
    }
    return $gettext(
        "Use sections when the images fall into parts, for example front, back and detail, or one group per locality. Viewers then show them as a table of contents.",
    );
});

const isDeep = computed((): boolean =>
    outline.value.some(({ depth }) => depth >= DEEP_LEVEL),
);

const selectedParent = computed((): Section | null => {
    const section = selected.value as Section;
    return ancestorsOf(sections.value, section).at(-1) ?? null;
});

const sectionAbove = computed((): Section | null =>
    previousSibling(sections.value, selected.value as Section),
);

// The sections the selected one is inside, for the panel's heading.
const selectedParentPath = computed((): string =>
    ancestorsOf(sections.value, selected.value as Section)
        .map((each) => nameOf(each))
        .join(PATH_JOINER),
);

// Some section is inside another, so the outline can be folded.
const hasNesting = computed((): boolean =>
    sections.value.some((section) => section.parent !== null),
);

const indentTitle = computed((): string =>
    sectionAbove.value
        ? interpolate($gettext("Put “%{section}” inside “%{parent}”"), {
              section: nameOf(selected.value as Section),
              parent: nameOf(sectionAbove.value),
          })
        : $gettext("There is no section just above at this level to put it in"),
);

const outdentTitle = computed((): string =>
    selectedParent.value
        ? interpolate($gettext("Move “%{section}” out of “%{parent}”"), {
              section: nameOf(selected.value as Section),
              parent: nameOf(selectedParent.value),
          })
        : $gettext("Already at the top level"),
);

// The sections directly inside the selected one, for its image grid. This
// and openFieldRows are read only while a section is selected.
const openChildren = computed((): Section[] =>
    sectionsIn(sections.value, (selected.value as Section).id),
);

const openChildRanges = computed((): PositionRange[] =>
    openChildren.value.map((child) => ({
        first: child.first_position,
        last: child.last_position,
    })),
);

const openChildNames = computed((): string =>
    openChildren.value.map((child) => nameOf(child)).join(NAME_JOINER),
);

// The selected section's Other fields that have a value.
const openFieldRows = computed((): SectionFieldRow[] => {
    const values = sectionFieldValues.value.get((selected.value as Section).id);
    return sectionFields.value.flatMap((field) => {
        const value = values?.get(field.id);
        return value
            ? [
                  {
                      fieldId: field.id,
                      label: fieldName(field.label),
                      value: editableText(value, editingLanguage.value),
                  },
              ]
            : [];
    });
});

const fieldSuggestions = computed((): string[] => {
    const used = new Set(openFieldRows.value.map((row) => row.fieldId));
    return sectionFields.value
        .filter((field) => !used.has(field.id))
        .map((field) => fieldName(field.label));
});

const toDelete = computed(() => {
    const section = selected.value;
    if (!section) {
        return { label: "", childCount: 0, insideCount: 0, parentLabel: "" };
    }
    return {
        label: nameOf(section),
        childCount: sections.value.filter((each) => each.parent === section.id)
            .length,
        insideCount: descendantsOf(sections.value, section).length,
        parentLabel: selectedParent.value ? nameOf(selectedParent.value) : "",
    };
});

watch(
    () => selected.value?.id,
    () => {
        editorError.value = "";
        savedId.value = null;
    },
);

// The Publish tab's note on images outside the sections opens the first run,
// once the sections are in.
watch(
    [() => route.query[OUTSIDE_SECTIONS_QUERY], gaps],
    ([outside, runs]) => {
        if (outside && runs.length > 0) {
            pickGap(runs[0]);
            const { [OUTSIDE_SECTIONS_QUERY]: _outside, ...query } =
                route.query;
            void router.replace({ query });
        }
    },
    { immediate: true },
);

onBeforeUnmount(() => clearTimeout(savedTimer));

function nameOf(section: Section): string {
    return textIn(section.label, current) || $gettext("Untitled section");
}

function fieldName(label: LanguageMap): string {
    return textIn(label, current) || $gettext("Untitled field");
}

function rangeText(section: Section): string {
    return positionsText({
        first: section.first_position,
        last: section.last_position,
    });
}

// What each section changed by moving images held before, by id.
const movedNotes = computed(
    (): Map<string, string> =>
        new Map(
            movedSections.value.map((moved) => [
                moved.sectionId,
                moved.before.first === moved.before.last
                    ? interpolate(
                          $gettext(
                              "Moving images changed this section. It was image %{first} only.",
                          ),
                          { first: moved.before.first },
                      )
                    : interpolate(
                          $gettext(
                              "Moving images changed this section. It was images %{first}–%{last}.",
                          ),
                          moved.before,
                      ),
            ]),
        ),
);

// Only sections that still exist: one may have been deleted since. The
// note above the outline shows for two or more; one section's own
// Reviewed button is enough.
const movedCount = computed(
    (): number =>
        sections.value.filter((section) => movedNotes.value.has(section.id))
            .length,
);

function positionsText(range: PositionRange): string {
    const count = range.last - range.first + 1;
    if (count === 1) {
        return interpolate($gettext("Image %{position} only"), {
            position: range.first,
        });
    }
    return interpolate($gettext("Images %{first}–%{last} · %{count} images"), {
        first: range.first,
        last: range.last,
        count,
    });
}

function languageCode(section: Section): string {
    const language = editedLanguage(section.label, editingLanguage.value);
    return language === NO_LANGUAGE ? "—" : language.toUpperCase();
}

function languageTitle(section: Section): string {
    return interpolate(
        $gettext(
            "Editing the %{language} value. Switch languages with the language tags on the Details tab or an image panel.",
        ),
        {
            language: languageName(
                editedLanguage(section.label, editingLanguage.value),
                current,
            ),
        },
    );
}

// Its fields save when left; Save saves what is still being typed, in one
// change, then says so.
// Puts back what is typed in the open section and not saved yet.
function cancelSelected(): void {
    editorError.value = "";
    (editor.value as InstanceType<typeof SectionEditor>).discard();
}

async function saveSelected(section: Section): Promise<void> {
    const edits = (
        editor.value as InstanceType<typeof SectionEditor>
    ).unsavedEdits();
    const changes: SectionChanges = {
        ...(edits.label === null
            ? {}
            : {
                  label: withEditedText(
                      section.label,
                      editingLanguage.value,
                      edits.label,
                  ),
              }),
        ...(edits.range ? rangeChanges(edits.range) : {}),
    };
    // The editor says why; nothing is saved until it's fixed.
    if (edits.rangeWarning) {
        return;
    }
    if (edits.label !== null || edits.range) {
        editorError.value = await change(section, changes);
    }
    if (!editorError.value) {
        showSaved(section.id);
        if (edits.range) {
            markReviewed(section.id);
        }
    }
}

function showSaved(sectionId: string): void {
    clearTimeout(savedTimer);
    savedId.value = sectionId;
    savedTimer = setTimeout(() => {
        savedId.value = null;
    }, SAVED_SHOWN_MS);
}

function pick(section: Section): void {
    pickedId.value = section.id;
    pickedGapFirst.value = null;
}

function pickGap(gap: PositionRange): void {
    pickedGapFirst.value = gap.first;
}

// Undo is offered only with the message, so it goes too.
function dismissDone(): void {
    doneMessage.value = "";
    forgetUndo();
}

function expandAll(): void {
    collapsedIds.value = new Set();
}

function collapseAll(): void {
    collapsedIds.value = new Set(
        sections.value
            .filter((section) => section.parent !== null)
            .map((section) => section.parent as string),
    );
}

function toggleChildren(section: Section): void {
    const collapsed = new Set(collapsedIds.value);
    if (!collapsed.delete(section.id)) {
        collapsed.add(section.id);
    }
    collapsedIds.value = collapsed;
}

async function addAndOpen(
    range: PositionRange,
    parentId: string | null,
    doneMessage: string,
): Promise<void> {
    const added = await add(range, parentId, doneMessage);
    if (added) {
        pick(added);
        if (parentId) {
            const collapsed = new Set(collapsedIds.value);
            collapsed.delete(parentId);
            collapsedIds.value = collapsed;
        }
    }
}

function addSection(): void {
    void addAndOpen(
        rangeAtEnd(sections.value, images.value.length),
        null,
        $gettext("Added a section at the end."),
    );
}

function addAfter(): void {
    const section = selected.value as Section;
    void addAndOpen(
        rangeAfter(sections.value, section, images.value.length),
        section.parent,
        interpolate($gettext("Added a section after “%{section}”."), {
            section: nameOf(section),
        }),
    );
}

function addInside(): void {
    const section = selected.value as Section;
    void addAndOpen(
        rangeInside(section),
        section.id,
        interpolate($gettext("Added a smaller section inside “%{section}”."), {
            section: nameOf(section),
        }),
    );
}

function startChild(section: Section, position: number): void {
    void addAndOpen(
        rangeFrom(section, position),
        section.id,
        interpolate(
            $gettext(
                "Added a smaller section inside “%{section}”, from image %{position}.",
            ),
            { section: nameOf(section), position },
        ),
    );
}

async function replaceWith(
    planned: PlannedSection[],
    doneMessage: string,
): Promise<void> {
    if (await createFrom(planned, doneMessage)) {
        pickedId.value = null;
        collapsedIds.value = new Set();
    }
}

function createFromLabels(): void {
    const groups = labelGroups.value;
    void replaceWith(
        groups.map((group, index) => ({
            key: String(index),
            parent: null,
            ...group,
        })),
        interpolate(
            $ngettext(
                "Created %{count} section from labels.",
                "Created %{count} sections from labels.",
                groups.length,
            ),
            { count: groups.length },
        ),
    );
}

function changeFieldValue(
    sectionId: string,
    fieldId: string,
    value: string,
): void {
    forgetUndo();
    void setFieldText(sectionId, fieldId, value);
}

function addField(sectionId: string, label: string, value: string): void {
    forgetUndo();
    void addFieldValue(sectionId, label, value);
}

function indentSelected(): void {
    void indent(selected.value as Section);
}

function outdentSelected(): void {
    void outdent(selected.value as Section);
}

async function removeSelected(children: DeleteSectionChildren): Promise<void> {
    await remove(selected.value as Section, children);
    pickedId.value = null;
}

async function changeLabel(section: Section, text: string): Promise<void> {
    editorError.value = await change(section, {
        label: withEditedText(section.label, editingLanguage.value, text),
    });
}

async function changeRange(
    section: Section,
    range: PositionRange,
): Promise<void> {
    editorError.value = await change(section, rangeChanges(range));
    if (!editorError.value) {
        markReviewed(section.id);
    }
}

// Stops pointing out a section moving images changed: it was accepted as
// it is, or its images were just set by hand.
function markReviewed(sectionId: string): void {
    movedSections.value = movedSections.value.filter(
        (moved) => moved.sectionId !== sectionId,
    );
}

function openInViewer(position: number): void {
    void router.push({
        name: routeNames.serviceViewer,
        params: { serviceId: props.serviceId },
        query: { image: String(position) },
    });
}

function showImages(section: Section): void {
    Object.assign(filters, noFilters(), { sectionId: section.id });
    void router.push({
        name: routeNames.serviceImages,
        params: { serviceId: props.serviceId },
    });
}

function gapDoneText(gap: PositionRange, section: Section): string {
    return interpolate(
        $ngettext(
            "Added image %{first} to “%{section}”.",
            "Added images %{first}–%{last} to “%{section}”.",
            gap.last - gap.first + 1,
        ),
        { first: gap.first, last: gap.last, section: nameOf(section) },
    );
}

// Grows a section over the selected gap, then selects it.
async function growOverGap(
    section: Section,
    range: PositionRange,
): Promise<void> {
    const gap = selectedGap.value as PositionRange;
    if (await resize(section, range, gapDoneText(gap, section))) {
        markReviewed(section.id);
        pick(section);
    }
}

function addGapToBefore(): void {
    const section = gapBefore.value as Section;
    void growOverGap(section, {
        first: section.first_position,
        last: (selectedGap.value as PositionRange).last,
    });
}

function addGapToAfter(): void {
    const section = gapAfter.value as Section;
    void growOverGap(section, {
        first: (selectedGap.value as PositionRange).first,
        last: section.last_position,
    });
}

function makeGapSection(): void {
    const gap = selectedGap.value as PositionRange;
    void addAndOpen(
        gap,
        null,
        interpolate(
            $ngettext(
                "Made a section of image %{first}.",
                "Made a section of images %{first}–%{last}.",
                gap.last - gap.first + 1,
            ),
            { first: gap.first, last: gap.last },
        ),
    );
}

function addImages(): void {
    void router.push({
        name: routeNames.serviceImages,
        params: { serviceId: props.serviceId },
        query: { add: "1" },
    });
}
</script>

<template>
    <div class="sections-tab">
        <Message
            v-if="error"
            severity="error"
        >
            {{ error }}
        </Message>
        <Skeleton
            v-else-if="isLoading && images.length === 0"
            height="30rem"
        />
        <div
            v-else
            class="sections-body"
        >
            <section
                class="sections-card"
                :aria-label="$gettext('Sections')"
            >
                <div class="title-line">
                    <h2>
                        <span>{{ $gettext("Sections") }}</span>
                        <span
                            v-if="sections.length > 0"
                            class="count"
                        >
                            {{ countLabel }}
                        </span>
                    </h2>
                    <template v-if="canAdd">
                        <Button
                            v-if="canCreateFromLabels"
                            size="small"
                            variant="outlined"
                            :label="$gettext('Create from labels')"
                            :title="labelsTitle"
                            :disabled="isSaving"
                            @click="createFromLabels"
                        />
                        <Button
                            size="small"
                            :label="$gettext('+ Add section')"
                            :disabled="isSaving"
                            @click="addSection"
                        />
                    </template>
                </div>
                <p class="intro">
                    {{
                        $gettext(
                            "Sections group images into a table of contents (IIIF ranges). Mirador and Universal Viewer show them as navigation, the Viewer shows them as Contents, and the Images tab can filter by them. A section can contain smaller sections. Pick one to see its images and edit it beside the list.",
                        )
                    }}
                </p>
                <div
                    v-if="isReadOnly && sections.length > 0"
                    class="read-only-note"
                    role="note"
                >
                    <span>
                        {{
                            $gettext(
                                "These sections come from the partner’s manifest, so they are read only here. They change when the partner changes them.",
                            )
                        }}
                    </span>
                    <Button
                        as="router-link"
                        size="small"
                        variant="outlined"
                        :label="$gettext('Make an editable copy')"
                        :to="{
                            name: routeNames.serviceSource,
                            params: { serviceId: props.serviceId },
                        }"
                    />
                </div>
                <div
                    v-if="sections.length === 0"
                    class="empty"
                >
                    <strong>{{ $gettext("No sections yet") }}</strong>
                    <span class="muted">{{ emptyText }}</span>
                    <div class="empty-actions">
                        <Button
                            v-if="canCreateFromLabels"
                            :label="
                                interpolate(
                                    $ngettext(
                                        'Create %{count} section from labels',
                                        'Create %{count} sections from labels',
                                        labelGroups.length,
                                    ),
                                    { count: labelGroups.length },
                                )
                            "
                            :title="labelsTitle"
                            :disabled="isSaving"
                            @click="createFromLabels"
                        />
                        <Button
                            v-if="canAdd"
                            variant="outlined"
                            :label="$gettext('Add first section')"
                            :disabled="isSaving"
                            @click="addSection"
                        />
                        <Button
                            v-else-if="!isReadOnly"
                            :label="$gettext('+ Add images')"
                            @click="addImages"
                        />
                    </div>
                </div>
                <div
                    v-if="doneMessage"
                    class="done-message"
                    role="status"
                >
                    <span>{{ doneMessage }}</span>
                    <button
                        v-if="canUndo"
                        class="undo"
                        type="button"
                        :disabled="isSaving"
                        @click="undo"
                    >
                        {{ $gettext("Undo") }}
                    </button>
                    <button
                        class="dismiss"
                        type="button"
                        :title="$gettext('Dismiss')"
                        :aria-label="$gettext('Dismiss')"
                        @click="dismissDone"
                    >
                        <i
                            class="pi pi-times"
                            aria-hidden="true"
                        />
                    </button>
                </div>
                <span
                    v-if="isDeep"
                    class="muted deep-note"
                >
                    {{
                        $gettext(
                            "Four or more levels: viewers show them all, but people may find a shallower table of contents easier to use.",
                        )
                    }}
                </span>
                <div
                    v-if="movedCount > 1"
                    class="moved-summary"
                    role="status"
                >
                    <span>
                        {{
                            interpolate(
                                $ngettext(
                                    "Moving images changed %{count} section. Check that it holds the right images.",
                                    "Moving images changed %{count} sections. Check that they hold the right images.",
                                    movedCount,
                                ),
                                { count: movedCount },
                            )
                        }}
                    </span>
                    <button
                        class="reviewed"
                        type="button"
                        @click="movedSections = []"
                    >
                        {{ $gettext("Mark all sections as approved") }}
                    </button>
                </div>
                <div
                    v-if="rows.length > 0"
                    class="tree-tools"
                >
                    <div
                        v-if="hasNesting"
                        class="tree-links"
                    >
                        <button
                            class="expand-all"
                            type="button"
                            @click="expandAll"
                        >
                            {{ $gettext("Expand all") }}
                        </button>
                        <button
                            class="collapse-all"
                            type="button"
                            @click="collapseAll"
                        >
                            {{ $gettext("Collapse all") }}
                        </button>
                    </div>
                    <span class="order-note">
                        {{
                            isReadOnly
                                ? $gettext(
                                      "Listed in image order: by first image, and of two that start together, the longer first.",
                                  )
                                : $gettext(
                                      "Listed in image order: by first image, and of two that start together, the longer first. To move a section, change its From and To images.",
                                  )
                        }}
                    </span>
                </div>
                <ol
                    v-if="rows.length > 0"
                    class="section-list"
                >
                    <li
                        v-for="entry in entries"
                        :key="entry.key"
                        :style="{
                            paddingInlineStart:
                                entry.kind === 'section'
                                    ? entry.row.indent
                                    : '0rem',
                        }"
                    >
                        <GapRow
                            v-if="entry.kind === 'gap'"
                            :range-text="positionsText(entry.gap)"
                            :is-selected="selectedGap === entry.gap"
                            @picked="pickGap(entry.gap)"
                        />
                        <SectionRow
                            v-else
                            :label="entry.row.label"
                            :range-text="entry.row.rangeText"
                            :hidden-count="entry.row.hiddenCount"
                            :has-children="entry.row.hasChildren"
                            :are-children-hidden="entry.row.areChildrenHidden"
                            :is-selected="
                                selectedGap === null &&
                                selected?.id === entry.row.section.id
                            "
                            :can-edit="!isReadOnly"
                            :can-indent="sectionAbove !== null"
                            :can-outdent="selectedParent !== null"
                            :indent-title="indentTitle"
                            :outdent-title="outdentTitle"
                            :is-saving="isSaving"
                            :moved-note="
                                movedNotes.get(entry.row.section.id) ?? ''
                            "
                            @picked="pick(entry.row.section)"
                            @reviewed="markReviewed(entry.row.section.id)"
                            @children-toggled="
                                toggleChildren(entry.row.section)
                            "
                            @indented="indentSelected"
                            @outdented="outdentSelected"
                            @added-after="addAfter"
                            @added-inside="addInside"
                        />
                    </li>
                </ol>
            </section>
            <GapPanel
                v-if="selectedGap"
                :range-text="positionsText(selectedGap)"
                :images="selectedGapImages"
                :before-label="gapBefore ? nameOf(gapBefore) : ''"
                :after-label="gapAfter ? nameOf(gapAfter) : ''"
                :can-edit="!isReadOnly"
                :is-saving="isSaving"
                @added-to-before="addGapToBefore"
                @added-to-after="addGapToAfter"
                @section-made="makeGapSection"
                @viewer-requested="openInViewer($event.position)"
            />
            <SectionPanel
                v-else-if="selected"
                :path="selectedParentPath"
                :label="nameOf(selected)"
                :range-text="rangeText(selected)"
                :can-edit="!isReadOnly"
                :is-saving="isSaving"
                :is-saved="savedId === selected.id"
                :has-edits="editor?.hasEdits ?? false"
                @save-requested="saveSelected(selected)"
                @cancel-requested="cancelSelected"
                @delete-requested="deleteDialogVisible = true"
            >
                <SectionEditor
                    :key="selected.id"
                    ref="editor"
                    :section-id="selected.id"
                    :label="editableText(selected.label, editingLanguage)"
                    :label-hint="
                        otherLanguageHint(
                            selected.label,
                            editingLanguage,
                            current,
                        )
                    "
                    :language="languageCode(selected)"
                    :language-title="languageTitle(selected)"
                    :first-position="selected.first_position"
                    :last-position="selected.last_position"
                    :image-count="images.length"
                    :parent-label="selectedParent ? nameOf(selectedParent) : ''"
                    :parent-first="selectedParent?.first_position ?? 0"
                    :parent-last="selectedParent?.last_position ?? 0"
                    :error="editorError"
                    :is-saving="isSaving"
                    :read-only="isReadOnly"
                    @label-changed="changeLabel(selected, $event.label)"
                    @range-changed="changeRange(selected, $event)"
                    @viewer-requested="openInViewer(selected.first_position)"
                    @images-requested="showImages(selected)"
                >
                    <SectionImages
                        :section-label="nameOf(selected)"
                        :images="images"
                        :first-position="selected.first_position"
                        :last-position="selected.last_position"
                        :child-ranges="openChildRanges"
                        :child-names="openChildNames"
                        :parent-label="
                            selectedParent ? nameOf(selectedParent) : ''
                        "
                        :parent-first="selectedParent?.first_position ?? 0"
                        :parent-last="selectedParent?.last_position ?? 0"
                        :is-saving="isSaving"
                        :read-only="isReadOnly"
                        @start-moved="
                            changeRange(selected, {
                                first: $event.position,
                                last: selected.last_position,
                            })
                        "
                        @end-moved="
                            changeRange(selected, {
                                first: selected.first_position,
                                last: $event.position,
                            })
                        "
                        @child-started="startChild(selected, $event.position)"
                        @viewer-requested="openInViewer($event.position)"
                    />
                    <SectionFields
                        :section-id="selected.id"
                        :rows="openFieldRows"
                        :suggestions="fieldSuggestions"
                        :is-saving="isSavingField"
                        :read-only="isReadOnly"
                        @value-changed="
                            changeFieldValue(
                                selected.id,
                                $event.fieldId,
                                $event.value,
                            )
                        "
                        @field-added="
                            addField(selected.id, $event.label, $event.value)
                        "
                    />
                </SectionEditor>
            </SectionPanel>
        </div>
        <DeleteSectionDialog
            v-model:visible="deleteDialogVisible"
            :label="toDelete.label"
            :child-count="toDelete.childCount"
            :inside-count="toDelete.insideCount"
            :parent-label="toDelete.parentLabel"
            @confirmed="removeSelected($event.children)"
        />
    </div>
</template>

<style scoped>
.sections-tab {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 1.4rem;
    padding: 1.8rem 2.4rem;
}

/* The outline and the selected section's panel each scroll, side by side,
   or one under the other on a narrow screen. The panel takes almost all the
   room the outline leaves on one line; alone, the outline fills its own. */
.sections-tab .sections-body {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    gap: 1.6rem;
    min-block-size: 0;
}

.sections-tab .sections-body > * {
    contain: size;
    align-self: stretch;
    overflow-y: auto;
}

.sections-tab .sections-card {
    display: flex;
    flex: 1 1 44rem;
    flex-direction: column;
    gap: 1.2rem;
    min-block-size: 30rem;
    padding: 1.6rem 2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.sections-tab .title-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
}

.sections-tab .title-line h2 {
    display: flex;
    flex: 1;
    align-items: baseline;
    gap: 0.6rem;
    font-size: 1.5rem;
}

.sections-tab .title-line .count {
    color: var(--p-text-muted-color);
    font-size: 1.3rem;
    font-weight: 400;
}

.sections-tab .intro,
.sections-tab .deep-note {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

/* An information panel. */
.sections-tab .intro {
    margin: 0;
    padding: 1rem 1.2rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.2rem;
    background: var(--iiif-page-background);
}

.sections-tab .read-only-note {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
    padding: 0.8rem 1.2rem;
    border-radius: 0.4rem;
    background: var(--p-highlight-background);
    font-size: 1.3rem;
}

.sections-tab .read-only-note span {
    flex: 1 1 38rem;
}

.sections-tab .read-only-note :deep(a.p-button) {
    min-block-size: 2.8rem;
    font-size: 1.2rem;
    text-decoration: none;
}

.sections-tab .muted {
    color: var(--p-text-muted-color);
}

.sections-tab .empty {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 1rem;
    padding: 2rem;
    border: 0.2rem dashed var(--p-form-field-border-color);
    border-radius: 0.4rem;
}

.sections-tab .empty .muted {
    max-inline-size: 64rem;
    font-size: 1.3rem;
}

.sections-tab .empty-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.8rem;
}

.sections-tab .done-message {
    display: flex;
    align-items: center;
    gap: 1rem;
    padding: 0.6rem 1.2rem;
    border-radius: 0.4rem;
    background: var(--iiif-live-background);
    color: var(--iiif-live-color);
    font-size: 1.3rem;
}

.sections-tab .done-message span {
    flex: 1;
}

.sections-tab .done-message .dismiss {
    display: grid;
    flex: none;
    place-items: center;
    inline-size: 2.4rem;
    block-size: 2.4rem;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: inherit;
    cursor: pointer;
}

.sections-tab .done-message .dismiss:hover {
    background: color-mix(in srgb, currentcolor, transparent 85%);
}

.sections-tab .undo {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    font-weight: 600;
    text-decoration: underline;
    cursor: pointer;
}

.sections-tab .sections-body .section-panel,
.sections-tab .sections-body .gap-panel {
    flex: 999 1 56rem;
    min-block-size: 40rem;
}

.sections-tab .moved-summary {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.4rem 1.2rem;
    padding: 0.8rem 1.2rem;
    border-inline-start: 0.4rem solid var(--iiif-tag-warn-color);
    border-radius: 0.2rem;
    background: var(--iiif-tag-warn-background);
    font-size: 1.2rem;
}

.sections-tab .moved-summary .reviewed {
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-primary-color);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
}

.sections-tab .moved-summary .reviewed:hover {
    text-decoration: underline;
}

.sections-tab .tree-tools {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
}

.sections-tab .tree-tools .tree-links {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1.2rem;
}

/* Sections can't be dragged: their images set their order. */
.sections-tab .tree-tools .order-note {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.sections-tab .tree-tools button {
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-primary-color);
    font: inherit;
    font-size: 1.2rem;
    font-weight: 600;
    cursor: pointer;
}

.sections-tab .tree-tools button:hover {
    text-decoration: underline;
}

.sections-tab .section-list {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    margin: 0;
    padding: 0;
    list-style: none;
}
</style>
