<script setup lang="ts">
import { computed, ref, toRef, watch } from "vue";
import { useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Message from "openvue/message";
import Skeleton from "openvue/skeleton";

import CreateFromFieldsDialog from "@/arches_iiif/ServicePage/SectionsTab/components/CreateFromFieldsDialog.vue";
import DeleteSectionDialog from "@/arches_iiif/ServicePage/SectionsTab/components/DeleteSectionDialog.vue";
import OutlineToolbar from "@/arches_iiif/ServicePage/SectionsTab/components/OutlineToolbar.vue";
import SectionEditor from "@/arches_iiif/ServicePage/SectionsTab/components/SectionEditor.vue";
import SectionFields from "@/arches_iiif/ServicePage/SectionsTab/components/SectionFields.vue";
import SectionImages from "@/arches_iiif/ServicePage/SectionsTab/components/SectionImages.vue";
import SectionRow from "@/arches_iiif/ServicePage/SectionsTab/components/SectionRow.vue";

import { routeNames } from "@/arches_iiif/route-names.ts";
import { useServiceImages } from "@/arches_iiif/ServicePage/composables/use-service-images.ts";
import { noFilters } from "@/arches_iiif/ServicePage/image-filters.ts";
import { sectionOutline } from "@/arches_iiif/ServicePage/section-outline.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";
import { sizeBand } from "@/arches_iiif/ServicePage/size-bands.ts";
import { useSectionEditing } from "@/arches_iiif/ServicePage/SectionsTab/composables/use-section-editing.ts";
import { useSectionFields } from "@/arches_iiif/ServicePage/SectionsTab/composables/use-section-fields.ts";
import {
    labelHead,
    labelRuns,
} from "@/arches_iiif/ServicePage/SectionsTab/section-grouping.ts";
import {
    ancestorsOf,
    descendantsOf,
    imagesOutsideSections,
    previousSibling,
    rangeAfter,
    rangeAtEnd,
    rangeFrom,
    rangeInside,
    sectionsIn,
} from "@/arches_iiif/ServicePage/SectionsTab/section-tree.ts";
import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";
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
import type {
    GroupingColumn,
    SectionFieldRow,
} from "@/arches_iiif/ServicePage/SectionsTab/types.ts";
import type {
    DeleteSectionChildren,
    LanguageMap,
    Section,
} from "@/arches_iiif/types.ts";

interface OutlineRow {
    section: Section;
    label: string;
    rangeText: string;
    note: string;
    hiddenCount: number;
    hasChildren: boolean;
    areChildrenHidden: boolean;
    indent: string;
    thumbnails: string[];
}

const PATH_JOINER = " › ";
const NAME_JOINER = ", ";
// Each level of nesting indents a row this much more, in rem.
const INDENT_STEP_REM = 2.6;
// Below this depth (0 is the top level) the outline gets a note.
const DEEP_LEVEL = 3;
const ROW_THUMBNAILS = 3;
const THUMBNAIL_SIZE = 48;
// IIIF's key for text in no particular language.
const NO_LANGUAGE = "none";
// The grouping column for the images' labels.
const LABEL_COLUMN = "label";
// Labels shown in the empty outline, as examples.
const EXAMPLE_LABELS = 2;

const props = defineProps<{
    serviceId: string;
}>();

const { $gettext, $ngettext, interpolate, current } = useGettext();
const router = useRouter();
const { filters, isReadOnly, editingLanguage } = useService();
const {
    images,
    imageFields,
    fieldValues,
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

// The open section; the first one is selected while none is open.
const openId = ref<string | null>(null);
// Sections whose smaller sections are hidden.
const collapsedIds = ref(new Set<string>());
const editorError = ref("");
const deleteDialogVisible = ref(false);
const fieldsDialogVisible = ref(false);

const band = computed(() => sizeBand(images.value.length));
// A partner's sections can't be changed here.
const canAdd = computed(
    (): boolean => band.value !== "one" && !isReadOnly.value,
);
const outline = computed(() => sectionOutline(sections.value));

const selected = computed(
    (): Section | null =>
        sections.value.find((section) => section.id === openId.value) ??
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
                note: childCount
                    ? interpolate(
                          $ngettext(
                              "%{count} smaller section inside",
                              "%{count} smaller sections inside",
                              childCount,
                          ),
                          { count: childCount },
                      )
                    : "",
                hiddenCount: areChildrenHidden
                    ? descendantsOf(sections.value, section).length
                    : 0,
                hasChildren: childCount > 0,
                areChildrenHidden,
                indent: `${depth * INDENT_STEP_REM}rem`,
                thumbnails: images.value
                    .slice(
                        section.first_position - 1,
                        Math.min(
                            section.last_position,
                            section.first_position - 1 + ROW_THUMBNAILS,
                        ),
                    )
                    .map((image) =>
                        thumbnailUrl(
                            image.image_service_url,
                            THUMBNAIL_SIZE,
                            Math.max(image.width, image.height),
                        ),
                    ),
            };
        }),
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
    return insideCount > 0
        ? interpolate(
              $ngettext(
                  "%{top}, %{count} inside it",
                  "%{top}, %{count} inside them",
                  topCount,
              ),
              { top, count: insideCount },
          )
        : top;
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

