import { DOMWrapper, enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Dialog from "openvue/dialog";
import RadioButton from "openvue/radiobutton";
import Select from "openvue/select";

import AddImagesDialog from "@/arches_iiif/ServicePage/ImagesTab/components/AddImagesDialog.vue";
import UploadList from "@/arches_iiif/ServicePage/ImagesTab/components/UploadList.vue";
import { ApiError, uploadServiceImage } from "@/arches_iiif/api.ts";
import { makeImage, mountPage } from "@/arches_iiif/test-utils.ts";

import type { VueWrapper } from "@vue/test-utils";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    uploadServiceImage: vi.fn(),
}));

const uploadMock = vi.mocked(uploadServiceImage);

const CC_BY = "http://creativecommons.org/licenses/by/4.0/";

function imageFile(name: string): File {
    return new File(["x"], name, { type: "image/jpeg" });
}

async function mountDialog(props: Record<string, unknown> = {}) {
    const { wrapper } = await mountPage(AddImagesDialog, {
        props: {
            visible: true,
            serviceId: "service-1",
            serviceTitle: "Ledger",
            serviceRights: CC_BY,
            imageCount: 12,
            selectedPosition: null,
            hasSections: false,
            initialFiles: [],
            ...props,
        },
    });
    await flushPromises();
    return wrapper;
}

// The dialog is teleported to the body.
function inDialog(selector: string): DOMWrapper<Element>[] {
    return [...document.body.querySelectorAll(`.add-images ${selector}`)].map(
        (element) => new DOMWrapper(element),
    );
}

function buttonLabelled(label: string): DOMWrapper<Element> {
    return inDialog("button").find((candidate) => candidate.text() === label)!;
}

function dateInput(): DOMWrapper<Element> {
    return inDialog("#add-images-date")[0];
}

function fileNames(): string[] {
    return inDialog(".file-row .name").map((name) => name.text());
}

function stateTexts(): string[] {
    return inDialog(".file-row .state").map((state) => state.text());
}

async function chooseFiles(wrapper: VueWrapper, files: File[]) {
    const input = wrapper.findComponent(UploadList).find("input[type=file]");
    Object.defineProperty(input.element, "files", {
        value: files,
        configurable: true,
    });
    await input.trigger("change");
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    vi.resetAllMocks();
});

