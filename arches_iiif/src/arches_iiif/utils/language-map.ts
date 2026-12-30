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
