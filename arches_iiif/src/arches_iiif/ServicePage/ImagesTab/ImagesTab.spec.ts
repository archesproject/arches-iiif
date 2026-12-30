import { enableAutoUnmount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import ImagesTab from "@/arches_iiif/ServicePage/ImagesTab/ImagesTab.vue";
import { mountPage } from "@/arches_iiif/test-utils.ts";

enableAutoUnmount(afterEach);

describe("ImagesTab", () => {
    it("counts no images outside a service page", async () => {
        const { wrapper } = await mountPage(ImagesTab);

        expect(wrapper.find(".results-bar strong").text()).toBe("0 images");
        expect(
            wrapper.find(".results-bar button").attributes("disabled"),
        ).toBeDefined();
        expect(wrapper.find(".results-bar .visually-hidden").text()).toBe(
            "Uploading images is coming soon.",
        );
    });
});
