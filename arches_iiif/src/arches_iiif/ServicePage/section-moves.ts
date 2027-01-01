// What a new order of a service's images does to its sections.
//
// A section runs from its first image to its last image, wherever they are
// in the order (docs/sections.md). So a move can change which images a
// section holds, or break it: put its last image before its first, or take
// an inner section outside its parent. The server refuses a broken order.

import type { Section } from "@/arches_iiif/types.ts";

export interface ImageSpan {
    first: number;
    last: number;
}

// A section whose images a move would change.
export interface SectionMove {
    sectionId: string;
    before: ImageSpan;
    after: ImageSpan;
    addedCount: number;
    removedCount: number;
}

// A section moves have changed, with the images it held before the first of
// them. The Sections tab points these out until they are reviewed.
export interface MovedSection {
    sectionId: string;
    before: ImageSpan;
    beforeIds: string[];
}

export type BrokenReason = "ends-before-start" | "outside-parent";

export interface BrokenSection {
    sectionId: string;
    reason: BrokenReason;
    // The parent an inner section would leave; null otherwise.
    parentId: string | null;
}

export interface OrderEffect {
    // Sections whose images would change, in the sections' order.
    moves: SectionMove[];
    // The first section the order would break; null if none.
    broken: BrokenSection | null;
}

// Each image's position (from 1) in an order.
function positionsIn(order: string[]): Map<string, number> {
    return new Map(order.map((imageId, index) => [imageId, index + 1]));
}

function imagesIn(order: string[], span: ImageSpan): string[] {
    return order.slice(span.first - 1, span.last);
}

function countMissing(from: string[], inside: Set<string>): number {
    return from.filter((imageId) => !inside.has(imageId)).length;
}

// The section's span in the new order: where its first and last images go.
function spanAfter(
    section: Section,
    positions: Map<string, number>,
): ImageSpan {
    return {
        first: positions.get(section.first_image) as number,
        last: positions.get(section.last_image) as number,
    };
}

function brokenIn(
    sections: Section[],
    spans: Map<string, ImageSpan>,
): BrokenSection | null {
    for (const section of sections) {
        const span = spans.get(section.id) as ImageSpan;
        if (span.first > span.last) {
            return {
                sectionId: section.id,
                reason: "ends-before-start",
                parentId: null,
            };
        }
        const parent = section.parent ? spans.get(section.parent) : undefined;
        if (parent && (span.first < parent.first || span.last > parent.last)) {
            return {
                sectionId: section.id,
                reason: "outside-parent",
                parentId: section.parent,
            };
        }
    }
    return null;
}

// What saving newOrder (every image id, once) would do to the sections,
// as the server last gave them for currentOrder.
export function orderEffect(
    sections: Section[],
    currentOrder: string[],
    newOrder: string[],
): OrderEffect {
    const positions = positionsIn(newOrder);
    const spans = new Map(
        sections.map((section) => [section.id, spanAfter(section, positions)]),
    );
    const broken = brokenIn(sections, spans);
    if (broken) {
        return { moves: [], broken };
    }
    const moves: SectionMove[] = [];
    for (const section of sections) {
        const before = {
            first: section.first_position,
            last: section.last_position,
        };
        const after = spans.get(section.id) as ImageSpan;
        const beforeIds = imagesIn(currentOrder, before);
        const afterIds = imagesIn(newOrder, after);
        const addedCount = countMissing(afterIds, new Set(beforeIds));
        const removedCount = countMissing(beforeIds, new Set(afterIds));
        if (addedCount > 0 || removedCount > 0) {
            moves.push({
                sectionId: section.id,
                before,
                after,
                addedCount,
                removedCount,
            });
        }
    }
    return { moves, broken: null };
}

// The moved sections once newOrder is saved: those this move changes join
// the list, and a section whose images are back as they were leaves it.
export function withMoves(
    moved: MovedSection[],
    effect: OrderEffect,
    sections: Section[],
    currentOrder: string[],
    newOrder: string[],
): MovedSection[] {
    const known = new Set(moved.map((entry) => entry.sectionId));
    const added = effect.moves
        .filter((move) => !known.has(move.sectionId))
        .map((move) => ({
            sectionId: move.sectionId,
            before: move.before,
            beforeIds: imagesIn(currentOrder, move.before),
        }));
    const positions = positionsIn(newOrder);
    return [...moved, ...added].filter((entry) => {
        const section = sections.find(
            (candidate) => candidate.id === entry.sectionId,
        );
        if (!section) {
            return false;
        }
        const nowIds = imagesIn(newOrder, spanAfter(section, positions));
        const beforeIds = new Set(entry.beforeIds);
        return (
            nowIds.length !== beforeIds.size ||
            nowIds.some((imageId) => !beforeIds.has(imageId))
        );
    });
}
