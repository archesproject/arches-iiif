import { describe, expect, it } from "vitest";

import {
    EMPTY_DRAFT,
    dateText,
    draftFromImage,
    fieldValueChanges,
    hasBulkValues,
    imageChanges,
    isSameDraft,
    isValidDate,
    navDateFromText,
    withBulkValues,
} from "@/arches_iiif/ServicePage/image-drafts.ts";
import { makeImage } from "@/arches_iiif/test-utils.ts";

import type { ImageDraft } from "@/arches_iiif/ServicePage/types.ts";
import type { FieldDefinition, LanguageMap } from "@/arches_iiif/types.ts";

const CC_BY = "http://creativecommons.org/licenses/by/4.0/";

function makeField(id: string): FieldDefinition {
    return {
        id,
        level: "image",
        label: { en: [id] },
        position: 1,
        filled_count: 0,
        created_at: "",
        updated_at: "",
    };
}

function draftOf(changes: Partial<ImageDraft>): ImageDraft {
    return {
        label: "Page 1",
        summary: "A page",
        date: "1921-01-01",
        rights: CC_BY,
        fields: {},
        pageMode: "",
        ...changes,
    };
}

describe("dates", () => {
    it("shows the date part of a navDate", () => {
        expect(dateText("1921-03-15T00:00:00Z")).toBe("1921-03-15");
        expect(dateText("1921-03-14T18:00:00-06:00")).toBe("1921-03-15");
        expect(dateText("1921-03-15T00:00:00")).toBe("1921-03-15");
        expect(dateText(null)).toBe("");
    });

    it("accepts a year, a month or a day, or nothing", () => {
        for (const text of ["", " ", "1921", "1921-03", "1921-03-15"]) {
            expect(isValidDate(text)).toBe(true);
        }
        for (const text of ["21", "1921-13", "1921-03-32", "March 1921"]) {
            expect(isValidDate(text)).toBe(false);
        }
    });

    it("turns a date into the start of that period, in UTC", () => {
        expect(navDateFromText(" 1921 ")).toBe("1921-01-01T00:00:00Z");
        expect(navDateFromText("1921-03")).toBe("1921-03-01T00:00:00Z");
        expect(navDateFromText("1921-03-15")).toBe("1921-03-15T00:00:00Z");
        expect(navDateFromText("")).toBeNull();
    });
});

describe("draftFromImage", () => {
    it("holds each field as text in the user's language", () => {
        const values = new Map<string, LanguageMap>([
            ["specimen", { none: ["QZ-0118"] }],
        ]);

        expect(
            draftFromImage(
                makeImage(1, { label: { fr: ["Page"], en: ["Page 1"] } }),
                values,
                [makeField("specimen"), makeField("light")],
                "en",
            ),
        ).toEqual(draftOf({ fields: { specimen: "QZ-0118", light: "" } }));
    });

    it("handles an image without Other field values", () => {
        expect(
            draftFromImage(makeImage(1), undefined, [makeField("light")], "en")
                .fields,
        ).toEqual({ light: "" });
    });
});

describe("bulk values", () => {
    it("fills in only what the bulk form has", () => {
        const own = draftOf({
            fields: { light: "Daylight", lens: "5×" },
            pageMode: "non-paged",
        });
        const bulk = { ...EMPTY_DRAFT, rights: "x", fields: { lens: "10×" } };

        expect(withBulkValues(own, bulk)).toEqual(
            draftOf({
                rights: "x",
                fields: { light: "Daylight", lens: "10×" },
                pageMode: "non-paged",
            }),
        );
    });

    it("knows whether the bulk form has anything", () => {
        expect(hasBulkValues(EMPTY_DRAFT)).toBe(false);
        expect(hasBulkValues({ ...EMPTY_DRAFT, label: "  " })).toBe(false);
        expect(
            hasBulkValues({ ...EMPTY_DRAFT, fields: { light: "Daylight" } }),
        ).toBe(true);
    });

    it("compares drafts", () => {
        expect(isSameDraft(draftOf({}), draftOf({}))).toBe(true);
        expect(isSameDraft(draftOf({}), draftOf({ date: "1922" }))).toBe(false);
    });
});

describe("imageChanges", () => {
    it("edits a formatted summary without its <p>, and saves it with one", () => {
        const image = makeImage(1, {
            summary: { en: ["<p>A <b>page</b></p>"] },
        });
        const draft = draftFromImage(image, undefined, [], "en");

        expect(draft.summary).toBe("A <b>page</b>");
        expect(imageChanges(image, draft, "en")).toEqual({});
        expect(
            imageChanges(image, { ...draft, summary: "A <i>page</i>" }, "en"),
        ).toEqual({ summary: { en: ["<p>A <i>page</i></p>"] } });
    });

    it("is empty when nothing changed, ignoring spaces", () => {
        expect(
            imageChanges(makeImage(1), draftOf({ label: " Page 1 " }), "en"),
        ).toEqual({});
    });

    it("changes the shown language and keeps the others", () => {
        const image = makeImage(1, {
            label: { none: ["MS 42"], fr: ["Registre"] },
        });

        expect(
            imageChanges(
                image,
                draftOf({
                    label: "MS 43",
                    summary: "",
                    date: "1922",
                    rights: "",
                }),
                "en",
            ),
        ).toEqual({
            label: { fr: ["Registre"], none: ["MS 43"] },
            summary: {},
            nav_date: "1922-01-01T00:00:00Z",
            rights: "",
        });
    });

    it("sets the page mode, keeping the image's other behaviors", () => {
        const image = makeImage(1, { behavior: ["auto-advance"] });

        expect(
            imageChanges(image, draftOf({ pageMode: "facing-pages" }), "en"),
        ).toEqual({ behavior: ["auto-advance", "facing-pages"] });
        expect(
            draftFromImage(
                makeImage(1, { behavior: ["non-paged"] }),
                undefined,
                [],
                "en",
            ).pageMode,
        ).toBe("non-paged");
    });

    it("clears the date", () => {
        expect(imageChanges(makeImage(1), draftOf({ date: "" }), "en")).toEqual(
            { nav_date: null },
        );
    });
});

describe("fieldValueChanges", () => {
    it("lists changed values, with an empty map to remove one", () => {
        const values = new Map<string, LanguageMap>([
            ["specimen", { en: ["QZ-0118"] }],
            ["light", { en: ["Daylight"] }],
        ]);
        const draft = draftOf({
            fields: { specimen: "QZ-0118", light: "", lens: "5×" },
        });

        expect(fieldValueChanges(values, draft, "en")).toEqual([
            { fieldId: "light", value: {} },
            { fieldId: "lens", value: { en: ["5×"] } },
        ]);
    });

    it("handles an image without values", () => {
        expect(
            fieldValueChanges(
                undefined,
                draftOf({ fields: { lens: "5×" } }),
                "en",
            ),
        ).toEqual([{ fieldId: "lens", value: { en: ["5×"] } }]);
    });
});
