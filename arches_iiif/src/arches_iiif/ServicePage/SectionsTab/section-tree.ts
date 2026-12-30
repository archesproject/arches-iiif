import type { Section } from "@/arches_iiif/types.ts";

// The images a new section would cover, by position.
export interface PositionRange {
    first: number;
    last: number;
}

// How many images a new section starts with, when there is room.
const NEW_SECTION_LENGTH = 3;

// Sections at one level, in the outline's order: by first image, and of
// two that start together, the longer first.
export function sectionsIn(
    sections: Section[],
    parentId: string | null,
): Section[] {
    return sections
        .filter((section) => section.parent === parentId)
        .sort(
            (first, second) =>
                first.first_position - second.first_position ||
                second.last_position - first.last_position,
        );
}

// The sections a section is inside, outermost first.
export function ancestorsOf(sections: Section[], section: Section): Section[] {
    const byId = new Map(sections.map((each) => [each.id, each]));
    const ancestors: Section[] = [];
    let parent = section.parent ? byId.get(section.parent) : undefined;
    while (parent) {
        ancestors.unshift(parent);
        parent = parent.parent ? byId.get(parent.parent) : undefined;
    }
    return ancestors;
}

// Every section inside a section, at any depth.
export function descendantsOf(
    sections: Section[],
    section: Section,
): Section[] {
    const inside: Section[] = [];
    for (const child of sectionsIn(sections, section.id)) {
        inside.push(child, ...descendantsOf(sections, child));
    }
    return inside;
}

// The section just above at the same level, which Indent puts it inside.
export function previousSibling(
    sections: Section[],
    section: Section,
): Section | null {
    const siblings = sectionsIn(sections, section.parent);
    const index = siblings.findIndex((each) => each.id === section.id);
    return index > 0 ? siblings[index - 1] : null;
}

function nextSibling(sections: Section[], section: Section): Section | null {
    const siblings = sectionsIn(sections, section.parent);
    const index = siblings.findIndex((each) => each.id === section.id);
    return siblings[index + 1] ?? null;
}

function parentOf(sections: Section[], section: Section): Section | null {
    return sections.find((each) => each.id === section.parent) ?? null;
}

// A new section just after one, at its level: from the next image, up to
// three images, stopping before the next section and inside the parent.
// With no room left it holds the image after (or, at the end, the last
// image), and its edges can then be moved.
export function rangeAfter(
    sections: Section[],
    section: Section,
    imageCount: number,
): PositionRange {
    const next = nextSibling(sections, section);
    const parent = parentOf(sections, section);
    const limit = parent ? parent.last_position : imageCount;
    const end = next ? next.first_position - 1 : limit;
    const first = Math.min(section.last_position + 1, limit);
    const last = Math.max(first, Math.min(end, first + NEW_SECTION_LENGTH - 1));
    return { first, last };
}

// A new smaller section at the start of one.
export function rangeInside(section: Section): PositionRange {
    return {
        first: section.first_position,
        last: Math.min(
            section.last_position,
            section.first_position + NEW_SECTION_LENGTH - 1,
        ),
    };
}

// A new smaller section starting at one of a section's images, up to three
// images and no further than the section.
export function rangeFrom(section: Section, position: number): PositionRange {
    return {
        first: position,
        last: Math.min(
            section.last_position,
            position + NEW_SECTION_LENGTH - 1,
        ),
    };
}

// A new top-level section after the last one, running to the end.
export function rangeAtEnd(
    sections: Section[],
    imageCount: number,
): PositionRange {
    const lastEnd = Math.max(
        0,
        ...sectionsIn(sections, null).map((section) => section.last_position),
    );
    return { first: Math.min(lastEnd + 1, imageCount), last: imageCount };
}

// How many images no top-level section holds. Zero without sections.
export function imagesOutsideSections(
    sections: Section[],
    imageCount: number,
): number {
    const topLevel = sectionsIn(sections, null);
    if (topLevel.length === 0) {
        return 0;
    }
    let outside = 0;
    for (let position = 1; position <= imageCount; position += 1) {
        if (
            !topLevel.some(
                (section) =>
                    position >= section.first_position &&
                    position <= section.last_position,
            )
        ) {
            outside += 1;
        }
    }
    return outside;
}
