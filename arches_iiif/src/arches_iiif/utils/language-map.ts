import type { LanguageMap } from "@/arches_iiif/types.ts";

const NO_LANGUAGE = "none";
const JOINER = "; ";

// The language textIn() reads: the given language, then "none" (no
// language, such as numbers), then the first language present. With nothing
// filled in, the given language.
export function shownLanguage(value: LanguageMap, language: string): string {
    const filled = Object.keys(value).filter((key) => value[key].length > 0);
    return (
        [language, NO_LANGUAGE].find((key) => filled.includes(key)) ??
        filled[0] ??
        language
    );
}

// One display string from a IIIF language map (see shownLanguage).
// Matches plain() in arches_iiif/manifests.py.
export function textIn(value: LanguageMap, language: string): string {
    return (value[shownLanguage(value, language)] ?? []).join(JOINER);
}

// The map with the shown text replaced: editing what textIn() showed changes
// that language and leaves the others. Blank text removes that language.
export function withShownText(
    value: LanguageMap,
    language: string,
    text: string,
): LanguageMap {
    const key = shownLanguage(value, language);
    const { [key]: _replaced, ...others } = value;
    const trimmed = text.trim();
    return trimmed ? { ...others, [key]: [trimmed] } : others;
}

// The language an editor edits: the editing language when the value has
// it, else the value with no language (numbers, codes), else the editing
// language, which typing then adds. Other languages are never edited in
// its place: they have their own tags.
export function editedLanguage(value: LanguageMap, language: string): string {
    const filled = (key: string): boolean => (value[key] ?? []).length > 0;
    return !filled(language) && filled(NO_LANGUAGE) ? NO_LANGUAGE : language;
}

// The text an editor shows (see editedLanguage).
export function editableText(value: LanguageMap, language: string): string {
    return (value[editedLanguage(value, language)] ?? []).join(JOINER);
}

// The map with the edited text replaced, keeping the other languages.
// Blank text removes that language.
export function withEditedText(
    value: LanguageMap,
    language: string,
    text: string,
): LanguageMap {
    const key = editedLanguage(value, language);
    const { [key]: _replaced, ...others } = value;
    const trimmed = text.trim();
    return trimmed ? { ...others, [key]: [trimmed] } : others;
}

// What an empty editor hints at: the text in another language, with that
// language's name, such as "Ledger (English)". Blank when the editor shows
// text, or no other language has any.
export function otherLanguageHint(
    value: LanguageMap,
    language: string,
    displayLanguage: string,
): string {
    if (editableText(value, language)) {
        return "";
    }
    const other = Object.keys(value).find((key) => value[key].length > 0);
    return other
        ? `${value[other].join(JOINER)} (${languageName(other, displayLanguage)})`
        : "";
}

// The languages a set of values has text in, apart from "none".
export function languagesIn(values: LanguageMap[]): string[] {
    const found = new Set<string>();
    for (const value of values) {
        for (const [key, strings] of Object.entries(value)) {
            if (key !== NO_LANGUAGE && strings.length > 0) {
                found.add(key);
            }
        }
    }
    return [...found];
}

// A language map holding one string, or an empty map for blank text.
export function singleLanguageMap(text: string, language: string): LanguageMap {
    const trimmed = text.trim();
    return trimmed ? { [language]: [trimmed] } : {};
}

// A language's name in the user's language, such as "English" for "en".
export function languageName(code: string, displayLanguage: string): string {
    try {
        return (
            new Intl.DisplayNames([displayLanguage], {
                type: "language",
                fallback: "none",
            }).of(code) ?? code
        );
    } catch {
        return code;
    }
}
