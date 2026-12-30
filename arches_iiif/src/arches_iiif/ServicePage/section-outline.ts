import type { Section } from "@/arches_iiif/types.ts";

// A section in the outline, with how deep it is: 0 for a top-level one.
export interface OutlineEntry {
    section: Section;
    depth: number;
}

// The sections as a table of contents reads: in image order, each followed
// by the sections inside it. Of two that start together, the longer comes
// first, as the API orders them.
export function sectionOutline(sections: Section[]): OutlineEntry[] {
    const byParent = new Map<string | null, Section[]>();
    for (const section of sections) {
        const siblings = byParent.get(section.parent) ?? [];
        siblings.push(section);
        byParent.set(section.parent, siblings);
    }
    const outline: OutlineEntry[] = [];
    function add(parent: string | null, depth: number): void {
        const children = [...(byParent.get(parent) ?? [])].sort(
            (first, second) =>
                first.first_position - second.first_position ||
                second.last_position - first.last_position,
        );
        for (const section of children) {
            outline.push({ section, depth });
            add(section.id, depth + 1);
        }
    }
    add(null, 0);
    return outline;
}
