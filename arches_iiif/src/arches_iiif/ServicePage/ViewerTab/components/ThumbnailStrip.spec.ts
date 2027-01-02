import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import ThumbnailStrip from "@/arches_iiif/ServicePage/ViewerTab/components/ThumbnailStrip.vue";

import { makeImages } from "@/arches_iiif/test-utils.ts";

const THUMBNAIL_WIDTH = 50;
const ROW_WIDTH = 200;

enableAutoUnmount(afterEach);

// jsdom lays nothing out: give each thumbnail a place along a row that
// shows four of them at a time.
function layOut(row: HTMLElement): void {
    Object.defineProperty(row, "clientWidth", { value: ROW_WIDTH });
    row.querySelectorAll<HTMLElement>(".strip-image").forEach(
        (button, index) => {
            Object.defineProperty(button, "offsetLeft", {
                value: index * THUMBNAIL_WIDTH,
            });
            Object.defineProperty(button, "offsetWidth", {
                value: THUMBNAIL_WIDTH,
            });
        },
    );
}

function mountStrip(currentId: string) {
    return mount(ThumbnailStrip, {
        attachTo: document.body,
        props: {
            images: makeImages(20),
            currentId,
            hasMoreBefore: false,
            hasMoreAfter: false,
            aspectRatio: "4 / 3",
            isWhole: true,
            markedIds: new Set<string>(),
            fadedIds: new Set<string>(),
            sectionStartIds: new Set<string>(),
            sectionImageIds: new Set<string>(),
            sectionName: "",
            fadedNote: "",
        },
    });
}

describe("ThumbnailStrip", () => {
    it("scrolls the least that keeps the current image in view", async () => {
        const wrapper = mountStrip("image-1");
        const row = wrapper.find(".strip-row").element as HTMLElement;
        layOut(row);

        // Already in view: no scrolling.
        await wrapper.setProps({ currentId: "image-3" });
        await flushPromises();
        expect(row.scrollLeft).toBe(0);

        // Past the row's end: its end lines up with the row's.
        await wrapper.setProps({ currentId: "image-10" });
        await flushPromises();
        expect(row.scrollLeft).toBe(10 * THUMBNAIL_WIDTH - ROW_WIDTH);

        // Before the row's start: its start lines up with the row's.
        await wrapper.setProps({ currentId: "image-2" });
        await flushPromises();
        expect(row.scrollLeft).toBe(THUMBNAIL_WIDTH);
    });

    it("leaves the row alone when the current image isn't in the strip", async () => {
        const wrapper = mountStrip("image-5");
        const row = wrapper.find(".strip-row").element as HTMLElement;
        layOut(row);
        row.scrollLeft = 120;

        await wrapper.setProps({ currentId: "elsewhere" });
        await flushPromises();

        expect(row.scrollLeft).toBe(120);
    });
});
