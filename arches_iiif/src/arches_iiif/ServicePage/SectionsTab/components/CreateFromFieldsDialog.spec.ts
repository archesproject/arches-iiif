import { DOMWrapper, enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import Dialog from "openvue/dialog";
import Select from "openvue/select";

import CreateFromFieldsDialog from "@/arches_iiif/ServicePage/SectionsTab/components/CreateFromFieldsDialog.vue";
import { mountPage } from "@/arches_iiif/test-utils.ts";

import type { VueWrapper } from "@vue/test-utils";

import type { GroupingColumn } from "@/arches_iiif/ServicePage/SectionsTab/types.ts";

enableAutoUnmount(afterEach);

// Ten images: Vol. 1 (1–6) and Vol. 2 (7–10); boxes of one or two images;
// one page each.
const COLUMNS: GroupingColumn[] = [
    {
        id: "label",
        label: "Label, up to the first comma",
        values: Array.from({ length: 10 }, (_, index) =>
            index < 6 ? "Vol. 1" : "Vol. 2",
        ),
    },
    {
        id: "box",
        label: "Box",
        values: ["A", "A", "B", "C", "D", "", "E", "F", "G", "H"],
    },
    {
        id: "page",
        label: "Page",
        values: Array.from({ length: 10 }, (_, index) => `p. ${index + 1}`),
    },
];

async function mountDialog(
    props: Record<string, unknown> = {},
): Promise<VueWrapper> {
    const { wrapper } = await mountPage(CreateFromFieldsDialog, {
        props: {
            visible: true,
            columns: COLUMNS,
            imageCount: 10,
            sectionCount: 0,
            ...props,
        },
    });
    await flushPromises();
    return wrapper;
}

// The dialog is teleported to the body.
function inDialog(selector: string): DOMWrapper<Element>[] {
    return [...document.body.querySelectorAll(`.fields-form ${selector}`)].map(
        (element) => new DOMWrapper(element),
    );
}

function texts(selector: string): string[] {
    return inDialog(selector).map((element) =>
        [...element.element.children]
            .map((child) => child.textContent!.trim())
            .filter(Boolean)
            .join(" "),
    );
}

function button(label: string): HTMLButtonElement {
    return inDialog("button").find((candidate) => candidate.text() === label)!
        .element as HTMLButtonElement;
}

async function pick(
    wrapper: VueWrapper,
    level: number,
    value: string,
): Promise<void> {
    wrapper
        .findAllComponents(Select)
        [level - 1].vm.$emit("update:modelValue", value);
    await flushPromises();
}

describe("CreateFromFieldsDialog", () => {
    it("starts from the first Other field, one level deep", async () => {
        const wrapper = await mountDialog();

        const selects = wrapper.findAllComponents(Select);
        expect(selects.map((select) => select.props("modelValue"))).toEqual([
            "box",
            "nothing",
            "nothing",
        ]);
        expect(
            selects.map((select) =>
                (select.props("options") as { label: string }[]).map(
                    (option) => option.label,
                ),
            ),
        ).toEqual([
            ["Label, up to the first comma", "Box", "Page"],
            ["Nothing", "Label, up to the first comma", "Box", "Page"],
            ["Nothing", "Label, up to the first comma", "Box", "Page"],
        ]);
        expect(texts(".level")).toEqual([
            "1 Top level Box 8 sectionsMost would hold a single image",
            "2 Inside each of those Nothing",
            "3 Inside each of those Nothing",
        ]);
        expect(texts(".preview-row")).toEqual([
            "A Images 1–2",
            "B Images 3–3",
            "C Images 4–4",
            "D Images 5–5",
            "E Images 7–7",
            "F Images 8–8",
        ]);
        expect(inDialog(".preview > .muted")[0].text()).toBe("… and 2 more");
        expect(inDialog(".summary")[0].text()).toBe("8 sections in 1 level.");
    });

    it("plans a level inside each section of the level above", async () => {
        const wrapper = await mountDialog({ sectionCount: 3 });

        await pick(wrapper, 1, "label");
        await pick(wrapper, 3, "page");

        expect(texts(".level")).toEqual([
            "1 Top level Label, up to the first comma 2 sections",
            "2 Inside each of those Nothing",
            "3 Inside each of those Page 10 sectionsMost would hold a single image",
        ]);
        expect(texts(".preview-row")).toEqual([
            "Vol. 1 Images 1–6 6 inside",
            "Vol. 2 Images 7–10 4 inside",
        ]);
        expect(inDialog(".preview > .muted")).toHaveLength(0);
        expect(inDialog(".summary")[0].text()).toBe(
            "12 sections in 2 levels. They replace the 3 sections you have now (Undo afterwards).",
        );
    });

    it("creates the sections planned", async () => {
        const wrapper = await mountDialog();
        await pick(wrapper, 1, "label");

        button("Create sections").click();
        await flushPromises();

        expect(wrapper.emitted("created")).toEqual([
            [
                {
                    planned: [
                        {
                            key: "0",
                            parent: null,
                            label: "Vol. 1",
                            first: 1,
                            last: 6,
                        },
                        {
                            key: "1",
                            parent: null,
                            label: "Vol. 2",
                            first: 7,
                            last: 10,
                        },
                    ],
                },
            ],
        ]);
        expect(wrapper.emitted("update:visible")).toEqual([[false]]);
    });

    it("can't create sections when every value is empty, and can be cancelled", async () => {
        const wrapper = await mountDialog({
            columns: [{ id: "label", label: "Label", values: ["", ""] }],
            imageCount: 2,
        });

        expect(wrapper.findComponent(Select).props("modelValue")).toBe("label");
        expect(button("Create sections").disabled).toBe(true);
        button("Cancel").click();
        await flushPromises();

        expect(wrapper.emitted("created")).toBeUndefined();
        expect(wrapper.emitted("update:visible")).toEqual([[false]]);
    });

    it("closes from the dialog itself", async () => {
        const wrapper = await mountDialog();

        wrapper.findComponent(Dialog).vm.$emit("update:visible", false);
        await flushPromises();

        expect(wrapper.emitted("update:visible")).toEqual([[false]]);
    });

    it("starts again each time it opens", async () => {
        const wrapper = await mountDialog();
        await pick(wrapper, 1, "page");
        await wrapper.setProps({ visible: false });
        await wrapper.setProps({ visible: true });
        await flushPromises();

        expect(wrapper.findComponent(Select).props("modelValue")).toBe("box");
    });
});
