<script setup lang="ts">
import {
    computed,
    nextTick,
    ref,
    toRef,
    toRefs,
    useTemplateRef,
    watch,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Message from "openvue/message";
import Skeleton from "openvue/skeleton";
import { useConfirm } from "openvue/useconfirm";
import { useToast } from "openvue/usetoast";

import AddImagesDialog from "@/arches_iiif/ServicePage/ImagesTab/components/AddImagesDialog.vue";
import BulkEditPanel from "@/arches_iiif/ServicePage/ImagesTab/components/BulkEditPanel.vue";
import FieldCoverage from "@/arches_iiif/ServicePage/ImagesTab/components/FieldCoverage.vue";
import ImageEditPanel from "@/arches_iiif/ServicePage/components/ImageEditPanel.vue";
import ImageGrid from "@/arches_iiif/ServicePage/ImagesTab/components/ImageGrid.vue";
import ImagesToolbar from "@/arches_iiif/ServicePage/ImagesTab/components/ImagesToolbar.vue";
import MoveImagesDialog from "@/arches_iiif/ServicePage/ImagesTab/components/MoveImagesDialog.vue";
import ResultsBar from "@/arches_iiif/ServicePage/ImagesTab/components/ResultsBar.vue";
import SelectionPanel from "@/arches_iiif/ServicePage/ImagesTab/components/SelectionPanel.vue";
import SingleImage from "@/arches_iiif/ServicePage/ImagesTab/components/SingleImage.vue";
import SidePanel from "@/arches_iiif/ServicePage/components/SidePanel.vue";

import { reorderServiceImages } from "@/arches_iiif/api.ts";
import { usePendingUploads } from "@/arches_iiif/composables/use-pending-uploads.ts";
import { ADD_IMAGES_QUERY, routeNames } from "@/arches_iiif/route-names.ts";
import { useMetadataFields } from "@/arches_iiif/ServicePage/composables/use-metadata-fields.ts";
import { useFilterLabel } from "@/arches_iiif/ServicePage/composables/use-filter-label.ts";
import { useOtherFields } from "@/arches_iiif/ServicePage/composables/use-other-fields.ts";
import { useServiceImages } from "@/arches_iiif/ServicePage/composables/use-service-images.ts";
import {
    countComplete,
    countMissing,
    filterImages,
    isFiltering,
} from "@/arches_iiif/ServicePage/image-filters.ts";
import {
    dropOnto,
    lastMovePosition,
    moveToPosition,
} from "@/arches_iiif/ServicePage/ImagesTab/image-order.ts";
import { removeImages } from "@/arches_iiif/ServicePage/ImagesTab/image-removal.ts";
import {
    orderEffect,
    withMoves,
} from "@/arches_iiif/ServicePage/section-moves.ts";
import {
    BAND_LAYOUTS,
    sizeBand,
} from "@/arches_iiif/ServicePage/size-bands.ts";
import { isPagedService } from "@/arches_iiif/ServicePage/page-modes.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";
import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";
import { editableText, textIn } from "@/arches_iiif/utils/language-map.ts";
import { summaryForEditing } from "@/arches_iiif/utils/summary-html.ts";

import type {
    AddedEvent,
    CoverageRow,
    MissingChip,
    SectionOption,
} from "@/arches_iiif/ServicePage/ImagesTab/types.ts";
import type {
    BrokenSection,
    OrderEffect,
    SectionMove,
} from "@/arches_iiif/ServicePage/section-moves.ts";
import type { StepRequestedEvent } from "@/arches_iiif/ServicePage/types.ts";
import type { Section, ServiceImage } from "@/arches_iiif/types.ts";

const TOAST_LIFE_MS = 6000;
// The edit panel's picture of the image, at twice its width for sharp
// screens.
const PREVIEW_SIZE = 600;
// The confirmation names this many changed sections, then counts the rest.
const NAMED_MOVES = 3;
// An em space: ordinary spaces would collapse in the list.
const SECTION_INDENT = "\u2003";
// A link with this query parameter opens Add images, as the Sections tab's
// "+ Add images" does.
const ADD_QUERY = ADD_IMAGES_QUERY;

const props = defineProps<{
    serviceId: string;
}>();

const { $gettext, $ngettext, interpolate, current } = useGettext();
const confirm = useConfirm();
const toast = useToast();
const route = useRoute();
const router = useRouter();
const {
    service,
    reload: reloadService,
    filters,
    isReadOnly,
    movedSections,
    editingLanguage,
} = useService();
const pendingUploads = usePendingUploads();
const {
    images,
    imageFields,
    fieldValues,
    sections,
    isLoading,
    error,
    reload,
    showOrder,
    applyImage,
    applyFieldValue,
} = useServiceImages(toRef(props, "serviceId"));
const fields = useMetadataFields(imageFields, fieldValues);
const otherFields = useOtherFields(imageFields);
const filterLabel = useFilterLabel(filters, fields, sections);

// Shared with the Viewer, which steps through the same images.
const {
    search,
    missingKey,
    sectionId,
    outsideSections,
    onlyIds: justAddedIds,
} = toRefs(filters);
const selectedIds = ref(new Set<string>());
// The image opened by a click on its picture (or an arrow). It stays in
// the panel while more images are selected, until Edit N together.
const openId = ref<string | null>(null);
const isBulkRequested = ref(false);
// Images saved in the edit panel while a filter is set. They stay in the
// grid until the filter changes, so stepping through "Missing: Summary"
// doesn't lose its place as each image gets one.
const keptIds = ref(new Set<string>());
// How many of the shown images the grid draws, for a large service.
const drawnCount = ref(0);
const imageGrid = useTemplateRef<InstanceType<typeof ImageGrid>>("imageGrid");
const imageEditPanel =
    useTemplateRef<InstanceType<typeof ImageEditPanel>>("imageEditPanel");
const isMoving = ref(false);
const moveDialogVisible = ref(false);
const isPanelHidden = ref(false);
const addDialogVisible = ref(false);
const filesToAdd = ref<File[]>([]);
const lastAdded = ref<AddedEvent | null>(null);

const band = computed(() => sizeBand(images.value.length));
const layout = computed(() => BAND_LAYOUTS[band.value]);

// With one image there is no filter to clear, so the message stops short.
const addedMessage = computed((): string => {
    const added = lastAdded.value;
    if (!added) {
        return "";
    }
    const count = added.imageIds.length;
    if (band.value === "one") {
        return interpolate(
            $ngettext(
                "%{count} image added. Fill in its metadata in the panel.",
                "%{count} images added. Fill in their metadata in the panel.",
                count,
            ),
            { count },
        );
    }
    const where =
        added.afterPosition === null
            ? $ngettext(
                  "%{count} image added at the end. Fill in its metadata here, then clear the filter to see all images.",
                  "%{count} images added at the end. Fill in their metadata here, then clear the filter to see all images.",
                  count,
              )
            : $ngettext(
                  "%{count} image added after image #%{position}. Fill in its metadata here, then clear the filter to see all images.",
                  "%{count} images added after image #%{position}. Fill in their metadata here, then clear the filter to see all images.",
                  count,
              );
    return interpolate(where, { count, position: added.afterPosition });
});

const isFiltered = computed((): boolean => isFiltering(filters));

const shownImages = computed((): ServiceImage[] => {
    const matching = new Set(
        filterImages(images.value, filters, fields.value, sections.value).map(
            (image) => image.id,
        ),
    );
    return images.value.filter(
        (image) => matching.has(image.id) || keptIds.value.has(image.id),
    );
});

// A large service's grid starts with one batch and draws more as it is
// scrolled; a smaller one draws every image.
const gridImages = computed((): ServiceImage[] =>
    layout.value.batchSize
        ? shownImages.value.slice(
              0,
              Math.max(drawnCount.value, layout.value.batchSize),
          )
        : shownImages.value,
);

const missingChips = computed((): MissingChip[] =>
    fields.value
        .map((field) => ({
            key: field.key,
            label: field.label,
            count: countMissing(images.value, field),
        }))
        .filter((chip) => chip.count > 0),
);

const completeCount = computed((): number =>
    countComplete(images.value, fields.value),
);

const coverageRows = computed((): CoverageRow[] =>
    fields.value.map((field) => ({
        key: field.key,
        label: field.label,
        filledCount: images.value.length - countMissing(images.value, field),
    })),
);

const coverageIntro = computed((): string => {
    if (band.value !== "few") {
        return $gettext(
            "Every number is a link to the images missing that field.",
        );
    }
    return isReadOnly.value
        ? $gettext("Select an image to see its fields.")
        : $gettext(
              "Select an image to edit it; select several to edit them together.",
          );
});

// In page order, so bulk edit goes through them as the grid shows them.
const selectedImages = computed(() =>
    images.value.filter((image) => selectedIds.value.has(image.id)),
);

// The open image while it's still selected; else a lone selected image
// (ticking one box opens it, as clicking its picture does).
const openImageId = computed((): string | null => {
    if (openId.value && selectedIds.value.has(openId.value)) {
        return openId.value;
    }
    return selectedIds.value.size === 1 ? [...selectedIds.value][0] : null;
});

// Bulk edit shows once asked for, or for a selection with no image open
// (Select all, or unticking the open image).
const isEditingTogether = computed(
    (): boolean =>
        band.value !== "one" &&
        selectedImages.value.length > 1 &&
        (isBulkRequested.value || openImageId.value === null),
);

// The image the side panel edits: the only image, or the open one.
const editedImage = computed((): ServiceImage | null => {
    if (band.value === "one") {
        return images.value[0];
    }
    if (isEditingTogether.value) {
        return null;
    }
    return images.value.find((image) => image.id === openImageId.value) ?? null;
});

// Editing, one image or several, takes the wider panel: switching between
// them then doesn't reflow the grid.
const isPanelWide = computed(
    (): boolean =>
        editedImage.value !== null ||
        (isEditingTogether.value && !isReadOnly.value),
);

// Bulk edit goes back to the image open before it.
const backLabel = computed((): string => {
    const image = images.value.find(
        (candidate) => candidate.id === openImageId.value,
    );
    return image
        ? interpolate($gettext("#%{position} %{name}"), {
              position: image.position,
              name: textIn(image.label, current) || image.file_name,
          })
        : "";
});

// Where the edited image is among the images the grid shows: the panel
// steps through them in that order.
const stepIndex = computed((): number =>
    shownImages.value.findIndex((image) => image.id === editedImage.value?.id),
);

const canStep = computed(
    (): boolean =>
        band.value !== "one" &&
        stepIndex.value >= 0 &&
        shownImages.value.length > 1,
);

const previousImage = computed(
    (): ServiceImage | null =>
        (canStep.value && shownImages.value[stepIndex.value - 1]) || null,
);

const nextImage = computed(
    (): ServiceImage | null =>
        (canStep.value && shownImages.value[stepIndex.value + 1]) || null,
);

// The Missing filter's field, for the panel's count of images done.
const missingField = computed(
    () => fields.value.find((field) => field.key === missingKey.value) ?? null,
);

const missingLeftCount = computed((): number | null =>
    missingField.value
        ? countMissing(shownImages.value, missingField.value)
        : null,
);

const missingDoneCount = computed((): number | null =>
    missingLeftCount.value === null
        ? null
        : shownImages.value.length - missingLeftCount.value,
);

// The filter the panel steps through, named; a search alone has no name.
const stepFilter = computed((): string => {
    if (!isFiltered.value) {
        return "";
    }
    return filterLabel.value || $gettext("Search results");
});

const previewUrl = computed((): string | null =>
    editedImage.value && band.value !== "one"
        ? thumbnailUrl(
              editedImage.value.image_service_url,
              PREVIEW_SIZE,
              Math.max(editedImage.value.width, editedImage.value.height),
          )
        : null,
);

const previousSummary = computed((): string =>
    previousImage.value
        ? summaryForEditing(
              editableText(previousImage.value.summary, editingLanguage.value),
          )
        : "",
);

const sectionOptions = computed((): SectionOption[] =>
    sections.value.map((section) => ({
        value: section.id,
        label:
            SECTION_INDENT.repeat(sectionDepth(section)) + sectionName(section),
    })),
);

const serviceTitle = computed(
    (): string =>
        textIn(service.value?.label ?? {}, current) ||
        $gettext("Untitled service"),
);

// New images go after the last selected image when there is a selection.
const selectedPosition = computed((): number | null => {
    const positions = selectedImages.value.map((image) => image.position);
    return positions.length > 0 ? Math.max(...positions) : null;
});

const canDrag = computed(
    (): boolean =>
        layout.value.canDrag &&
        !isReadOnly.value &&
        !isFiltered.value &&
        !isMoving.value,
);

const hint = computed((): string => {
    if (isReadOnly.value) {
        return $gettext("Read only: order comes from the partner");
    }
    if (!layout.value.canDrag) {
        return "";
    }
    return isFiltered.value
        ? $gettext("Clear the search and filters to drag cards")
        : $gettext("Drag cards to reorder");
});

const firstImage = computed(() => images.value[0] ?? null);

const firstThumbnailUrl = computed((): string | null =>
    firstImage.value
        ? thumbnailUrl(
              firstImage.value.image_service_url,
              layout.value.thumbnailSize,
              Math.max(firstImage.value.width, firstImage.value.height),
          )
        : null,
);

const firstImageDetails = computed((): string =>
    firstImage.value
        ? interpolate($gettext("%{file} · %{width} × %{height}"), {
              file: firstImage.value.file_name,
              width: firstImage.value.width,
              height: firstImage.value.height,
          })
        : "",
);

// A new filter starts the grid again from the top, with one batch.
watch([search, missingKey, sectionId, outsideSections, justAddedIds], () => {
    drawnCount.value = 0;
    keptIds.value = new Set();
    imageGrid.value?.scrollToTop();
    selectedIds.value = new Set();
});

// Bulk edit ends once fewer than two images are selected.
watch(
    () => selectedIds.value.size,
    (size) => {
        if (size < 2) {
            isBulkRequested.value = false;
        }
    },
);

watch(
    () => route.query[ADD_QUERY],
    (add) => {
        if (add) {
            // A partner's service can't take images.
            if (!isReadOnly.value) {
                // With any files dropped on the New image service page.
                requestAdd(pendingUploads.take());
            }
            const { [ADD_QUERY]: _add, ...query } = route.query;
            void router.replace({ query });
        }
    },
    { immediate: true },
);

// A section and "not in a section" can't both hold.
watch(sectionId, (id) => {
    if (id !== null) {
        outsideSections.value = false;
    }
});

function drawMore(): void {
    drawnCount.value =
        gridImages.value.length + (layout.value.batchSize as number);
}

function sectionDepth(section: Section): number {
    let depth = 0;
    let parentId = section.parent;
    while (parentId) {
        depth += 1;
        parentId =
            sections.value.find((candidate) => candidate.id === parentId)
                ?.parent ?? null;
    }
    return depth;
}

function sectionName(section: Section): string {
    return interpolate($gettext("%{label} (%{first}–%{last})"), {
        label: textIn(section.label, current) || $gettext("Untitled section"),
        first: section.first_position,
        last: section.last_position,
    });
}

function toggleSelected(imageId: string): void {
    const selected = new Set(selectedIds.value);
    if (selected.has(imageId)) {
        selected.delete(imageId);
    } else {
        selected.add(imageId);
    }
    selectedIds.value = selected;
}

// Every image the filter shows, drawn in the grid yet or not.
function selectAllShown(): void {
    selectedIds.value = new Set(shownImages.value.map((image) => image.id));
}

function selectOnly(imageId: string): void {
    selectedIds.value = new Set([imageId]);
    openId.value = imageId;
    isBulkRequested.value = false;
}

// The open image's unsaved changes are saved or dropped first, as the
// user says (ImageEditPanel asks); with none open, goes straight on.
function leaveOpenImage(then: () => void): void {
    if (imageEditPanel.value) {
        imageEditPanel.value.leaveImage(then);
        return;
    }
    then();
}

// A click on a picture opens that image alone. Clicking the open one again
// keeps its draft.
function openImage(imageId: string): void {
    if (imageId === editedImage.value?.id) {
        selectOnly(imageId);
        return;
    }
    leaveOpenImage(() => selectOnly(imageId));
}

// Unticking the open image puts it down, so its changes come first.
function toggleFromCard(imageId: string): void {
    if (imageId === editedImage.value?.id && band.value !== "one") {
        leaveOpenImage(() => toggleSelected(imageId));
        return;
    }
    toggleSelected(imageId);
}

function editTogether(): void {
    leaveOpenImage(() => {
        isBulkRequested.value = true;
    });
}

function backToOpenImage(): void {
    isBulkRequested.value = false;
}

function clearSelectionFromBar(): void {
    leaveOpenImage(clearSelection);
}

// The panel steps to the image before or after, drawing the grid that far
// in a large service and bringing its card into view.
async function step(direction: StepRequestedEvent["direction"]): Promise<void> {
    const target = direction === "next" ? nextImage.value : previousImage.value;
    if (!target) {
        return;
    }
    const index = shownImages.value.indexOf(target);
    if (index >= gridImages.value.length) {
        drawnCount.value = index + 1;
    }
    selectOnly(target.id);
    await nextTick();
    imageGrid.value?.scrollToImage(target.id);
}

function clearSelection(): void {
    selectedIds.value = new Set();
}

// A saved image stays in the filtered grid (see keptIds).
function keepSaved(image: ServiceImage): void {
    applyImage(image);
    if (isFiltered.value) {
        keptIds.value = new Set(keptIds.value).add(image.id);
    }
}

function clearFilter(): void {
    missingKey.value = null;
    sectionId.value = null;
    outsideSections.value = false;
    justAddedIds.value = null;
    lastAdded.value = null;
}

function view(imageId: string): void {
    const image = images.value.find((candidate) => candidate.id === imageId);
    void router.push({
        name: routeNames.serviceViewer,
        params: { serviceId: props.serviceId },
        query: image ? { image: String(image.position) } : {},
    });
}

function requestAdd(files: File[]): void {
    filesToAdd.value = files;
    addDialogVisible.value = true;
}

function showAdded(added: AddedEvent): void {
    reload();
    reloadService();
    search.value = "";
    missingKey.value = null;
    sectionId.value = null;
    outsideSections.value = false;
    filters.onlyReason = "added";
    justAddedIds.value = new Set(added.imageIds);
    lastAdded.value = added;
}

function orderedIds(): string[] {
    return images.value.map((image) => image.id);
}

function sectionLabel(sectionId: string): string {
    const section = sections.value.find(
        (candidate) => candidate.id === sectionId,
    ) as Section;
    return textIn(section.label, current) || $gettext("Untitled section");
}

function brokenText(broken: BrokenSection): string {
    const name = sectionLabel(broken.sectionId);
    if (broken.reason === "ends-before-start") {
        return interpolate(
            $gettext(
                "That would put the last image of “%{name}” before its first. Move the section’s edges on the Sections tab first.",
            ),
            { name },
        );
    }
    return interpolate(
        $gettext(
            "That would take part of “%{name}” outside “%{parent}”, the section it is inside. Move the sections’ edges on the Sections tab first.",
        ),
        { name, parent: sectionLabel(broken.parentId as string) },
    );
}

function moveText(move: SectionMove): string {
    const name = sectionLabel(move.sectionId);
    if (move.removedCount === 0) {
        return interpolate(
            $ngettext(
                "“%{name}” gains %{count} image.",
                "“%{name}” gains %{count} images.",
                move.addedCount,
            ),
            { name, count: move.addedCount },
        );
    }
    if (move.addedCount === 0) {
        return interpolate(
            $ngettext(
                "“%{name}” loses %{count} image.",
                "“%{name}” loses %{count} images.",
                move.removedCount,
            ),
            { name, count: move.removedCount },
        );
    }
    return interpolate(
        $gettext(
            "“%{name}” holds different images (%{added} in, %{removed} out).",
        ),
        { name, added: move.addedCount, removed: move.removedCount },
    );
}

function movesText(moves: SectionMove[]): string {
    const named = moves.slice(0, NAMED_MOVES).map(moveText);
    const others = moves.length - named.length;
    if (others > 0) {
        named.push(
            interpolate(
                $ngettext(
                    "And %{count} more section.",
                    "And %{count} more sections.",
                    others,
                ),
                { count: others },
            ),
        );
    }
    return named.join(" ");
}

// Sections run from their first image to their last, so a move can change
// the images they hold. A move that would break one is refused; one that
// changes any asks first.
function saveOrder(order: string[]): void {
    const effect = orderEffect(sections.value, orderedIds(), order);
    if (effect.broken) {
        toast.add({
            severity: "error",
            summary: $gettext("Images can’t move there"),
            detail: brokenText(effect.broken),
            life: TOAST_LIFE_MS,
        });
        return;
    }
    if (effect.moves.length === 0) {
        void applyOrder(order, effect);
        return;
    }
    const count = effect.moves.length;
    confirm.require({
        header: interpolate(
            $ngettext(
                "This move changes a section",
                "This move changes %{count} sections",
                count,
            ),
            { count },
        ),
        message: interpolate(
            $gettext(
                "A section runs from its first image to its last, so moving images changes the images between them. %{changes}",
            ),
            { changes: movesText(effect.moves) },
        ),
        icon: "pi pi-info-circle",
        rejectProps: {
            label: $gettext("Cancel"),
            severity: "secondary",
            variant: "outlined",
        },
        acceptProps: {
            label: $gettext("Move images"),
        },
        accept: () => applyOrder(order, effect),
    });
}

async function applyOrder(order: string[], effect: OrderEffect): Promise<void> {
    const previous = orderedIds();
    showOrder(order);
    isMoving.value = true;
    try {
        await reorderServiceImages(props.serviceId, order);
        movedSections.value = withMoves(
            movedSections.value,
            effect,
            sections.value,
            previous,
            order,
        );
        if (effect.moves.length > 0) {
            toast.add({
                severity: "info",
                summary: $gettext("Images moved"),
                detail: $ngettext(
                    "The changed section is highlighted on the Sections tab.",
                    "The changed sections are highlighted on the Sections tab.",
                    effect.moves.length,
                ),
                life: TOAST_LIFE_MS,
            });
        }
        // Sections follow their images, so their positions have changed.
        reload();
    } catch (caught) {
        showOrder(previous);
        toast.add({
            severity: "error",
            summary: $gettext("The new order wasn't saved"),
            detail: caught instanceof Error ? caught.message : String(caught),
            life: TOAST_LIFE_MS,
        });
    } finally {
        isMoving.value = false;
    }
}

function dropImage(draggedId: string, targetId: string): void {
    saveOrder(dropOnto(orderedIds(), draggedId, targetId));
}

function moveSelected(position: number): void {
    saveOrder(moveToPosition(orderedIds(), selectedIds.value, position));
}

function requestRemove(): void {
    const imageIds = orderedIds().filter((id) => selectedIds.value.has(id));
    confirm.require({
        header: $ngettext("Remove image?", "Remove images?", imageIds.length),
        message: interpolate(
            $ngettext(
                "%{count} image will be removed from this service, with its fields. The file stays on the image server.",
                "%{count} images will be removed from this service, with their fields. The files stay on the image server.",
                imageIds.length,
            ),
            { count: imageIds.length },
        ),
        icon: "pi pi-exclamation-triangle",
        rejectProps: {
            label: $gettext("Cancel"),
            severity: "secondary",
            variant: "outlined",
        },
        acceptProps: {
            label: $gettext("Remove"),
            severity: "danger",
        },
        accept: () => remove(imageIds),
    });
}

async function remove(imageIds: string[]): Promise<void> {
    const result = await removeImages(props.serviceId, imageIds);
    selectedIds.value = new Set();
    reload();
    reloadService();
    if (result.removedCount > 0) {
        toast.add({
            severity: "success",
            summary: interpolate(
                $ngettext(
                    "Removed %{count} image",
                    "Removed %{count} images",
                    result.removedCount,
                ),
                { count: result.removedCount },
            ),
            life: TOAST_LIFE_MS,
        });
    }
    if (result.keptCount > 0) {
        toast.add({
            severity: "error",
            summary: interpolate(
                $ngettext(
                    "%{count} image wasn't removed",
                    "%{count} images weren't removed",
                    result.keptCount,
                ),
                { count: result.keptCount },
            ),
            detail: result.reasons.join(" "),
            life: TOAST_LIFE_MS,
        });
    }
}
</script>

<template>
    <div class="images-tab">
        <section
            class="images-main"
            :aria-label="$gettext('Images')"
        >
            <Message
                v-if="error"
                severity="error"
            >
                {{ error }}
            </Message>
            <Skeleton
                v-else-if="isLoading && images.length === 0"
                height="20rem"
            />
            <template v-else>
                <div
                    v-if="addedMessage"
                    class="added-banner"
                    role="status"
                >
                    <strong>{{ addedMessage }}</strong>
                    <button
                        class="dismiss"
                        type="button"
                        @click="lastAdded = null"
                    >
                        {{ $gettext("Dismiss") }}
                    </button>
                </div>
                <ImagesToolbar
                    v-if="layout.hasToolbar"
                    v-model:search="search"
                    v-model:missing-key="missingKey"
                    v-model:section-id="sectionId"
                    :total="images.length"
                    :complete-count="completeCount"
                    :missing-chips="missingChips"
                    :section-options="sectionOptions"
                />
                <SingleImage
                    v-if="band === 'one'"
                    :name="
                        firstImage
                            ? textIn(firstImage.label, current) ||
                              firstImage.file_name
                            : null
                    "
                    :details="firstImageDetails"
                    :thumbnail-url="firstThumbnailUrl"
                    :can-add="!isReadOnly"
                    @add-requested="requestAdd($event.files)"
                    @image-viewed="firstImage && view(firstImage.id)"
                />
                <template v-else>
                    <ResultsBar
                        :shown-count="shownImages.length"
                        :total="images.length"
                        :selected-count="selectedIds.size"
                        :filter-label="filterLabel"
                        :hint="hint"
                        :can-edit="!isReadOnly"
                        :is-editing-together="isEditingTogether"
                        @add-requested="requestAdd([])"
                        @filter-cleared="clearFilter"
                        @move-requested="moveDialogVisible = true"
                        @remove-requested="requestRemove"
                        @all-selected="selectAllShown"
                        @selection-cleared="clearSelectionFromBar"
                        @edit-together-requested="editTogether"
                    />
                    <p
                        v-if="shownImages.length === 0"
                        class="no-match"
                    >
                        {{ $gettext("No images match.") }}
                    </p>
                    <ImageGrid
                        v-else
                        ref="imageGrid"
                        :images="gridImages"
                        :fields="fields"
                        :selected-ids="selectedIds"
                        :card-min-width="layout.cardMinWidth"
                        :aspect-ratio="layout.aspectRatio"
                        :thumbnail-size="layout.thumbnailSize"
                        :can-drag="canDrag"
                        :show-add-tile="
                            band !== 'many' && !isFiltered && !isReadOnly
                        "
                        :remaining-count="
                            shownImages.length - gridImages.length
                        "
                        @selection-toggled="toggleFromCard($event.imageId)"
                        @image-opened="openImage($event.imageId)"
                        @image-viewed="view($event.imageId)"
                        @image-dropped="
                            dropImage($event.draggedId, $event.targetId)
                        "
                        @add-requested="requestAdd($event.files)"
                        @more-requested="drawMore"
                    />
                    <p
                        v-if="isReadOnly"
                        class="read-only-hint"
                    >
                        {{
                            $gettext(
                                "Partner’s service: browse, filter and select. Order, labels and metadata come from the partner.",
                            )
                        }}
                    </p>
                    <MoveImagesDialog
                        v-model:visible="moveDialogVisible"
                        :count="selectedIds.size"
                        :last-position="
                            lastMovePosition(images.length, selectedIds.size)
                        "
                        @moved="moveSelected($event.position)"
                    />
                </template>
            </template>
            <AddImagesDialog
                v-model:visible="addDialogVisible"
                :service-id="props.serviceId"
                :service-title="serviceTitle"
                :service-rights="service?.rights ?? ''"
                :service-server-id="service?.image_server ?? null"
                :image-count="images.length"
                :selected-position="selectedPosition"
                :has-sections="sections.length > 0"
                :initial-files="filesToAdd"
                @added="showAdded"
            />
        </section>
        <SidePanel
            v-if="!error && images.length > 0"
            v-model:hidden="isPanelHidden"
            :class="{ editing: isPanelWide }"
            :label="$gettext('Image metadata')"
            :rail-label="$gettext('Selection')"
            :rail-marked="false"
            :hide-title="
                $gettext('Hide this panel, to give the images more room')
            "
        >
            <ImageEditPanel
                v-if="editedImage"
                ref="imageEditPanel"
                :key="editedImage.id"
                :service-id="props.serviceId"
                :image="editedImage"
                :total="images.length"
                :other-fields="otherFields"
                :values="fieldValues.get(editedImage.id)"
                :shows-page-mode="isPagedService(service)"
                :read-only="isReadOnly"
                :can-step="canStep"
                :has-previous="previousImage !== null"
                :has-next="nextImage !== null"
                :step-filter="stepFilter"
                :step-index="stepIndex + 1"
                :step-count="shownImages.length"
                :done-count="missingDoneCount"
                :left-count="missingLeftCount"
                :preview-url="previewUrl"
                :previous-position="previousImage?.position ?? null"
                :previous-summary="previousSummary"
                :can-close="band !== 'one'"
                :selected-count="selectedIds.size"
                @image-saved="keepSaved($event.image)"
                @step-requested="step($event.direction)"
                @image-viewed="view(editedImage.id)"
                @panel-closed="clearSelection"
                @edit-together-requested="editTogether"
                @field-value-saved="
                    applyFieldValue(
                        $event.imageId,
                        $event.fieldId,
                        $event.value,
                    )
                "
            />
            <SelectionPanel
                v-else-if="selectedImages.length > 1 && isReadOnly"
                :count="selectedImages.length"
            />
            <BulkEditPanel
                v-else-if="selectedImages.length > 1"
                :service-id="props.serviceId"
                :images="selectedImages"
                :other-fields="otherFields"
                :field-values="fieldValues"
                :back-label="backLabel"
                @image-saved="applyImage($event.image)"
                @back-requested="backToOpenImage"
                @image-unselected="toggleSelected($event.imageId)"
                @field-value-saved="
                    applyFieldValue(
                        $event.imageId,
                        $event.fieldId,
                        $event.value,
                    )
                "
            />
            <FieldCoverage
                v-else
                :rows="coverageRows"
                :total="images.length"
                :intro="coverageIntro"
                @missing-shown="missingKey = $event.key"
            />
        </SidePanel>
    </div>
</template>

<style scoped>
.images-tab {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    min-block-size: 0;
}

.images-tab .images-main {
    display: flex;
    flex: 999 1 56rem;
    flex-direction: column;
    gap: 1.4rem;
    min-inline-size: 0;
    padding: 1.8rem 2.4rem;
}

/* Wider while it edits, for the image panel's preview, summary box and
   Save and next; bulk edit matches it so switching doesn't reflow the
   grid. Coverage keeps the usual width. */
.images-tab .side-panel.editing {
    flex-basis: 50rem;
    max-inline-size: 50rem;
}

.images-tab .added-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
    padding: 1rem 1.4rem;
    border-radius: 0.4rem;
    background: var(--iiif-live-background);
    color: var(--iiif-live-color);
}

.images-tab .added-banner strong {
    flex: 1 1 auto;
    font-weight: 600;
}

.images-tab .added-banner .dismiss {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
}

.images-tab .read-only-hint {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.images-tab .no-match {
    padding: 2.4rem;
    color: var(--p-text-muted-color);
    text-align: center;
}
</style>
