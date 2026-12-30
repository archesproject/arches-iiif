// The Details tab's service fields as text, while they are edited, and the
// changes they make to the service when saved.

import {
    editableText,
    otherLanguageHint,
    withEditedText,
} from "@/arches_iiif/utils/language-map.ts";
import {
    summaryForEditing,
    summaryForSaving,
} from "@/arches_iiif/utils/summary-html.ts";

import type {
    LanguageMap,
    ProviderAgent,
    RequiredStatement,
    Service,
    ServiceChanges,
    ViewingDirection,
} from "@/arches_iiif/types.ts";

// How viewers lay out the images: IIIF behaviors on a manifest.
export type Layout = "individuals" | "paged" | "continuous";

const LAYOUTS: Layout[] = ["individuals", "paged", "continuous"];

export interface ServiceDraft {
    title: string;
    summary: string;
    rights: string;
    statementLabel: string;
    statementValue: string;
    layout: Layout;
    direction: ViewingDirection;
    imageServer: string | null;
    // The image the service opens at; null for the first image.
    startImage: string | null;
    // The service's own provider; null for the site's default, if any.
    provider: ProviderAgent[] | null;
}

// The layout a service's behaviors give: separate images unless it is
// paged or continuous.
export function layoutOf(behavior: string[]): Layout {
    return (
        LAYOUTS.find(
            (layout) => layout !== "individuals" && behavior.includes(layout),
        ) ?? "individuals"
    );
}

// The behaviors with the layout changed and any others kept. Separate
// images is the default, so it isn't written.
export function behaviorWith(behavior: string[], layout: Layout): string[] {
    const others = behavior.filter(
        (value) => !LAYOUTS.includes(value as Layout),
    );
    return layout === "individuals" ? others : [...others, layout];
}

export function draftOf(service: Service, language: string): ServiceDraft {
    const statement = service.required_statement;
    return {
        title: editableText(service.label, language),
        summary: summaryForEditing(editableText(service.summary, language)),
        rights: service.rights,
        statementLabel: statement
            ? editableText(statement.label, language)
            : "",
        statementValue: statement
            ? editableText(statement.value, language)
            : "",
        layout: layoutOf(service.behavior),
        direction: service.viewing_direction,
        imageServer: service.image_server,
        startImage: service.start_image,
        provider: service.provider,
    };
}

// What the card's empty text fields hint at: their text in another
// language (see otherLanguageHint).
export interface DraftHints {
    title: string;
    summary: string;
    statementLabel: string;
    statementValue: string;
}

export function draftHints(
    service: Service,
    language: string,
    displayLanguage: string,
): DraftHints {
    const statement = service.required_statement;
    const hint = (value: LanguageMap | undefined): string =>
        otherLanguageHint(value ?? {}, language, displayLanguage);
    return {
        title: hint(service.label),
        summary: hint(service.summary),
        statementLabel: hint(statement?.label),
        statementValue: hint(statement?.value),
    };
}

// The service's text values, for the language tags to count.
export function textValuesOf(service: Service): LanguageMap[] {
    const statement = service.required_statement;
    return [
        service.label,
        service.summary,
        ...(statement ? [statement.label, statement.value] : []),
    ];
}

function statementFrom(
    draft: ServiceDraft,
    current: RequiredStatement | null,
    language: string,
): RequiredStatement | null {
    if (!draft.statementLabel.trim() && !draft.statementValue.trim()) {
        return null;
    }
    const empty: LanguageMap = {};
    return {
        label: withEditedText(
            current?.label ?? empty,
            language,
            draft.statementLabel,
        ),
        value: withEditedText(
            current?.value ?? empty,
            language,
            draft.statementValue,
        ),
    };
}

// What saving the draft would change: only the fields edited, so a field
// in another language, or one this tab doesn't show, is left alone.
export function changesFrom(
    draft: ServiceDraft,
    service: Service,
    language: string,
): ServiceChanges {
    const before = draftOf(service, language);
    const changes: ServiceChanges = {};
    if (draft.title.trim() !== before.title) {
        changes.label = withEditedText(service.label, language, draft.title);
    }
    if (draft.summary.trim() !== before.summary) {
        changes.summary = withEditedText(
            service.summary,
            language,
            summaryForSaving(draft.summary),
        );
    }
    if (draft.rights !== before.rights) {
        changes.rights = draft.rights;
    }
    if (
        draft.statementLabel.trim() !== before.statementLabel ||
        draft.statementValue.trim() !== before.statementValue
    ) {
        changes.required_statement = statementFrom(
            draft,
            service.required_statement,
            language,
        );
    }
    if (draft.layout !== before.layout) {
        changes.behavior = behaviorWith(service.behavior, draft.layout);
    }
    if (draft.direction !== before.direction) {
        changes.viewing_direction = draft.direction;
    }
    if (draft.imageServer !== before.imageServer) {
        changes.image_server = draft.imageServer;
    }
    if (draft.startImage !== before.startImage) {
        changes.start_image = draft.startImage;
    }
    if (JSON.stringify(draft.provider) !== JSON.stringify(before.provider)) {
        changes.provider = draft.provider;
    }
    return changes;
}
