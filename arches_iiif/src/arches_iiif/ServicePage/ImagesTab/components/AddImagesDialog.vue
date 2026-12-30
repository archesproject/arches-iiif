<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Checkbox from "openvue/checkbox";
import Dialog from "openvue/dialog";
import InputText from "openvue/inputtext";
import Message from "openvue/message";
import RadioButton from "openvue/radiobutton";
import Select from "openvue/select";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";
import UploadList from "@/arches_iiif/ServicePage/ImagesTab/components/UploadList.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { useRightsOptions } from "@/arches_iiif/composables/use-rights-options.ts";
import { isValidDate } from "@/arches_iiif/ServicePage/ImagesTab/image-drafts.ts";
import { uploadFiles } from "@/arches_iiif/ServicePage/ImagesTab/image-uploads.ts";

import type { RightsOption } from "@/arches_iiif/composables/use-rights-options.ts";
import type {
    AddedEvent,
    AddImagesRequest,
    UploadRow,
} from "@/arches_iiif/ServicePage/ImagesTab/types.ts";

const ADDED_EVENT = "added" as const;
const DATE_INPUT_ID = "add-images-date";
const LABELS_INPUT_ID = "add-images-labels";
const RIGHTS_INPUT_ID = "add-images-rights";
// The board's width, and room to spare on a narrow window.
const DIALOG_STYLE = { inlineSize: "64rem", maxInlineSize: "95vw" };

type Placement = "end" | "after";
type LabelChoice = "file-names" | "empty" | "pattern";

// Uploads image files into the service: where they go in the order and
// what they start with (boards Svc200Add, Svc200Added).
const props = defineProps<{
    serviceId: string;
    serviceTitle: string;
    // The service's rights URI, offered as the starting rights.
    serviceRights: string;
    imageCount: number;
    // The first selected image's position, or null with none selected.
    selectedPosition: number | null;
    hasSections: boolean;
    // Files dropped on the page before the dialog opened.
    initialFiles: File[];
}>();

const emit = defineEmits<{
    (event: typeof ADDED_EVENT, payload: AddedEvent): void;
}>();

const visible = defineModel<boolean>("visible", { required: true });

const { $gettext, $ngettext, interpolate, current } = useGettext();
const laterFeatures = useLaterFeatures();
const rightsOptions = useRightsOptions();

const rows = ref<UploadRow[]>([]);
const placement = ref<Placement>("end");
const labelChoice = ref<LabelChoice>("file-names");
const rights = ref("");
const date = ref("");
const isUploading = ref(false);
const failedCount = ref(0);
// The service as it was when the dialog opened: the tab reloads after an
// add, and the choices should still say what was done.
const openedImageCount = ref(0);
const openedSelection = ref<number | null>(null);
let nextKey = 0;

// Once some files failed, the dialog only reports: no more changes.
const isLocked = computed(
    (): boolean => isUploading.value || failedCount.value > 0,
);

const waitingRows = computed(() =>
    rows.value.filter((row) => row.state === "waiting"),
);

const endLabel = computed((): string =>
    openedImageCount.value > 0
        ? interpolate($gettext("At the end, after image #%{position}"), {
              position: openedImageCount.value,
          })
        : $gettext("At the start"),
);

const afterLabel = computed((): string =>
    openedSelection.value === null
        ? $gettext("After the selected image (select one first)")
        : interpolate($gettext("After image #%{position} (selected)"), {
              position: openedSelection.value,
          }),
);

const labelOptions = computed(() => [
    { value: "file-names", label: $gettext("File names"), disabled: false },
    { value: "empty", label: $gettext("Leave empty"), disabled: false },
    {
        value: "pattern",
        label: $gettext("A pattern from sections (with the Sections tab)"),
        disabled: true,
    },
]);

// The service's own rights come first, as the starting choice.
const shownRightsOptions = computed((): RightsOption[] => {
    const options = rightsOptions(props.serviceRights);
    const own = options.find(
        (option) => option.value !== "" && option.value === props.serviceRights,
    );
    if (!own) {
        return options;
    }
    return [
        {
            value: own.value,
            label: interpolate($gettext("Same as the service (%{rights})"), {
                rights: own.label,
            }),
        },
        ...options.filter((option) => option !== own),
    ];
});

const dateError = computed((): string =>
    isValidDate(date.value)
        ? ""
        : $gettext(
              "Use a year, a year and month, or a full date, such as 1921, 1921-03 or 1921-03-15.",
          ),
);

