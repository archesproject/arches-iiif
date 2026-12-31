import { describe, expect, it } from "vitest";

import {
    fieldRowErrors,
    fieldRowsOf,
    fieldSteps,
    newFieldRow,
} from "@/arches_iiif/ServicePage/DetailsTab/fields-draft.ts";

import type { FieldRow } from "@/arches_iiif/ServicePage/DetailsTab/fields-draft.ts";
import type { FieldDefinition, FieldLevel } from "@/arches_iiif/types.ts";

function makeField(
    id: string,
    level: FieldLevel,
    label: FieldDefinition["label"],
): FieldDefinition {
    return {
        id,
        level,
        label,
        position: 1,
        filled_count: 0,
        created_at: "",
        updated_at: "",
    };
}

const COLLECTOR = makeField("collector", "service", {
    en: ["Collector"],
    fr: ["Collecteur"],
});
const BOX = makeField("box", "image", { en: ["Box"] });
const VALUES = new Map([["collector", { en: ["A. Smith"], fr: ["A. S."] }]]);

function rows(): FieldRow[] {
    return fieldRowsOf([COLLECTOR, BOX], VALUES, "en", "en");
}

describe("fieldRowsOf", () => {
    it("makes a row per field in the editing language, hinting at others", () => {
        expect(fieldRowsOf([COLLECTOR, BOX], VALUES, "fr", "en")).toEqual([
            {
                key: "collector",
                fieldId: "collector",
                level: "service",
                name: "Collecteur",
                value: "A. S.",
                isDeleted: false,
                nameHint: "",
                valueHint: "",
            },
            {
                key: "box",
                fieldId: "box",
                level: "image",
                name: "",
                value: "",
                isDeleted: false,
                nameHint: "Box (English)",
                valueHint: "",
            },
        ]);
    });
});

describe("newFieldRow", () => {
    it("starts blank, with a key of its own", () => {
        expect(newFieldRow("section", 3)).toEqual({
            key: "new-3",
            fieldId: null,
            level: "section",
            name: "",
            value: "",
            isDeleted: false,
            nameHint: "",
            valueHint: "",
        });
    });
});

describe("fieldRowErrors", () => {
    it("asks for a name where one is needed", () => {
        const edited = [
            ...rows().map((row) =>
                row.key === "box" ? { ...row, name: " " } : row,
            ),
            { ...newFieldRow("service", 1), value: "12" },
            newFieldRow("image", 2),
            { ...newFieldRow("image", 3), isDeleted: true },
        ];

        expect(fieldRowErrors(edited, "Name it")).toEqual({
            box: "Name it",
            "new-1": "Name it",
        });
    });
});

describe("fieldSteps", () => {
    it("takes no steps without edits", () => {
        expect(fieldSteps(rows(), [COLLECTOR, BOX], VALUES, "en")).toEqual([]);
    });

    it("deletes, then renames and sets values, then creates", () => {
        const [collector, box] = rows();
        const edited = [
            { ...collector, name: "Collected by", value: "B. Jones" },
            { ...box, isDeleted: true },
            { ...newFieldRow("service", 1), name: "Accession", value: "12" },
            { ...newFieldRow("image", 2), name: "Shelf", value: "" },
            { ...newFieldRow("image", 3), name: "Gone", isDeleted: true },
            newFieldRow("image", 4),
        ];

        expect(fieldSteps(edited, [COLLECTOR, BOX], VALUES, "en")).toEqual([
            { kind: "delete", key: "box", fieldId: "box" },
            {
                kind: "rename",
                key: "collector",
                fieldId: "collector",
                label: { en: ["Collected by"], fr: ["Collecteur"] },
            },
            {
                kind: "value",
                key: "collector",
                fieldId: "collector",
                value: { en: ["B. Jones"], fr: ["A. S."] },
            },
            {
                kind: "create",
                key: "new-1",
                level: "service",
                label: { en: ["Accession"] },
                value: { en: ["12"] },
            },
            {
                kind: "create",
                key: "new-2",
                level: "image",
                label: { en: ["Shelf"] },
                value: {},
            },
        ]);
    });

    it("sets a service field's first value", () => {
        const accession = makeField("accession", "service", { en: ["No."] });
        const edited = fieldRowsOf([accession], new Map(), "en", "en").map(
            (row) => ({
                ...row,
                value: "12",
            }),
        );

        expect(fieldSteps(edited, [accession], new Map(), "en")).toEqual([
            {
                kind: "value",
                key: "accession",
                fieldId: "accession",
                value: { en: ["12"] },
            },
        ]);
    });
});