describe("AddImagesDialog", () => {
    it("starts empty, with uploads the only source", async () => {
        await mountDialog();

        expect(document.body.textContent).toContain("Add images to Ledger");
        expect(inDialog(".empty strong")[0].text()).toBe(
            "Drop image files here",
        );
        expect(
            inDialog(".source").map((source) => [
                source.text(),
                source.attributes("disabled") !== undefined,
            ]),
        ).toEqual([
            ["Upload files", false],
            ["From a IIIF manifest", true],
            ["From image URLs", true],
        ]);
        expect(buttonLabelled("Cancel").exists()).toBe(true);
        expect(
            inDialog(".footer button").some((button) =>
                button.text().startsWith("Add "),
            ),
        ).toBe(false);
    });

    it("lists the files dropped before it opened, and chosen ones", async () => {
        const wrapper = await mountDialog({
            initialFiles: [imageFile("a.jpg")],
        });

        await chooseFiles(wrapper, [imageFile("b.jpg"), imageFile("c.jpg")]);

        expect(fileNames()).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
        expect(inDialog(".list-header strong")[0].text()).toMatch(
            /^3 files · /,
        );
        expect(buttonLabelled("Add 3 images").exists()).toBe(true);
    });

    it("ignores an empty choice and lets a file be removed", async () => {
        const wrapper = await mountDialog({
            initialFiles: [imageFile("a.jpg"), imageFile("b.jpg")],
        });

        await chooseFiles(wrapper, []);
        await inDialog(".remove-file")[0].trigger("click");

        expect(fileNames()).toEqual(["b.jpg"]);
        expect(buttonLabelled("Add 1 image").exists()).toBe(true);
    });

    it("takes files dropped on the list", async () => {
        const wrapper = await mountDialog();
        const list = wrapper.findComponent(UploadList);

        await list.trigger("dragover");
        expect(list.classes()).toContain("drop-target");
        await list.trigger("dragleave");
        expect(list.classes()).not.toContain("drop-target");
        await list.trigger("drop");
        expect(fileNames()).toEqual([]);
        await list.trigger("drop", {
            dataTransfer: { files: [imageFile("a.jpg")], types: ["Files"] },
        });

        expect(fileNames()).toEqual(["a.jpg"]);
    });

    it("opens the file picker from Browse files", async () => {
        const wrapper = await mountDialog();
        const input = wrapper
            .findComponent(UploadList)
            .find("input[type=file]");
        const click = vi.spyOn(input.element as HTMLInputElement, "click");

        await buttonLabelled("Browse files").trigger("click");

        expect(click).toHaveBeenCalled();
    });

    it("adds at the end with file names, the service rights and no date", async () => {
        uploadMock.mockResolvedValueOnce(makeImage(13));
        const wrapper = await mountDialog({
            initialFiles: [imageFile("page-13.jpg")],
        });

        expect(
            inDialog(".placement .choice").map((choice) => choice.text()),
        ).toEqual([
            "At the end, after image #12",
            "After the selected image (select one first)",
            "Put them in a section",
        ]);
        expect(
            wrapper.findAllComponents(Select)[1].props("options")[0].label,
        ).toBe("Same as the service (CC BY 4.0)");

        await buttonLabelled("Add 1 image").trigger("click");
        await flushPromises();

        expect(uploadMock).toHaveBeenCalledWith(
            "service-1",
            expect.any(File),
            { label: { en: ["page-13"] }, rights: CC_BY },
            expect.any(Function),
        );
        expect(wrapper.emitted("added")).toEqual([
            [{ imageIds: ["image-13"], afterPosition: null }],
        ]);
        expect(wrapper.emitted("update:visible")).toEqual([[false]]);
    });

    it("adds after the selected image with the chosen start", async () => {
        uploadMock
            .mockResolvedValueOnce(makeImage(5))
            .mockResolvedValueOnce(makeImage(6));
        const wrapper = await mountDialog({
            serviceRights: "",
            selectedPosition: 4,
            hasSections: true,
            initialFiles: [imageFile("a.jpg"), imageFile("b.jpg")],
        });

        expect(
            inDialog(".placement .choice").map((choice) => choice.text()),
        ).toEqual([
            "At the end, after image #12",
            "After image #4 (selected)",
            "At the start of a section",
            "Put them in a section",
        ]);
        expect(
            wrapper.findAllComponents(RadioButton)[1].props("modelValue"),
        ).toBe("after");
        wrapper
            .findAllComponents(Select)[0]
            .vm.$emit("update:modelValue", "empty");
        wrapper
            .findAllComponents(Select)[1]
            .vm.$emit("update:modelValue", CC_BY);
        await dateInput().setValue("1921");

        await buttonLabelled("Add 2 images").trigger("click");
        await flushPromises();

        expect(uploadMock.mock.calls.map((call) => call[2])).toEqual([
            { position: 5, rights: CC_BY, nav_date: "1921-01-01T00:00:00Z" },
            { position: 6, rights: CC_BY, nav_date: "1921-01-01T00:00:00Z" },
        ]);
        expect(wrapper.emitted("added")).toEqual([
            [{ imageIds: ["image-5", "image-6"], afterPosition: 4 }],
        ]);
    });

    it("can go to the end even with an image selected", async () => {
        uploadMock.mockResolvedValueOnce(makeImage(13));
        const wrapper = await mountDialog({
            selectedPosition: 4,
            initialFiles: [imageFile("a.jpg")],
        });

        wrapper
            .findAllComponents(RadioButton)[0]
            .vm.$emit("update:modelValue", "end");
        await buttonLabelled("Add 1 image").trigger("click");
        await flushPromises();

        expect(uploadMock.mock.calls[0][2]?.position).toBeUndefined();
        expect(wrapper.emitted("added")![0][0]).toEqual({
            imageIds: ["image-13"],
            afterPosition: null,
        });
    });

    it("says where the first images go in an empty service", async () => {
        await mountDialog({ imageCount: 0 });

        expect(inDialog(".placement .choice")[0].text()).toBe("At the start");
    });

    it("won't add with a date it can't read", async () => {
        await mountDialog({
            initialFiles: [imageFile("a.jpg")],
        });

        await dateInput().setValue("March 1921");

        expect(inDialog(".date-error")[0].text()).toContain("such as 1921");
        expect(
            buttonLabelled("Add 1 image").attributes("disabled"),
        ).toBeDefined();
        expect(dateInput().attributes("aria-describedby")).toBe(
            "add-images-date-error",
        );
    });

    it("stays open with the reasons when some files fail", async () => {
        uploadMock
            .mockRejectedValueOnce(new ApiError(400, "Not an image."))
            .mockImplementationOnce(
                async (_service, _file, _upload, onProgress) => {
                    onProgress!(0.5);
                    return makeImage(13);
                },
            );
        const wrapper = await mountDialog({
            selectedPosition: 4,
            initialFiles: [imageFile("bad.jpg"), imageFile("good.jpg")],
        });

        await buttonLabelled("Add 2 images").trigger("click");
        await flushPromises();

        expect(stateTexts()).toEqual(["Failed", "Added"]);
        expect(inDialog(".reason")[0].text()).toBe("Not an image.");
        expect(inDialog(".list-header .upload-progress")[0].text()).toBe(
            "1 added, 1 failed, 0 to go",
        );
        expect(inDialog(".note.failed")[0].text()).toContain(
            "1 file wasn't added",
        );
        expect(wrapper.emitted("added")).toEqual([
            [{ imageIds: ["image-13"], afterPosition: 4 }],
        ]);
        expect(wrapper.emitted("update:visible")).toBeUndefined();

        // The tab reloads with the new images and no selection.
        await wrapper.setProps({ imageCount: 13, selectedPosition: null });
        expect(
            inDialog(".placement .choice").map((choice) => choice.text()),
        ).toEqual([
            "At the end, after image #12",
            "After image #4 (selected)",
            "Put them in a section",
        ]);
        expect(
            buttonLabelled("Add more files").attributes("disabled"),
        ).toBeDefined();
        expect(
            inDialog("fieldset").every(
                (fieldset) => fieldset.attributes("disabled") !== undefined,
            ),
        ).toBe(true);

        await buttonLabelled("Close").trigger("click");

        expect(wrapper.emitted("update:visible")).toEqual([[false]]);
    });

    it("shows each file's progress while it uploads", async () => {
        let finish: () => void = () => {};
        uploadMock.mockImplementationOnce(
            (_service, _file, _upload, onProgress) =>
                new Promise((resolve) => {
                    onProgress!(0.42);
                    finish = () => resolve(makeImage(13));
                }),
        );
        const wrapper = await mountDialog({
            initialFiles: [imageFile("a.jpg")],
        });

        await buttonLabelled("Add 1 image").trigger("click");
        await flushPromises();

        expect(stateTexts()).toEqual(["42%"]);
        expect(inDialog(".list-header .upload-progress")[0].text()).toBe(
            "0 added, 0 failed, 1 to go",
        );
        expect(inDialog(".remove-file")).toEqual([]);
        expect(buttonLabelled("Cancel").attributes("disabled")).toBeDefined();

        finish();
        await flushPromises();

        expect(wrapper.emitted("added")).toHaveLength(1);
    });

    it("adds nothing when every file fails", async () => {
        uploadMock.mockRejectedValueOnce(new ApiError(400, "Not an image."));
        const wrapper = await mountDialog({
            initialFiles: [imageFile("bad.jpg")],
        });

        await buttonLabelled("Add 1 image").trigger("click");
        await flushPromises();

        expect(wrapper.emitted("added")).toBeUndefined();
        expect(stateTexts()).toEqual(["Failed"]);
    });

    it("starts over each time it opens", async () => {
        const wrapper = await mountDialog({
            visible: false,
            initialFiles: [imageFile("a.jpg")],
        });

        await wrapper.setProps({ visible: true });
        await flushPromises();
        expect(fileNames()).toEqual(["a.jpg"]);
        await inDialog(".remove-file")[0].trigger("click");

        await wrapper.setProps({ visible: false });
        await wrapper.setProps({ visible: true });
        await flushPromises();

        expect(fileNames()).toEqual(["a.jpg"]);
    });

    it("closes from its close button", async () => {
        const wrapper = await mountDialog();

        wrapper.findComponent(Dialog).vm.$emit("update:visible", false);

        expect(wrapper.emitted("update:visible")).toEqual([[false]]);
    });

    it("can switch back to after the selected image", async () => {
        uploadMock.mockResolvedValueOnce(makeImage(5));
        const wrapper = await mountDialog({
            selectedPosition: 4,
            initialFiles: [imageFile("a.jpg")],
        });
        const radios = wrapper.findAllComponents(RadioButton);

        radios[0].vm.$emit("update:modelValue", "end");
        radios[1].vm.$emit("update:modelValue", "after");
        await buttonLabelled("Add 1 image").trigger("click");
        await flushPromises();

        expect(uploadMock.mock.calls[0][2]?.position).toBe(5);
    });
});
