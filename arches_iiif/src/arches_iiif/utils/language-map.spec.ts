import { describe, expect, it } from "vitest";

import { singleLanguageMap, textIn } from "@/arches_iiif/utils/language-map.ts";

describe("textIn", () => {
    const value = { fr: ["Registre"], none: ["42"], en: ["Ledger", "Book"] };

    it("prefers the requested language", () => {
        expect(textIn(value, "en")).toBe("Ledger; Book");
    });

    it("falls back to no language, then the first language", () => {
        expect(textIn(value, "de")).toBe("42");
        expect(textIn({ fr: ["Registre"] }, "de")).toBe("Registre");
    });

    it("skips empty languages and handles an empty map", () => {
        expect(textIn({ en: [], fr: ["Registre"] }, "en")).toBe("Registre");
        expect(textIn({}, "en")).toBe("");
    });
});

describe("singleLanguageMap", () => {
    it("wraps trimmed text in the language", () => {
        expect(singleLanguageMap("  Ledger ", "en")).toEqual({
            en: ["Ledger"],
        });
    });

    it("gives an empty map for blank text", () => {
        expect(singleLanguageMap("   ", "en")).toEqual({});
    });
});
