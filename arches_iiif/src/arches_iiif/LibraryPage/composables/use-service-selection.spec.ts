import { ref } from "vue";
import { describe, expect, it } from "vitest";

import { useServiceSelection } from "@/arches_iiif/LibraryPage/composables/use-service-selection.ts";

import type { ServiceFilters } from "@/arches_iiif/types.ts";

const PAGE = ["a", "b", "c"];

function makeSelection(total = 10) {
    const filters = ref<ServiceFilters>({ status: "draft", order: "title" });
    return useServiceSelection(filters, ref(total));
}

describe("useServiceSelection", () => {
    it("starts with nothing selected", () => {
        const selection = makeSelection();

        expect(selection.count.value).toBe(0);
        expect(selection.isActive.value).toBe(false);
        expect(selection.selection.value).toBeNull();
        expect(selection.pageSelection(PAGE)).toBe("none");
    });

    it("ticks and unticks services by id", () => {
        const selection = makeSelection();

        selection.toggle("a");
        selection.toggle("b");
        selection.toggle("a");

        expect(selection.isSelected("a")).toBe(false);
        expect(selection.isSelected("b")).toBe(true);
        expect(selection.pageSelection(PAGE)).toBe("some");
        expect(selection.selection.value).toEqual({ ids: ["b"] });
    });

    it("selects the whole page, then none of it", () => {
        const selection = makeSelection();
        selection.toggle("a");

        selection.togglePage(PAGE);
        expect(selection.pageSelection(PAGE)).toBe("all");
        expect(selection.count.value).toBe(3);

        selection.togglePage(PAGE);
        expect(selection.pageSelection(PAGE)).toBe("none");
        expect(selection.isActive.value).toBe(false);
    });

    it("selects all that match, less those unticked", () => {
        const selection = makeSelection(10);

        selection.selectAllMatching();
        selection.toggle("b");

        expect(selection.isAllMatching.value).toBe(true);
        expect(selection.count.value).toBe(9);
        expect(selection.isSelected("a")).toBe(true);
        expect(selection.isSelected("b")).toBe(false);
        expect(selection.selection.value).toEqual({
            filters: { status: "draft" },
            exclude: ["b"],
        });

        selection.toggle("b");
        expect(selection.count.value).toBe(10);
    });

    it("unticks and reticks a page of all that match", () => {
        const selection = makeSelection(10);
        selection.selectAllMatching();

        selection.togglePage(PAGE);
        expect(selection.count.value).toBe(7);
        expect(selection.pageSelection(PAGE)).toBe("none");

        selection.togglePage(PAGE);
        expect(selection.count.value).toBe(10);
    });

    it("clears once every one of all that match is unticked", () => {
        const selection = makeSelection(3);
        selection.selectAllMatching();

        selection.togglePage(PAGE);

        expect(selection.isAllMatching.value).toBe(false);
        expect(selection.isActive.value).toBe(false);
    });

    it("selects only the services given, and clears", () => {
        const selection = makeSelection();
        selection.selectAllMatching();

        selection.selectOnly(["c"]);
        expect(selection.isAllMatching.value).toBe(false);
        expect(selection.selection.value).toEqual({ ids: ["c"] });

        selection.clear();
        expect(selection.count.value).toBe(0);
    });
});
