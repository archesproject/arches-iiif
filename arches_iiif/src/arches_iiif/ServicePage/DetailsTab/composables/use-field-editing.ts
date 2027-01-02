import { computed, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import {
    createField,
    deleteField,
    renameField,
    setFieldValue,
} from "@/arches_iiif/api.ts";
import {
    fieldRowErrors,
    fieldRowsOf,
    fieldSteps,
    newFieldRow,
} from "@/arches_iiif/ServicePage/DetailsTab/fields-draft.ts";

import type { ComputedRef, Ref } from "vue";

import type {
    FieldRow,
    FieldStep,
} from "@/arches_iiif/ServicePage/DetailsTab/fields-draft.ts";
import type {
    FieldDefinition,
    FieldLevel,
    LanguageMap,
} from "@/arches_iiif/types.ts";

type ValuesByField = Map<string, LanguageMap>;

export interface FieldEditing {
    rows: Ref<FieldRow[]>;
    // Rows that can't be saved, by key.
    errors: ComputedRef<Record<string, string>>;
    hasChanges: ComputedRef<boolean>;
    add: (level: FieldLevel) => void;
    // Marks a saved field to be deleted on Save, or drops a new one.
    remove: (key: string) => void;
    restore: (key: string) => void;
    // Puts every row back as saved, dropping new ones.
    reset: () => void;
    // Runs the steps in order. Resolves to "" when all were saved, or to
    // what stopped it; the steps already done stay done.
    save: () => Promise<string>;
}

function errorText(caught: unknown): string {
    return caught instanceof Error ? caught.message : String(caught);
}

// The Other fields of the Details tab, edited as a draft. The field lists
// and the service's values are those the tab loaded; saving updates them
// as each step is done.
export function useFieldEditing(
    serviceId: Ref<string>,
    fieldLists: Record<FieldLevel, Ref<FieldDefinition[]>>,
    serviceValues: Ref<ValuesByField>,
    // The language the rows edit.
    language: Ref<string>,
): FieldEditing {
    const { $gettext, interpolate, current } = useGettext();

    const rows = ref<FieldRow[]>([]);
    let added = 0;
    // The service the rows were made for. Another service's fields always
    // replace them: compared with its fields, the old rows would look like
    // edits.
    let rowsServiceId: string | null = null;

    const fields = computed((): FieldDefinition[] => [
        ...fieldLists.service.value,
        ...fieldLists.image.value,
        ...fieldLists.section.value,
    ]);

    const steps = computed((): FieldStep[] =>
        fieldSteps(
            rows.value,
            fields.value,
            serviceValues.value,
            language.value,
        ),
    );

    const errors = computed((): Record<string, string> =>
        fieldRowErrors(rows.value, $gettext("Give the field a name.")),
    );

    const hasChanges = computed(
        (): boolean =>
            steps.value.length > 0 || Object.keys(errors.value).length > 0,
    );

    // Loaded fields, or ones a save changed, show as they are unless there
    // are edits still to save. Leaving a service with edits asks first, so
    // another service's fields always show as they are.
    watch(
        [fields, serviceValues, language],
        () => {
            if (rowsServiceId !== serviceId.value || !hasChanges.value) {
                reset();
            }
        },
        { immediate: true },
    );

    function reset(): void {
        rowsServiceId = serviceId.value;
        rows.value = fieldRowsOf(
            fields.value,
            serviceValues.value,
            language.value,
            current,
        );
    }

    function changeRow(key: string, changes: Partial<FieldRow>): void {
        rows.value = rows.value.map((row) =>
            row.key === key ? { ...row, ...changes } : row,
        );
    }

    function add(level: FieldLevel): void {
        added += 1;
        rows.value = [...rows.value, newFieldRow(level, added)];
    }

    function remove(key: string): void {
        const row = rows.value.find((each) => each.key === key) as FieldRow;
        if (row.fieldId === null) {
            rows.value = rows.value.filter((each) => each.key !== key);
        } else {
            changeRow(key, { isDeleted: true });
        }
    }

    function restore(key: string): void {
        changeRow(key, { isDeleted: false });
    }

    function replaceField(changed: FieldDefinition): void {
        const list = fieldLists[changed.level];
        list.value = list.value.some((field) => field.id === changed.id)
            ? list.value.map((field) =>
                  field.id === changed.id ? changed : field,
              )
            : [...list.value, changed];
    }

    function applyValue(fieldId: string, value: LanguageMap): void {
        const values = new Map(serviceValues.value);
        if (Object.keys(value).length > 0) {
            values.set(fieldId, value);
        } else {
            values.delete(fieldId);
        }
        serviceValues.value = values;
    }

    async function setValue(
        fieldId: string,
        value: LanguageMap,
    ): Promise<void> {
        await setFieldValue(serviceId.value, fieldId, value);
        applyValue(fieldId, value);
    }

    async function run(step: FieldStep): Promise<void> {
        if (step.kind === "delete") {
            await deleteField(serviceId.value, step.fieldId);
            const row = rows.value.find((each) => each.key === step.key);
            const list = fieldLists[(row as FieldRow).level];
            list.value = list.value.filter(
                (field) => field.id !== step.fieldId,
            );
            rows.value = rows.value.filter((each) => each.key !== step.key);
            applyValue(step.fieldId, {});
        } else if (step.kind === "rename") {
            replaceField(
                await renameField(serviceId.value, step.fieldId, step.label),
            );
        } else if (step.kind === "value") {
            await setValue(step.fieldId, step.value);
        } else {
            const created = await createField(
                serviceId.value,
                step.level,
                step.label,
            );
            // From here the row is a saved field, so a failed value is
            // left as a change to that field.
            changeRow(step.key, { fieldId: created.id });
            replaceField(created);
            if (Object.keys(step.value).length > 0) {
                await setValue(created.id, step.value);
            }
        }
    }

    function stepName(step: FieldStep): string {
        const row = rows.value.find((each) => each.key === step.key);
        return row?.name.trim() || $gettext("Untitled field");
    }

    async function save(): Promise<string> {
        for (const step of steps.value) {
            try {
                await run(step);
            } catch (caught) {
                return interpolate(
                    $gettext("The field “%{field}” wasn't saved: %{reason}"),
                    { field: stepName(step), reason: errorText(caught) },
                );
            }
        }
        return "";
    }

    return { rows, errors, hasChanges, add, remove, restore, reset, save };
}
