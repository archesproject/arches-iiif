// Who provides a service's images, as the Details tab shows and edits it:
// the first IIIF Agent's name and homepage. Other agents, and the first
// one's other properties (an imported logo, say), are kept.

import {
    editableText,
    withEditedText,
} from "@/arches_iiif/utils/language-map.ts";

import type { LanguageMap, ProviderAgent } from "@/arches_iiif/types.ts";

const HOMEPAGE_FORMAT = "text/html";
const WEB_PROTOCOLS = ["http:", "https:"];

export interface ProviderText {
    name: string;
    homepage: string;
}

function homepagesOf(agent: ProviderAgent): ProviderAgent[] {
    return (agent.homepage as ProviderAgent[] | undefined) ?? [];
}

// The first agent's name and homepage, or null when there is none.
export function providerText(
    agents: ProviderAgent[] | null,
    language: string,
): ProviderText | null {
    const agent = agents?.[0];
    if (!agent) {
        return null;
    }
    const homepage = homepagesOf(agent)[0];
    return {
        name: editableText(
            (agent.label as LanguageMap | undefined) ?? {},
            language,
        ),
        homepage: (homepage?.id as string | undefined) ?? "",
    };
}

// The agents with the first one's name and homepage changed: the name in
// the given language, other languages kept. A blank homepage removes it.
export function providerWith(
    agents: ProviderAgent[] | null,
    language: string,
    text: ProviderText,
): ProviderAgent[] {
    const [first = {}, ...others] = agents ?? [];
    const { homepage: _homepage, ...rest } = first;
    const label = withEditedText(
        (first.label as LanguageMap | undefined) ?? {},
        language,
        text.name,
    );
    const agent: ProviderAgent = { ...rest, type: "Agent", label };
    const homepage = text.homepage.trim();
    if (homepage) {
        const [page = {}, ...otherPages] = homepagesOf(first);
        agent.homepage = [
            {
                ...page,
                id: homepage,
                type: "Text",
                label: withEditedText(
                    (page.label as LanguageMap | undefined) ?? {},
                    language,
                    text.name,
                ),
                format: (page.format as string | undefined) ?? HOMEPAGE_FORMAT,
            },
            ...otherPages,
        ];
    }
    return [agent, ...others];
}

// A homepage must be a web address, as the server checks.
export function isWebAddress(text: string): boolean {
    try {
        return WEB_PROTOCOLS.includes(new URL(text).protocol);
    } catch {
        return false;
    }
}
