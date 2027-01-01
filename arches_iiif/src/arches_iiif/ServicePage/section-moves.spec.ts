import { describe, expect, it } from "vitest";

import {
    orderEffect,
    withMoves,
} from "@/arches_iiif/ServicePage/section-moves.ts";
import { makeSection } from "@/arches_iiif/test-utils.ts";

// image-1 … image-6, in order.
const ORDER = [
    "image-1",
    "image-2",
    "image-3",
    "image-4",
    "image-5",
    "image-6",
];

function reorder(...positions: number[]): string[] {
    return positions.map((position) => `image-${position}`);
}

describe("orderEffect", () => {
    const part = makeSection("part", 2, 4);

    it("changes nothing when images move between a section's edges", () => {
        const wide = makeSection("wide", 2, 5);

        expect(orderEffect([wide], ORDER, reorder(1, 2, 4, 3, 5, 6))).toEqual({
            moves: [],
            broken: null,
        });
    });

    it("says what a section gains, loses, or both", () => {
        // Image 6 lands between the part's first and last images.
        expect(
            orderEffect([part], ORDER, reorder(1, 2, 6, 3, 4, 5)).moves,
        ).toEqual([
            {
                sectionId: "part",
                before: { first: 2, last: 4 },
                after: { first: 2, last: 5 },
                addedCount: 1,
                removedCount: 0,
            },
        ]);
        // Image 3 leaves it.
        expect(
            orderEffect([part], ORDER, reorder(1, 2, 4, 5, 3, 6)).moves[0],
        ).toMatchObject({ addedCount: 0, removedCount: 1 });
        // Image 3 swaps places with image 5.
        expect(
            orderEffect([part], ORDER, reorder(1, 2, 5, 4, 3, 6)).moves[0],
        ).toMatchObject({ addedCount: 1, removedCount: 1 });
    });

    it("finds a section whose last image would come before its first", () => {
        expect(orderEffect([part], ORDER, reorder(1, 4, 3, 2, 5, 6))).toEqual({
            moves: [],
            broken: {
                sectionId: "part",
                reason: "ends-before-start",
                parentId: null,
            },
        });
    });

    it("finds an inner section that would reach outside its parent", () => {
        const inner = makeSection("inner", 3, 3, { parent: "part" });

        expect(
            orderEffect([part, inner], ORDER, reorder(1, 2, 4, 5, 3, 6)).broken,
        ).toEqual({
            sectionId: "inner",
            reason: "outside-parent",
            parentId: "part",
        });
        expect(
            orderEffect([part, inner], ORDER, reorder(3, 1, 2, 4, 5, 6)).broken
                ?.reason,
        ).toBe("outside-parent");
    });
});

describe("withMoves", () => {
    const part = makeSection("part", 2, 4);
    const other = makeSection("other", 5, 6);

    it("adds the sections a move changes, with what they held", () => {
        const newOrder = reorder(1, 2, 6, 3, 4, 5);
        const effect = orderEffect([part], ORDER, newOrder);

        expect(withMoves([], effect, [part], ORDER, newOrder)).toEqual([
            {
                sectionId: "part",
                before: { first: 2, last: 4 },
                beforeIds: ["image-2", "image-3", "image-4"],
            },
        ]);
    });

    it("keeps what a section held before the first move", () => {
        const firstOrder = reorder(1, 2, 6, 3, 4, 5);
        const moved = withMoves(
            [],
            orderEffect([part], ORDER, firstOrder),
            [part],
            ORDER,
            firstOrder,
        );
        // As the server gives it after the first move.
        const grown = makeSection("part", 2, 5, {
            first_image: "image-2",
            last_image: "image-4",
        });
        const secondOrder = reorder(1, 2, 6, 5, 3, 4);

        expect(
            withMoves(
                moved,
                orderEffect([grown], firstOrder, secondOrder),
                [grown],
                firstOrder,
                secondOrder,
            ),
        ).toEqual(moved);
    });

    it("drops a section once its images are back, or once it is gone", () => {
        const moved = [
            {
                sectionId: "part",
                before: { first: 2, last: 4 },
                beforeIds: ["image-2", "image-3", "image-4"],
            },
            {
                sectionId: "deleted",
                before: { first: 1, last: 1 },
                beforeIds: ["image-1"],
            },
        ];
        const effect = orderEffect([part, other], ORDER, ORDER);

        expect(withMoves(moved, effect, [part, other], ORDER, ORDER)).toEqual(
            [],
        );
    });
});
