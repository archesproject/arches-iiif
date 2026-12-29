import type { LanguageMap } from "@/arches_iiif/types.ts";

const NO_LANGUAGE = "none";
const JOINER = "; ";

// One display string from a IIIF language map: the given language, then
// "none" (no language, such as numbers), then the first language present.
// Matches plain() in arches_iiif/manifests.py.
export function textIn(value: LanguageMap, language: string): string {
    const filled = Object.entries(value).filter(
        ([, strings]) => strings.length > 0,
    );
    for (const key of [language, NO_LANGUAGE]) {
        const match = filled.find(([candidate]) => candidate === key);
        if (match) {
            return match[1].join(JOINER);
        }
    }
    return filled.length > 0 ? filled[0][1].join(JOINER) : "";
}

// A language map holding one string, or an empty map for blank text.
export function singleLanguageMap(text: string, language: string): LanguageMap {
    const trimmed = text.trim();
    return trimmed ? { [language]: [trimmed] } : {};
}
