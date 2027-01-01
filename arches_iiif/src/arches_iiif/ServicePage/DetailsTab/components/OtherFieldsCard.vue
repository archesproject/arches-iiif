<script setup lang="ts">
import { computed, ref } from "vue";
import { useGettext } from "vue3-gettext";

import InputText from "openvue/inputtext";

import TrashButton from "@/arches_iiif/components/TrashButton.vue";
import DeleteFieldDialog from "@/arches_iiif/ServicePage/DetailsTab/components/DeleteFieldDialog.vue";

import type { FieldRow } from "@/arches_iiif/ServicePage/DetailsTab/fields-draft.ts";
import type { FieldLevel } from "@/arches_iiif/types.ts";

const ROW_CHANGED_EVENT = "row-changed" as const;
const ROW_ADDED_EVENT = "row-added" as const;
const ROW_REMOVED_EVENT = "row-removed" as const;
const ROW_RESTORED_EVENT = "row-restored" as const;
const MISSING_REQUESTED_EVENT = "missing-requested" as const;

interface RowChangedEvent {
    key: string;
    name?: string;
    value?: string;
}

interface RowEvent {
    key: string;
}

interface LevelEvent {
    level: FieldLevel;
}

interface MissingRequestedEvent {
    fieldId: string;
}

interface Column {
    level: FieldLevel;
    title: string;
    help: string;
    nameLabel: string;
    addLabel: string;
    rows: FieldRow[];
}

// The Other fields of the service (a name and the service's value each),
// and those every image and every section share (a name and how many have
// a value). Changes wait for the header's Save.
const props = defineProps<{
    rows: FieldRow[];
    // Rows that can't be saved, by key.
    errors: Record<string, string>;
    // How many images or sections have a value, by field id.
    filledCounts: Record<string, number>;
    imageCount: number;
    sectionCount: number;
    // A partner's service: the fields show but can't be changed.
    readOnly: boolean;
}>();

const emit = defineEmits<{
    (event: typeof ROW_CHANGED_EVENT, payload: RowChangedEvent): void;
    (event: typeof ROW_ADDED_EVENT, payload: LevelEvent): void;
    (event: typeof ROW_REMOVED_EVENT, payload: RowEvent): void;
    (event: typeof ROW_RESTORED_EVENT, payload: RowEvent): void;
    (
        event: typeof MISSING_REQUESTED_EVENT,
        payload: MissingRequestedEvent,
    ): void;
}>();

const { $gettext, $ngettext, interpolate } = useGettext();

// The row the delete dialog asks about.
const asking = ref<FieldRow | null>(null);

const columns = computed((): Column[] => {
    const rowsAt = (level: FieldLevel): FieldRow[] =>
        props.rows.filter((row) => row.level === level);
    return [
        {
            level: "service",
            title: $gettext("About this service"),
            help: "",
            nameLabel: $gettext("Field label"),
            addLabel: $gettext("+ Add field"),
            rows: rowsAt("service"),
        },
        {
            level: "image",
            title: $gettext("Fields on every image"),
            help: $gettext(
                "Shown under “Other fields” when editing an image, in bulk edit and as Missing filters.",
            ),
            nameLabel: $gettext("Image field name"),
            addLabel: $gettext("+ Add image field"),
            rows: rowsAt("image"),
        },
        {
            level: "section",
            title: $gettext("Fields on every section"),
            help: $gettext(
                "Shown under “Other fields” in each section on the Sections tab.",
            ),
            nameLabel: $gettext("Section field name"),
            addLabel: $gettext("+ Add section field"),
            rows: rowsAt("section"),
        },
    ];
});

const askingValues = computed((): string => {
    const row = asking.value as FieldRow;
    const count = filledOf(row);
    return row.level === "image"
        ? interpolate($ngettext("%{count} image", "%{count} images", count), {
              count,
          })
        : interpolate(
              $ngettext("%{count} section", "%{count} sections", count),
              { count },
          );
});

const isAsking = computed({
    get: (): boolean => asking.value !== null,
    // The dialog only ever closes itself.
    set: (): void => {
        asking.value = null;
    },
});

function filledOf(row: FieldRow): number {
    return row.fieldId ? props.filledCounts[row.fieldId] : 0;
}

function filledText(row: FieldRow): string {
    if (row.fieldId === null) {
        return $gettext("New");
    }
    const values = {
        count: filledOf(row),
        total: row.level === "image" ? props.imageCount : props.sectionCount,
    };
    return row.level === "image"
        ? interpolate($gettext("%{count} of %{total} filled"), values)
        : interpolate(
              $ngettext(
                  "%{count} of %{total} section",
                  "%{count} of %{total} sections",
                  values.total,
              ),
              values,
          );
}

// An image field some images lack opens the Images tab on them.
function canShowMissing(row: FieldRow): boolean {
    return (
        row.level === "image" &&
        row.fieldId !== null &&
        filledOf(row) < props.imageCount
    );
}

function rowName(row: FieldRow): string {
    return row.name.trim() || $gettext("Untitled field");
}

function askToRemove(row: FieldRow): void {
    if (row.level !== "service" && filledOf(row) > 0) {
        asking.value = row;
    } else {
        emit(ROW_REMOVED_EVENT, { key: row.key });
    }
}

function confirmRemove(): void {
    emit(ROW_REMOVED_EVENT, { key: (asking.value as FieldRow).key });
}
</script>