const groupingColumns = computed((): GroupingColumn[] => [
    {
        id: LABEL_COLUMN,
        label: $gettext("Label, up to the first comma"),
        values: imageLabels.value.map((label) => labelHead(label)),
    },
    ...imageFields.value.map((field) => ({
        id: field.id,
        label: fieldName(field.label),
        values: images.value.map((image) => {
            const value = fieldValues.value.get(image.id)?.get(field.id);
            return value ? textIn(value, current) : "";
        }),
    })),
]);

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

const outsideCount = computed((): number =>
    imagesOutsideSections(sections.value, images.value.length),
);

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

const selectedPath = computed((): string => {
    const section = selected.value as Section;
    return [...ancestorsOf(sections.value, section), section]
        .map((each) => nameOf(each))
        .join(PATH_JOINER);
});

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

// The sections directly inside the open one, for its image grid. This and
// openFieldRows are read only while a section is open.
const openChildren = computed((): Section[] =>
    sectionsIn(sections.value, openId.value as string),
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

// The open section's Other fields that have a value.
const openFieldRows = computed((): SectionFieldRow[] => {
    const values = sectionFieldValues.value.get(openId.value as string);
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

watch(openId, () => {
    editorError.value = "";
});

function nameOf(section: Section): string {
    return textIn(section.label, current) || $gettext("Untitled section");
}

function fieldName(label: LanguageMap): string {
    return textIn(label, current) || $gettext("Untitled field");
}

function rangeText(section: Section): string {
    const count = section.last_position - section.first_position + 1;
    if (count === 1) {
        return interpolate($gettext("Image %{position} only"), {
            position: section.first_position,
        });
    }
    return interpolate($gettext("Images %{first}–%{last} · %{count} images"), {
        first: section.first_position,
        last: section.last_position,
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

function pick(section: Section): void {
    openId.value = openId.value === section.id ? null : section.id;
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
        openId.value = added.id;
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
        openId.value = null;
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

function createFromFields(planned: PlannedSection[]): void {
    void replaceWith(
        planned,
        interpolate(
            $ngettext(
                "Created %{count} section from fields.",
                "Created %{count} sections from fields.",
                planned.length,
            ),
            { count: planned.length },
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
    openId.value = null;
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

function showOutside(): void {
    Object.assign(filters, noFilters(), { outsideSections: true });
    void router.push({
        name: routeNames.serviceImages,
        params: { serviceId: props.serviceId },
    });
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
        <section
            v-else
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
                        variant="outlined"
                        :label="$gettext('Create from fields…')"
                        :disabled="isSaving"
                        @click="fieldsDialogVisible = true"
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
                        "Sections group images into a table of contents (IIIF ranges). Mirador and Universal Viewer show them as navigation, the Viewer shows them as Contents, and the Images tab can filter by them. A section can contain smaller sections. Open one to see its images and edit it.",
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
                        :label="$gettext('Add one section by hand')"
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
                v-if="outsideCount > 0"
                class="outside"
                role="status"
            >
                <strong>
                    {{
                        interpolate(
                            $ngettext(
                                "%{count} image is not in any section",
                                "%{count} images are not in any section",
                                outsideCount,
                            ),
                            { count: outsideCount },
                        )
                    }}
                </strong>
                <button
                    class="show-outside"
                    type="button"
                    @click="showOutside"
                >
                    {{ $gettext("Show them") }}
                </button>
            </div>
            <OutlineToolbar
                v-if="selected && !isReadOnly"
                :path="selectedPath"
                :can-indent="sectionAbove !== null"
                :can-outdent="selectedParent !== null"
                :indent-title="indentTitle"
                :outdent-title="outdentTitle"
                :is-saving="isSaving"
                @indented="indentSelected"
                @outdented="outdentSelected"
                @added-after="addAfter"
                @added-inside="addInside"
                @delete-requested="deleteDialogVisible = true"
            />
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
            <ol
                v-if="rows.length > 0"
                class="section-list"
            >
                <li
                    v-for="row in rows"
                    :key="row.section.id"
                    :style="{ paddingInlineStart: row.indent }"
                >
                    <SectionRow
                        :label="row.label"
                        :range-text="row.rangeText"
                        :note="row.note"
                        :hidden-count="row.hiddenCount"
                        :has-children="row.hasChildren"
                        :are-children-hidden="row.areChildrenHidden"
                        :is-open="openId === row.section.id"
                        :thumbnails="row.thumbnails"
                        @picked="pick(row.section)"
                        @children-toggled="toggleChildren(row.section)"
                    >
                        <SectionEditor
                            :section-id="row.section.id"
                            :label="
                                editableText(row.section.label, editingLanguage)
                            "
                            :label-hint="
                                otherLanguageHint(
                                    row.section.label,
                                    editingLanguage,
                                    current,
                                )
                            "
                            :language="languageCode(row.section)"
                            :language-title="languageTitle(row.section)"
                            :first-position="row.section.first_position"
                            :last-position="row.section.last_position"
                            :image-count="images.length"
                            :error="editorError"
                            :is-saving="isSaving"
                            :read-only="isReadOnly"
                            @label-changed="
                                changeLabel(row.section, $event.label)
                            "
                            @range-changed="changeRange(row.section, $event)"
                            @viewer-requested="
                                openInViewer(row.section.first_position)
                            "
                            @images-requested="showImages(row.section)"
                        >
                            <SectionImages
                                :section-label="row.label"
                                :images="images"
                                :first-position="row.section.first_position"
                                :last-position="row.section.last_position"
                                :child-ranges="openChildRanges"
                                :child-names="openChildNames"
                                :is-saving="isSaving"
                                :read-only="isReadOnly"
                                @start-moved="
                                    changeRange(row.section, {
                                        first: $event.position,
                                        last: row.section.last_position,
                                    })
                                "
                                @end-moved="
                                    changeRange(row.section, {
                                        first: row.section.first_position,
                                        last: $event.position,
                                    })
                                "
                                @child-started="
                                    startChild(row.section, $event.position)
                                "
                                @viewer-requested="
                                    openInViewer($event.position)
                                "
                            />
                            <SectionFields
                                :section-id="row.section.id"
                                :rows="openFieldRows"
                                :suggestions="fieldSuggestions"
                                :is-saving="isSavingField"
                                :read-only="isReadOnly"
                                @value-changed="
                                    changeFieldValue(
                                        row.section.id,
                                        $event.fieldId,
                                        $event.value,
                                    )
                                "
                                @field-added="
                                    addField(
                                        row.section.id,
                                        $event.label,
                                        $event.value,
                                    )
                                "
                            />
                        </SectionEditor>
                    </SectionRow>
                </li>
            </ol>
        </section>
        <DeleteSectionDialog
            v-model:visible="deleteDialogVisible"
            :label="toDelete.label"
            :child-count="toDelete.childCount"
            :inside-count="toDelete.insideCount"
            :parent-label="toDelete.parentLabel"
            @confirmed="removeSelected($event.children)"
        />
        <CreateFromFieldsDialog
            v-model:visible="fieldsDialogVisible"
            :columns="groupingColumns"
            :image-count="images.length"
            :section-count="sections.length"
            @created="createFromFields($event.planned)"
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

.sections-tab .sections-card {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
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

.sections-tab .outside {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
    padding: 0.8rem 1.2rem;
    border-radius: 0.4rem;
    background: var(--iiif-tag-warn-background);
    color: var(--iiif-tag-warn-color);
    font-size: 1.3rem;
}

.sections-tab .outside strong {
    flex: 1;
}

.sections-tab .show-outside {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    font-size: 1.2rem;
    text-decoration: underline;
    cursor: pointer;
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

.sections-tab .section-list {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin: 0;
    padding: 0;
    list-style: none;
}
</style>
