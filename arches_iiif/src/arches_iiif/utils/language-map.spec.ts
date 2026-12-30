import { describe, expect, it } from "vitest";

import {
    editableText,
    editedLanguage,
    languageName,
    languagesIn,
    otherLanguageHint,
    shownLanguage,
    singleLanguageMap,
    textIn,
    withEditedText,
    withShownText,
} from "@/arches_iiif/utils/language-map.ts";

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

describe("shownLanguage", () => {
    it("names the language textIn reads", () => {
        expect(shownLanguage({ fr: ["Registre"], en: ["Ledger"] }, "en")).toBe(
            "en",
        );
        expect(shownLanguage({ none: ["42"], fr: ["Registre"] }, "en")).toBe(
            "none",
        );
        expect(shownLanguage({ en: [], fr: ["Registre"] }, "en")).toBe("fr");
    });

    it("gives the requested language for an empty map", () => {
        expect(shownLanguage({}, "en")).toBe("en");
    });
});

describe("withShownText", () => {
    it("replaces the shown language and keeps the others", () => {
        expect(
            withShownText({ fr: ["Registre"], none: ["42"] }, "en", " 43 "),
        ).toEqual({ fr: ["Registre"], none: ["43"] });
    });

    it("adds the requested language to an empty map", () => {
        expect(withShownText({}, "en", "Ledger")).toEqual({ en: ["Ledger"] });
    });

    it("removes the shown language for blank text", () => {
        expect(
            withShownText({ en: ["Ledger"], fr: ["Registre"] }, "en", " "),
        ).toEqual({ fr: ["Registre"] });
    });
});

describe("languageName", () => {
    it("names a language in the display language", () => {
        expect(languageName("en", "en")).toBe("English");
    });

    it("gives the code back when it can't name it", () => {
        expect(languageName("not a language", "en")).toBe("not a language");
        expect(languageName("xx", "en")).toBe("xx");
    });
});

describe("editedLanguage", () => {
    it("is the editing language when the value has it", () => {
        expect(editedLanguage({ en: ["Ledger"], none: ["MS 42"] }, "en")).toBe(
            "en",
        );
    });

    it("is the value with no language before any other", () => {
        expect(
            editedLanguage({ none: ["MS 42"], fr: ["Registre"] }, "en"),
        ).toBe("none");
    });

    it("is the editing language even when only others have text", () => {
        expect(editedLanguage({ fr: ["Registre"] }, "en")).toBe("en");
        expect(editedLanguage({ en: [] }, "en")).toBe("en");
    });
});

describe("editableText and withEditedText", () => {
    it("show and change only the edited language", () => {
        const value = { en: ["Ledger"], fr: ["Registre"] };

        expect(editableText(value, "es")).toBe("");
        expect(withEditedText(value, "es", " Libro ")).toEqual({
            en: ["Ledger"],
            fr: ["Registre"],
            es: ["Libro"],
        });
        expect(editableText(value, "fr")).toBe("Registre");
        expect(withEditedText(value, "fr", "")).toEqual({ en: ["Ledger"] });
    });
});

describe("otherLanguageHint", () => {
    it("names another language's text when the edited one is empty", () => {
        expect(otherLanguageHint({ fr: ["Registre"] }, "en", "en")).toBe(
            "Registre (French)",
        );
    });

    it("is blank when there is text, or nothing anywhere", () => {
        expect(otherLanguageHint({ en: ["Ledger"] }, "en", "en")).toBe("");
        expect(otherLanguageHint({ en: [] }, "es", "en")).toBe("");
    });
});

describe("languagesIn", () => {
    it("lists each language with text once, leaving out none", () => {
        expect(
            languagesIn([
                { en: ["Ledger"], none: ["42"] },
                { fr: ["Registre"], en: ["Accounts"], es: [] },
            ]),
        ).toEqual(["en", "fr"]);
    });
});
