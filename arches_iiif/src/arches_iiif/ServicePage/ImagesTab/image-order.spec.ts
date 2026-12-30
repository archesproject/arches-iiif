import { describe, expect, it } from "vitest";

import {
    dropOnto,
    lastMovePosition,
    moveToPosition,
} from "@/arches_iiif/ServicePage/ImagesTab/image-order.ts";

const ORDER = ["a", "b", "c", "d", "e"];

describe("dropOnto", () => {
    it("moves an image back to the target's place", () => {
        expect(dropOnto(ORDER, "d", "b")).toEqual(["a", "d", "b", "c", "e"]);
    });

    it("moves an image forward to the target's place", () => {
        expect(dropOnto(ORDER, "a", "c")).toEqual(["b", "c", "a", "d", "e"]);
    });

    it("leaves the order alone for itself or unknown images", () => {
        expect(dropOnto(ORDER, "c", "c")).toBe(ORDER);
        expect(dropOnto(ORDER, "x", "c")).toBe(ORDER);
        expect(dropOnto(ORDER, "c", "x")).toBe(ORDER);
    });
});

describe("moveToPosition", () => {
    it("puts the first moved image at the position, keeping their order", () => {
        expect(moveToPosition(ORDER, new Set(["e", "b"]), 1)).toEqual([
            "b",
            "e",
            "a",
            "c",
            "d",
        ]);
        expect(moveToPosition(ORDER, new Set(["a", "b"]), 3)).toEqual([
            "c",
            "d",
            "a",
            "b",
            "e",
        ]);
    });

    it("keeps positions in range", () => {
        expect(moveToPosition(ORDER, new Set(["a"]), 99)).toEqual([
            "b",
            "c",
            "d",
            "e",
            "a",
        ]);
        expect(moveToPosition(ORDER, new Set(["e"]), 0)[0]).toBe("e");
    });

    it("knows the last position the images can go to", () => {
        expect(lastMovePosition(5, 2)).toBe(4);
    });
});
