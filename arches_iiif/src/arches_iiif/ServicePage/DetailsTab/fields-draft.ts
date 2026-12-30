// The Details tab's Other fields as text, while they are edited, and the
// steps that save them. Each field is a row: a service field has a name and
// the service's value; an image or section field has a name only, its
// values being on the images or sections.

import { textIn, withShownText } from "@/arches_iiif/utils/language-map.ts";

import type {
    FieldDefinition,
    FieldLevel,
    LanguageMap,
} from "@/arches_iiif/types.ts";

export interface FieldRow {
    // The field's id, or a key of its own for a field not saved yet.
    key: string;
    fieldId: string | null;
    level: FieldLevel;
    name: string;
    // The service's value; unused for image and section fields.
    value: string;
    // Marked to be deleted when the draft is saved.
    isDeleted: boolean;
}

export type FieldStep =
    | { kind: "delete"; key: string; fieldId: string }
    | { kind: "rename"; key: string; fieldId: string; label: LanguageMap }
    | { kind: "value"; key: string; fieldId: string; value: LanguageMap }
    | {
          kind: "create";
          key: string;
          level: FieldLevel;
          label: LanguageMap;
          value: LanguageMap;
      };

const NEW_KEY_PREFIX = "new-";

export function fieldRowsOf(
    fields: FieldDefinition[],
    serviceValues: Map<string, LanguageMap>,
    language: string,
): FieldRow[] {
    return fields.map((field) => {
        const value = serviceValues.get(field.id);
        return {
            key: field.id,
            fieldId: field.id,
            level: field.level,
            name: textIn(field.label, language),
            value: value ? textIn(value, language) : "",
            isDeleted: false,
        };
    });
}

export function newFieldRow(level: FieldLevel, count: number): FieldRow {
    return {
        key: `${NEW_KEY_PREFIX}${count}`,
        fieldId: null,
        level,
        name: "",
        value: "",
        isDeleted: false,
    };
}

// A row left with nothing in it is dropped rather than saved.
function isEmptyNewRow(row: FieldRow): boolean {
    return (
        row.fieldId === null &&
        row.name.trim() === "" &&
        row.value.trim() === ""
    );
}

// The rows that can't be saved: one with a value or a field behind it
// needs a name. Keyed by row.
export function fieldRowErrors(
    rows: FieldRow[],
    nameNeeded: string,
): Record<string, string> {
    return Object.fromEntries(
        rows
            .filter(
                (row) =>
                    !row.isDeleted &&
                    !isEmptyNewRow(row) &&
                    row.name.trim() === "",
            )
            .map((row) => [row.key, nameNeeded]),
    );
}

// What saving the rows takes, in order: deletes first, then renames and
// values, then new fields with their values.
export function fieldSteps(
    rows: FieldRow[],
    fields: FieldDefinition[],
    serviceValues: Map<string, LanguageMap>,
    language: string,
): FieldStep[] {
    const byId = new Map(fields.map((field) => [field.id, field]));
    const deletes: FieldStep[] = [];
    const changes: FieldStep[] = [];
    const creates: FieldStep[] = [];
    for (const row of rows) {
        const field = row.fieldId ? byId.get(row.fieldId) : undefined;
        if (!field) {
            if (!row.isDeleted && !isEmptyNewRow(row)) {
                creates.push({
                    kind: "create",
                    key: row.key,
                    level: row.level,
                    label: withShownText({}, language, row.name),
                    value: withShownText({}, language, row.value),
                });
            }
            continue;
        }
        if (row.isDeleted) {
            deletes.push({ kind: "delete", key: row.key, fieldId: field.id });
            continue;
        }
        if (row.name.trim() !== textIn(field.label, language)) {
            changes.push({
                kind: "rename",
                key: row.key,
                fieldId: field.id,
                label: withShownText(field.label, language, row.name),
            });
        }
        const before = serviceValues.get(field.id) ?? {};
        if (
            field.level === "service" &&
            row.value.trim() !== textIn(before, language)
        ) {
            changes.push({
                kind: "value",
                key: row.key,
                fieldId: field.id,
                value: withShownText(before, language, row.value),
            });
        }
    }
    return [...deletes, ...changes, ...creates];
}