<template>
    <section
        class="other-fields-card"
        :aria-label="$gettext('Other fields')"
    >
        <h2>
            <span>{{ $gettext("Other fields") }}</span>
            <span class="muted">
                {{
                    $gettext(
                        "IIIF “metadata”: label and value pairs that viewers show in order",
                    )
                }}
            </span>
        </h2>
        <div class="columns">
            <div
                v-for="column in columns"
                :key="column.level"
                class="column"
                :class="`${column.level}-fields`"
            >
                <strong>{{ column.title }}</strong>
                <span
                    v-if="column.help"
                    class="muted"
                >
                    {{ column.help }}
                </span>
                <div
                    v-for="row in column.rows"
                    :key="row.key"
                    class="field-row"
                    :class="{ deleted: row.isDeleted }"
                >
                    <template v-if="row.isDeleted">
                        <span class="deleted-name">{{ rowName(row) }}</span>
                        <span class="muted">{{
                            $gettext("Deleted on Save")
                        }}</span>
                        <button
                            class="undo"
                            type="button"
                            @click="emit(ROW_RESTORED_EVENT, { key: row.key })"
                        >
                            {{ $gettext("Undo") }}
                        </button>
                    </template>
                    <template v-else>
                        <InputText
                            class="name"
                            :model-value="row.name"
                            :placeholder="
                                row.nameHint ||
                                (column.level === 'service'
                                    ? $gettext('Label')
                                    : $gettext('Field name'))
                            "
                            :aria-label="column.nameLabel"
                            :invalid="Boolean(props.errors[row.key])"
                            :readonly="props.readOnly"
                            @update:model-value="
                                emit(ROW_CHANGED_EVENT, {
                                    key: row.key,
                                    name: $event ?? '',
                                })
                            "
                        />
                        <InputText
                            v-if="column.level === 'service'"
                            class="value"
                            :model-value="row.value"
                            :placeholder="row.valueHint || $gettext('Value')"
                            :aria-label="$gettext('Field value')"
                            :readonly="props.readOnly"
                            @update:model-value="
                                emit(ROW_CHANGED_EVENT, {
                                    key: row.key,
                                    value: $event ?? '',
                                })
                            "
                        />
                        <button
                            v-else-if="canShowMissing(row)"
                            class="filled show-missing"
                            type="button"
                            :title="$gettext('Show the images without a value')"
                            @click="
                                emit(MISSING_REQUESTED_EVENT, {
                                    fieldId: row.fieldId as string,
                                })
                            "
                        >
                            {{ filledText(row) }}
                        </button>
                        <span
                            v-else
                            class="filled"
                        >
                            {{ filledText(row) }}
                        </span>
                        <TrashButton
                            v-if="!props.readOnly"
                            class="remove"
                            :label="
                                interpolate($gettext('Delete “%{field}”'), {
                                    field: rowName(row),
                                })
                            "
                            :tooltip="$gettext('Delete this field')"
                            @clicked="askToRemove(row)"
                        />
                        <span
                            v-if="props.errors[row.key]"
                            class="row-error"
                            role="alert"
                        >
                            {{ props.errors[row.key] }}
                        </span>
                    </template>
                </div>
                <button
                    v-if="!props.readOnly"
                    class="add-field"
                    type="button"
                    @click="emit(ROW_ADDED_EVENT, { level: column.level })"
                >
                    {{ column.addLabel }}
                </button>
            </div>
        </div>
        <DeleteFieldDialog
            v-model:visible="isAsking"
            :name="asking ? rowName(asking) : ''"
            :values-text="asking ? askingValues : ''"
            @confirmed="confirmRemove"
        />
    </section>
</template>

<style scoped>
.other-fields-card {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    padding: 1.6rem 2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.other-fields-card h2 {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.6rem;
    font-size: 1.5rem;
}

.other-fields-card .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    font-weight: 400;
}

/* The service's fields on the left; image and section fields stacked on
   the right. The first row fits the image fields and the second takes the
   rest, so a long service list doesn't push the section fields down. */
.other-fields-card .columns {
    display: grid;
    grid-template-rows: auto 1fr;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 2rem;
}

.other-fields-card .service-fields {
    grid-row: span 2;
}

.other-fields-card .column {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 0.6rem;
    font-size: 1.3rem;
}

.other-fields-card .field-row {
    display: grid;
    grid-template-columns: 1fr 10rem 2.8rem;
    align-items: center;
    gap: 0.8rem;
}

.other-fields-card .service-fields .field-row {
    grid-template-columns: 14rem 1fr 2.8rem;
    gap: 0.6rem;
}

.other-fields-card .service-fields .name {
    font-weight: 600;
}

.other-fields-card .field-row.deleted {
    grid-template-columns: 1fr auto auto;
}

.other-fields-card .deleted-name {
    color: var(--p-text-muted-color);
    text-decoration: line-through;
}

.other-fields-card .row-error {
    grid-column: 1 / -1;
    color: var(--p-red-700);
    font-size: 1.2rem;
}

.other-fields-card .filled {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    text-align: end;
}

.other-fields-card .show-missing,
.other-fields-card .undo,
.other-fields-card .add-field {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    cursor: pointer;
}

.other-fields-card .show-missing {
    font-size: 1.2rem;
}

.other-fields-card .undo {
    font-size: 1.2rem;
    font-weight: 600;
    text-decoration: underline;
}

.other-fields-card .add-field {
    align-self: flex-start;
    color: var(--p-primary-color);
    font-size: 1.2rem;
    text-decoration: underline;
}
</style>