const canAdd = computed(
    (): boolean =>
        waitingRows.value.length > 0 &&
        dateError.value === "" &&
        !isUploading.value,
);

const addLabel = computed((): string =>
    interpolate(
        $ngettext(
            "Add %{count} image",
            "Add %{count} images",
            waitingRows.value.length,
        ),
        { count: waitingRows.value.length },
    ),
);

watch(
    visible,
    (isVisible) => {
        if (isVisible) {
            reset();
        }
    },
    { immediate: true },
);

function reset(): void {
    rows.value = [];
    addFiles(props.initialFiles);
    openedImageCount.value = props.imageCount;
    openedSelection.value = props.selectedPosition;
    placement.value = props.selectedPosition === null ? "end" : "after";
    labelChoice.value = "file-names";
    rights.value = props.serviceRights;
    date.value = "";
    failedCount.value = 0;
}

function addFiles(files: File[]): void {
    rows.value = [
        ...rows.value,
        ...files.map((file): UploadRow => ({
            key: nextKey++,
            file,
            state: "waiting",
            sent: 0,
            reason: "",
        })),
    ];
}

function removeFile(key: number): void {
    rows.value = rows.value.filter((row) => row.key !== key);
}

function updateRow(changed: UploadRow): void {
    rows.value = rows.value.map((row) =>
        row.key === changed.key ? changed : row,
    );
}

async function add(): Promise<void> {
    const afterPosition =
        placement.value === "after" ? openedSelection.value : null;
    const request: AddImagesRequest = {
        afterPosition,
        labelsFromFileNames: labelChoice.value === "file-names",
        rights: rights.value,
        date: date.value,
    };
    isUploading.value = true;
    const outcome = await uploadFiles(
        props.serviceId,
        waitingRows.value,
        request,
        current,
        updateRow,
        $gettext("The upload stopped: check the connection and try again."),
    );
    isUploading.value = false;
    failedCount.value = outcome.failedCount;
    if (outcome.addedIds.length > 0) {
        emit(ADDED_EVENT, { imageIds: outcome.addedIds, afterPosition });
    }
    if (outcome.failedCount === 0) {
        visible.value = false;
    }
}
</script>

