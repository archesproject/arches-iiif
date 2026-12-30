import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import SummaryTools from "@/arches_iiif/ServicePage/components/SummaryTools.vue";

enableAutoUnmount(afterEach);

describe("SummaryTools", () => {
    it("formats at the end of the text when its field isn't there", async () => {
        const wrapper = mount(SummaryTools, {
            props: {
                controlId: "no-such-field",
                text: "Page",
                disabled: false,
            },
        });

        await wrapper.find("button.italic").trigger("click");
        await flushPromises();

        expect(wrapper.emitted("edited")).toEqual([[{ text: "Page<i></i>" }]]);
    });
});
