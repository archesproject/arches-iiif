import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import LibraryPage from "@/arches_iiif/LibraryPage/LibraryPage.vue";

describe("LibraryPage", () => {
    it("shows the empty state when there are no image services", () => {
        const wrapper = mount(LibraryPage);

        expect(wrapper.find("h1").text()).toBe("Image services");
        expect(wrapper.text()).toContain("There are no image services yet.");
    });
});