<template>
    <Dialog
        v-model:visible="visible"
        class="add-images-dialog"
        :style="DIALOG_STYLE"
        :modal="true"
        :closable="!isUploading"
        :header="
            interpolate($gettext('Add images to %{service}'), {
                service: props.serviceTitle,
            })
        "
    >
        <div class="add-images">
            <div
                class="sources"
                role="tablist"
                :aria-label="$gettext('Source')"
            >
                <button
                    class="source active"
                    role="tab"
                    type="button"
                    aria-selected="true"
                >
                    {{ $gettext("Upload files") }}
                </button>
                <LaterFeature :message="laterFeatures.otherSources">
                    <button
                        class="source"
                        role="tab"
                        type="button"
                        aria-selected="false"
                        :disabled="true"
                    >
                        {{ $gettext("From a IIIF manifest") }}
                    </button>
                </LaterFeature>
                <LaterFeature :message="laterFeatures.otherSources">
                    <button
                        class="source"
                        role="tab"
                        type="button"
                        aria-selected="false"
                        :disabled="true"
                    >
                        {{ $gettext("From image URLs") }}
                    </button>
                </LaterFeature>
            </div>

            <UploadList
                :rows="rows"
                :is-busy="isLocked"
                @files-added="addFiles($event.files)"
                @file-removed="removeFile($event.key)"
            />

            <fieldset
                class="placement"
                :disabled="isLocked"
            >
                <legend>{{ $gettext("Where they go") }}</legend>
                <label class="choice">
                    <RadioButton
                        v-model="placement"
                        name="add-images-placement"
                        value="end"
                    />
                    <span>{{ endLabel }}</span>
                </label>
                <label class="choice">
                    <RadioButton
                        v-model="placement"
                        name="add-images-placement"
                        value="after"
                        :disabled="openedSelection === null"
                    />
                    <span>{{ afterLabel }}</span>
                </label>
                <LaterFeature
                    v-if="props.hasSections"
                    :message="laterFeatures.sectionPlacement"
                >
                    <label class="choice">
                        <RadioButton
                            name="add-images-placement"
                            value="section"
                            :disabled="true"
                        />
                        <span>{{ $gettext("At the start of a section") }}</span>
                    </label>
                </LaterFeature>
                <LaterFeature :message="laterFeatures.sectionPlacement">
                    <label class="choice">
                        <Checkbox
                            :binary="true"
                            :model-value="false"
                            :disabled="true"
                        />
                        <span>{{ $gettext("Put them in a section") }}</span>
                    </label>
                </LaterFeature>
            </fieldset>

            <fieldset
                class="starting"
                :disabled="isLocked"
            >
                <legend>{{ $gettext("Start them with") }}</legend>
                <div class="field">
                    <label :id="`${LABELS_INPUT_ID}-label`">
                        {{ $gettext("Labels") }}
                    </label>
                    <Select
                        v-model="labelChoice"
                        :label-id="LABELS_INPUT_ID"
                        :aria-labelledby="`${LABELS_INPUT_ID}-label`"
                        option-label="label"
                        option-value="value"
                        :disabled="isLocked"
                        option-disabled="disabled"
                        :options="labelOptions"
                    />
                </div>
                <div class="field">
                    <label :id="`${RIGHTS_INPUT_ID}-label`">
                        {{ $gettext("Rights") }}
                    </label>
                    <Select
                        v-model="rights"
                        :label-id="RIGHTS_INPUT_ID"
                        :aria-labelledby="`${RIGHTS_INPUT_ID}-label`"
                        option-label="label"
                        option-value="value"
                        :disabled="isLocked"
                        :options="shownRightsOptions"
                    />
                </div>
                <div class="field">
                    <label :for="DATE_INPUT_ID">{{ $gettext("Date") }}</label>
                    <InputText
                        :id="DATE_INPUT_ID"
                        v-model="date"
                        :placeholder="$gettext('Fill in later')"
                        :invalid="dateError !== ''"
                        :aria-describedby="
                            dateError ? `${DATE_INPUT_ID}-error` : undefined
                        "
                    />
                </div>
                <Message
                    v-if="dateError"
                    :id="`${DATE_INPUT_ID}-error`"
                    class="date-error"
                    severity="error"
                    variant="simple"
                    size="small"
                >
                    {{ dateError }}
                </Message>
            </fieldset>

            <div class="footer">
                <span
                    v-if="failedCount > 0"
                    class="note failed"
                    role="alert"
                >
                    {{
                        interpolate(
                            $ngettext(
                                "%{count} file wasn't added; the reason is under it. The others were added.",
                                "%{count} files weren't added; the reasons are under them. The others were added.",
                                failedCount,
                            ),
                            { count: failedCount },
                        )
                    }}
                </span>
                <span
                    v-else
                    class="note"
                >
                    {{
                        $gettext(
                            "Afterwards the Images tab shows just the new images, so you can finish their metadata.",
                        )
                    }}
                </span>
                <Button
                    variant="outlined"
                    :label="
                        failedCount > 0 ? $gettext('Close') : $gettext('Cancel')
                    "
                    :disabled="isUploading"
                    @click="visible = false"
                />
                <Button
                    v-if="waitingRows.length > 0 || isUploading"
                    :label="addLabel"
                    :disabled="!canAdd"
                    :loading="isUploading"
                    @click="add"
                />
            </div>
        </div>
    </Dialog>
</template>

<style scoped>
.add-images {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
}

.add-images .sources {
    display: flex;
    gap: 1.8rem;
    border-block-end: 0.1rem solid var(--p-content-border-color);
}

.add-images .source {
    padding: 0.6rem 0;
    border: 0;
    border-block-end: 0.2rem solid transparent;
    background: none;
    color: var(--p-text-muted-color);
    font: inherit;
}

.add-images .source.active {
    border-block-end-color: var(--p-primary-color);
    color: var(--p-primary-color);
    font-weight: 600;
}

.add-images fieldset {
    margin: 0;
    padding: 0;
    border: 0;
}

.add-images legend {
    margin-block-end: 0.6rem;
    padding: 0;
    border: 0;
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.add-images .placement {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.6rem;
}

.add-images .choice {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    margin: 0;
    font-weight: 400;
    cursor: pointer;
}

.add-images .starting {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1.2rem;
}

.add-images .starting legend {
    grid-column: 1 / -1;
}

.add-images .field {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    min-inline-size: 0;
}

.add-images .field label {
    margin: 0;
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.add-images .date-error {
    grid-column: 1 / -1;
}

.add-images .footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.8rem;
}

.add-images .note {
    flex: 1 1 24rem;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.add-images .note.failed {
    color: var(--p-red-600);
}
</style>
