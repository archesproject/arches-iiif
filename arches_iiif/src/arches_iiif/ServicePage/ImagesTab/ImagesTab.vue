<script setup lang="ts">
import { computed, ref, toRef, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Message from "openvue/message";
import Skeleton from "openvue/skeleton";
import { useConfirm } from "openvue/useconfirm";
import { useToast } from "openvue/usetoast";

import AddImagesDialog from "@/arches_iiif/ServicePage/ImagesTab/components/AddImagesDialog.vue";
import BulkEditPanel from "@/arches_iiif/ServicePage/ImagesTab/components/BulkEditPanel.vue";
import FieldCoverage from "@/arches_iiif/ServicePage/ImagesTab/components/FieldCoverage.vue";
import ImageEditPanel from "@/arches_iiif/ServicePage/ImagesTab/components/ImageEditPanel.vue";
import ImageGrid from "@/arches_iiif/ServicePage/ImagesTab/components/ImageGrid.vue";
import ImagePager from "@/arches_iiif/ServicePage/ImagesTab/components/ImagePager.vue";
import ImagesToolbar from "@/arches_iiif/ServicePage/ImagesTab/components/ImagesToolbar.vue";
import MoveImagesDialog from "@/arches_iiif/ServicePage/ImagesTab/components/MoveImagesDialog.vue";
import ResultsBar from "@/arches_iiif/ServicePage/ImagesTab/components/ResultsBar.vue";
import SingleImage from "@/arches_iiif/ServicePage/ImagesTab/components/SingleImage.vue";

import { reorderServiceImages } from "@/arches_iiif/api.ts";
import { useMetadataFields } from "@/arches_iiif/ServicePage/ImagesTab/composables/use-metadata-fields.ts";
import { useServiceImages } from "@/arches_iiif/ServicePage/ImagesTab/composables/use-service-images.ts";
import {
    countComplete,
    countMissing,
    filterImages,
} from "@/arches_iiif/ServicePage/ImagesTab/image-filters.ts";
import {
    dropOnto,
    lastMovePosition,
    moveToPosition,
} from "@/arches_iiif/ServicePage/ImagesTab/image-order.ts";
import { removeImages } from "@/arches_iiif/ServicePage/ImagesTab/image-removal.ts";
import {
    BAND_LAYOUTS,
    sizeBand,
} from "@/arches_iiif/ServicePage/ImagesTab/size-bands.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";
import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type {
    AddedEvent,
    CoverageRow,
    MissingChip,
    OtherField,
    SectionOption,
} from "@/arches_iiif/ServicePage/ImagesTab/types.ts";
import type { Section } from "@/arches_iiif/types.ts";

const TOAST_LIFE_MS = 6000;
const FILTER_JOINER = " · ";
// An em space: ordinary spaces would collapse in the list.
const SECTION_INDENT = "\u2003";

const props = defineProps<{
    serviceId: string;
}>();

const { $gettext, $ngettext, interpolate, current } = useGettext();
const confirm = useConfirm();
const toast = useToast();
const { service, reload: reloadService } = useService();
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

const search = ref("");
const missingKey = ref<string | null>(null);
const sectionId = ref<string | null>(null);
const selectedIds = ref(new Set<string>());
const page = ref(0);
const isMoving = ref(false);
const moveDialogVisible = ref(false);
const isPanelHidden = ref(false);
const addDialogVisible = ref(false);
const filesToAdd = ref<File[]>([]);
// The images the dialog just added, shown on their own until cleared.
const justAddedIds = ref<Set<string> | null>(null);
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

const isFiltered = computed(
    (): boolean =>
        search.value.trim() !== "" ||
        missingKey.value !== null ||
        sectionId.value !== null ||
        justAddedIds.value !== null,
);

const shownImages = computed(() =>
    filterImages(
        images.value,
        {
            search: search.value,
            missingKey: missingKey.value,
            sectionId: sectionId.value,
            onlyIds: justAddedIds.value,
        },
        fields.value,
        sections.value,
    ),
);

const pageCount = computed((): number => {
    const pageSize = layout.value.pageSize;
    return pageSize
        ? Math.max(1, Math.ceil(shownImages.value.length / pageSize))
        : 1;
});

const pageImages = computed(() => {
    const pageSize = layout.value.pageSize;
    return pageSize
        ? shownImages.value.slice(
              page.value * pageSize,
              (page.value + 1) * pageSize,
          )
        : shownImages.value;
});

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

const coverageIntro = computed((): string =>
    band.value === "few"
        ? $gettext(
              "Select an image to edit it; select several to edit them together.",
          )
        : $gettext("Every number is a link to the images missing that field."),
);

// In page order, so bulk edit goes through them as the grid shows them.
const selectedImages = computed(() =>
    images.value.filter((image) => selectedIds.value.has(image.id)),
);

// The image the side panel edits: the only image, or the one selected.
const editedImage = computed(() => {
    const candidates =
        band.value === "one" ? images.value : selectedImages.value;
    return candidates.length === 1 ? candidates[0] : null;
});

const otherFields = computed((): OtherField[] =>
    imageFields.value.map((field) => ({
        id: field.id,
        label: textIn(field.label, current) || $gettext("Untitled field"),
    })),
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

const filterLabel = computed((): string => {
    const parts: string[] = [];
    if (justAddedIds.value !== null) {
        parts.push($gettext("Just added"));
    }
    const field = fields.value.find(
        (candidate) => candidate.key === missingKey.value,
    );
    if (field) {
        parts.push(
            interpolate($gettext("Missing: %{field}"), { field: field.label }),
        );
    }
    const section = sections.value.find(
        (candidate) => candidate.id === sectionId.value,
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
    return parts.join(FILTER_JOINER);
});

const canDrag = computed(
    (): boolean => layout.value.canDrag && !isFiltered.value && !isMoving.value,
);

const hint = computed((): string => {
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

watch([search, missingKey, sectionId, justAddedIds], () => {
    page.value = 0;
    selectedIds.value = new Set();
});

watch(pageCount, (count) => {
    page.value = Math.min(page.value, count - 1);
});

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

function selectOnly(imageId: string): void {
    selectedIds.value = new Set([imageId]);
}

function clearFilter(): void {
    missingKey.value = null;
    sectionId.value = null;
    justAddedIds.value = null;
    lastAdded.value = null;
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
    justAddedIds.value = new Set(added.imageIds);
    lastAdded.value = added;
}

function orderedIds(): string[] {
    return images.value.map((image) => image.id);
}

async function saveOrder(order: string[]): Promise<void> {
    const previous = orderedIds();
    showOrder(order);
    isMoving.value = true;
    try {
        await reorderServiceImages(props.serviceId, order);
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
    void saveOrder(dropOnto(orderedIds(), draggedId, targetId));
}

function moveSelected(position: number): void {
    void saveOrder(moveToPosition(orderedIds(), selectedIds.value, position));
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
                    @add-requested="requestAdd($event.files)"
                />
                <template v-else>
                    <ResultsBar
                        :shown-count="shownImages.length"
                        :total="images.length"
                        :selected-count="selectedIds.size"
                        :filter-label="filterLabel"
                        :hint="hint"
                        @add-requested="requestAdd([])"
                        @filter-cleared="clearFilter"
                        @move-requested="moveDialogVisible = true"
                        @remove-requested="requestRemove"
                    />
                    <p
                        v-if="shownImages.length === 0"
                        class="no-match"
                    >
                        {{ $gettext("No images match.") }}
                    </p>
                    <ImageGrid
                        v-else
                        :images="pageImages"
                        :fields="fields"
                        :selected-ids="selectedIds"
                        :card-min-width="layout.cardMinWidth"
                        :aspect-ratio="layout.aspectRatio"
                        :thumbnail-size="layout.thumbnailSize"
                        :can-drag="canDrag"
                        :show-add-tile="band !== 'many' && !isFiltered"
                        @selection-toggled="toggleSelected($event.imageId)"
                        @image-opened="selectOnly($event.imageId)"
                        @image-dropped="
                            dropImage($event.draggedId, $event.targetId)
                        "
                        @add-requested="requestAdd($event.files)"
                    />
                    <ImagePager
                        v-if="pageCount > 1"
                        v-model:page="page"
                        :page-count="pageCount"
                        :shown-count="shownImages.length"
                    />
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
                :image-count="images.length"
                :selected-position="selectedPosition"
                :has-sections="sections.length > 0"
                :initial-files="filesToAdd"
                @added="showAdded"
            />
        </section>
        <button
            v-if="!error && images.length > 0 && isPanelHidden"
            class="panel-rail"
            type="button"
            :title="$gettext('Show the image panel')"
            :aria-label="$gettext('Show the image panel')"
            @click="isPanelHidden = false"
        >
            <i
                class="pi pi-angle-double-left"
                aria-hidden="true"
            />
            <span class="rail-label">{{ $gettext("Selection") }}</span>
        </button>
        <aside
            v-else-if="!error && images.length > 0"
            class="metadata-panel"
            :aria-label="$gettext('Image metadata')"
        >
            <button
                class="hide-panel"
                type="button"
                :title="
                    $gettext('Hide this panel, to give the images more room')
                "
                :aria-label="$gettext('Hide this panel')"
                @click="isPanelHidden = true"
            >
                <i
                    class="pi pi-angle-double-right"
                    aria-hidden="true"
                />
            </button>
            <ImageEditPanel
                v-if="editedImage"
                :key="editedImage.id"
                :service-id="props.serviceId"
                :image="editedImage"
                :total="images.length"
                :other-fields="otherFields"
                :values="fieldValues.get(editedImage.id)"
                @image-saved="applyImage($event.image)"
                @field-value-saved="
                    applyFieldValue(
                        $event.imageId,
                        $event.fieldId,
                        $event.value,
                    )
                "
            />
            <BulkEditPanel
                v-else-if="selectedImages.length > 1"
                :service-id="props.serviceId"
                :images="selectedImages"
                :other-fields="otherFields"
                :field-values="fieldValues"
                @image-saved="applyImage($event.image)"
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
        </aside>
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

.images-tab .metadata-panel {
    position: relative;
    display: flex;
    flex: 1 1 30rem;
    flex-direction: column;
    gap: 1.2rem;
    max-inline-size: 33rem;
    padding: 3.8rem 2rem 1.8rem;
    border-inline-start: 0.1rem solid var(--p-content-border-color);
    background: var(--p-content-background);
}

/* In the corner, where the boards put it, above the panel's content. */
.images-tab .hide-panel {
    position: absolute;
    inset-block-start: 0.8rem;
    inset-inline-end: 0.8rem;
    display: flex;
    align-items: center;
    justify-content: center;
    inline-size: 2.6rem;
    block-size: 2.6rem;
    padding: 0;
    border: 0;
    border-radius: 0.2rem;
    background: transparent;
    color: var(--p-text-muted-color);
    cursor: pointer;
}

.images-tab .panel-rail {
    display: flex;
    flex: none;
    flex-direction: column;
    align-items: center;
    gap: 1.2rem;
    inline-size: 3.6rem;
    padding: 1.4rem 0;
    border: 0;
    border-inline-start: 0.1rem solid var(--p-content-border-color);
    background: var(--p-content-background);
    color: var(--p-text-muted-color);
    font: inherit;
    cursor: pointer;
}

.images-tab .panel-rail .rail-label {
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
    writing-mode: vertical-rl;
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

.images-tab .no-match {
    padding: 2.4rem;
    color: var(--p-text-muted-color);
    text-align: center;
}
</style>
