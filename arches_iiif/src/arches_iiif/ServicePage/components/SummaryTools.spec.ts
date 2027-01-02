import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import OpenVue from "openvue/config";

import LinkDialog from "@/arches_iiif/ServicePage/components/LinkDialog.vue";
import SummaryTools from "@/arches_iiif/ServicePage/components/SummaryTools.vue";

enableAutoUnmount(afterEach);

describe("SummaryTools", () => {
    it("offers only a link, with no bold or italic", () => {
        const wrapper = mount(SummaryTools, {
            props: { controlId: "summary", text: "Page", disabled: false },
        });

        expect(
            wrapper
                .findAll("button")
                .map((button) => button.attributes("aria-label")),
        ).toEqual(["Link"]);
    });

    it("adds the link at the end of the text when its field isn't there", async () => {
        const wrapper = mount(SummaryTools, {
            props: {
                controlId: "no-such-field",
                text: "Page",
                disabled: false,
            },
            global: { plugins: [[OpenVue, { theme: "none" }]] },
        });

        await wrapper.find("button.link-format").trigger("click");
        wrapper.findComponent(LinkDialog).vm.$emit("applied", {
            address: "https://museum.example",
            text: "museum",
        });
        await flushPromises();

        expect(wrapper.emitted("edited")).toEqual([
            [{ text: 'Page<a href="https://museum.example">museum</a>' }],
        ]);
    });
});
