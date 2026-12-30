<script setup lang="ts">
import { computed, ref, toRef, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Message from "openvue/message";
import Skeleton from "openvue/skeleton";
import { useConfirm } from "openvue/useconfirm";
import { useToast } from "openvue/usetoast";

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
    MissingChip,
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
const { reload: reloadService } = useService();
const {
    images,
    imageFields,
    filledFields,
    sections,
    isLoading,
    error,
    reload,
    showOrder,
} = useServiceImages(toRef(props, "serviceId"));
const fields = useMetadataFields(imageFields, filledFields);

const search = ref("");
const missingKey = ref<string | null>(null);
const sectionId = ref<string | null>(null);
const selectedIds = ref(new Set<string>());
const page = ref(0);
const isMoving = ref(false);
const moveDialogVisible = ref(false);

const band = computed(() => sizeBand(images.value.length));
const layout = computed(() => BAND_LAYOUTS[band.value]);

const isFiltered = computed(
    (): boolean =>
        search.value.trim() !== "" ||
        missingKey.value !== null ||
        sectionId.value !== null,
);

const shownImages = computed(() =>
    filterImages(
        images.value,
        {
            search: search.value,
            missingKey: missingKey.value,
            sectionId: sectionId.value,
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

const sectionOptions = computed((): SectionOption[] =>
    sections.value.map((section) => ({
        value: section.id,
        label:
            SECTION_INDENT.repeat(sectionDepth(section)) + sectionName(section),
    })),
);

const filterLabel = computed((): string => {
    const parts: string[] = [];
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

const firstImageDetails = computed((): string =>
    firstImage.value
        ? interpolate($gettext("%{file} · %{width} × %{height}"), {
              file: firstImage.value.file_name,
              width: firstImage.value.width,
              height: firstImage.value.height,
          })
        : "",
);

watch([search, missingKey, sectionId], () => {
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
    <section
        class="images-tab"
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
                :thumbnail-url="
                    firstImage
                        ? thumbnailUrl(
                              firstImage.image_service_url,
                              layout.thumbnailSize,
                          )
                        : null
                "
            />
            <template v-else>
                <ResultsBar
                    :shown-count="shownImages.length"
                    :total="images.length"
                    :selected-count="selectedIds.size"
                    :filter-label="filterLabel"
                    :hint="hint"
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
    </section>
</template>

<style scoped>
.images-tab {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
}

.images-tab .no-match {
    padding: 2.4rem;
    color: var(--p-text-muted-color);
    text-align: center;
}
</style>
