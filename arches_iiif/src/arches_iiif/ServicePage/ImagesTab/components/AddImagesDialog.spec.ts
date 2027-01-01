import { defineComponent, h, ref } from "vue";
import { DOMWrapper, enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Dialog from "openvue/dialog";
import RadioButton from "openvue/radiobutton";
import Select from "openvue/select";
import Toast from "openvue/toast";

import AddImagesDialog from "@/arches_iiif/ServicePage/ImagesTab/components/AddImagesDialog.vue";
import UploadList from "@/arches_iiif/ServicePage/ImagesTab/components/UploadList.vue";
import {
    addManifestImages,
    ApiError,
    checkManifestImages,
    uploadServiceImage,
    addImageAddresses,
    checkImageAddresses,
    fetchImageServers,
} from "@/arches_iiif/api.ts";
import {
    makeImage,
    makeImageServer,
    mountPage,
} from "@/arches_iiif/test-utils.ts";

import type { VueWrapper } from "@vue/test-utils";
import type { AddedEvent } from "@/arches_iiif/ServicePage/ImagesTab/types.ts";
import type {
    ImageAddressesPreview,
    ManifestCanvas,
    ManifestImagesPreview,
} from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    uploadServiceImage: vi.fn(),
    checkManifestImages: vi.fn(),
    addManifestImages: vi.fn(),
    checkImageAddresses: vi.fn(),
    addImageAddresses: vi.fn(),
    fetchImageServers: vi.fn(),
}));

const uploadMock = vi.mocked(uploadServiceImage);
const checkMock = vi.mocked(checkManifestImages);
const addCanvasesMock = vi.mocked(addManifestImages);
const checkAddressesMock = vi.mocked(checkImageAddresses);
const addAddressesMock = vi.mocked(addImageAddresses);
const fetchServersMock = vi.mocked(fetchImageServers);

const UPLOAD_SERVERS = [
    makeImageServer({
        id: "local",
        name: "Local Cantaloupe",
        upload_directory: "/images",
        is_default: true,
    }),
    makeImageServer({
        id: "archive",
        name: "Archive Cantaloupe",
        upload_directory: "/archive",
    }),
];

const MANIFEST = "https://museum.example/iiif/letters/manifest";
const PARTNER_IMAGES = "https://images.museum.example/iiif/3/";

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
            serviceServerId: null,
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

// The dialog as the Images tab hosts it, with the page's toasts.
async function openOn(tab: string, props: Record<string, unknown> = {}) {
    const added: AddedEvent[] = [];
    const visible = ref(true);
    const Host = defineComponent({
        setup() {
            return () =>
                h("div", [
                    h(AddImagesDialog, {
                        visible: visible.value,
                        "onUpdate:visible": (value: boolean) =>
                            (visible.value = value),
                        serviceId: "service-1",
                        serviceTitle: "Ledger",
                        serviceRights: CC_BY,
                        imageCount: 12,
                        selectedPosition: null,
                        hasSections: false,
                        initialFiles: [],
                        onAdded: (event: AddedEvent) => added.push(event),
                        ...props,
                    }),
                    h(Toast),
                ]);
        },
    });
    const { wrapper } = await mountPage(Host);
    await flushPromises();
    await buttonLabelled(tab).trigger("click");
    return { wrapper, added, visible };
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    vi.resetAllMocks();
});

describe("AddImagesDialog", () => {
    beforeEach(() => {
        fetchServersMock.mockResolvedValue(UPLOAD_SERVERS);
    });

    describe("where uploads go", () => {
        it("names the default server", async () => {
            await mountDialog();

            expect(inDialog(".destination")[0].text()).toBe(
                "Uploads go to Local Cantaloupe.",
            );
        });

        it("names the service's own server", async () => {
            await mountDialog({ serviceServerId: "archive" });

            expect(inDialog(".destination")[0].text()).toBe(
                "Uploads go to Archive Cantaloupe.",
            );
        });

        it("says nothing when no server takes uploads", async () => {
            fetchServersMock.mockResolvedValue([makeImageServer()]);
            await mountDialog();

            expect(inDialog(".destination")).toHaveLength(0);
        });

        it("says nothing when the servers can't be loaded", async () => {
            fetchServersMock.mockRejectedValue(new Error("offline"));
            await mountDialog();

            expect(inDialog(".destination")).toHaveLength(0);
        });
    });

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
            ["From a IIIF manifest", false],
            ["From image URLs", false],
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

    describe("from a IIIF manifest", () => {
        function canvasOf(
            number: number,
            overrides: Partial<ManifestCanvas> = {},
        ): ManifestCanvas {
            return {
                number,
                label: { en: [`Letter ${number}`] },
                image_service_url: `${PARTNER_IMAGES}letter-${number}`,
                width: 2000,
                height: 3000,
                ...overrides,
            };
        }

        function previewOf(
            overrides: Partial<ManifestImagesPreview> = {},
        ): ManifestImagesPreview {
            return {
                manifest_url: MANIFEST,
                presentation_version: "3",
                label: { en: ["Letters"] },
                provider: "The Museum",
                canvases: [
                    canvasOf(1),
                    canvasOf(2, { label: {}, width: null, height: null }),
                    canvasOf(3, { image_service_url: null }),
                    canvasOf(4),
                ],
                servers: [
                    {
                        base_url: PARTNER_IMAGES,
                        api_version: "3",
                        image_count: 3,
                        server_id: null,
                        kind: "partner",
                        answers: true,
                        cors_allowed: true,
                    },
                ],
                ...overrides,
            };
        }

        function openOnManifest(props: Record<string, unknown> = {}) {
            return openOn("From a IIIF manifest", props);
        }

        function addressInput(): HTMLInputElement {
            return document.body.querySelector(
                "#add-images-manifest",
            ) as HTMLInputElement;
        }

        async function checkAddress(address = MANIFEST) {
            const input = new DOMWrapper(addressInput());
            await input.setValue(address);
            await buttonLabelled("Check").trigger("click");
            await flushPromises();
        }

        function canvasNames(): string[] {
            return inDialog(".canvas-name").map((name) => name.text());
        }

        // A canvas's checkbox, by the canvas's number.
        function canvasBox(number: number): DOMWrapper<Element> {
            return inDialog(".canvas input[type=checkbox]")[number - 1];
        }

        function chosenSummary(): string {
            return inDialog(".canvases-heading .hint")[0].text();
        }

        it("checks the manifest and chooses all its images", async () => {
            checkMock.mockResolvedValue(previewOf());
            await openOnManifest();

            expect(inDialog(".source.active")[0].text()).toBe(
                "From a IIIF manifest",
            );
            expect(inDialog(".starting")).toEqual([]);
            expect(buttonLabelled("Check").attributes("disabled")).toBe("");
            await checkAddress();

            expect(checkMock).toHaveBeenCalledWith("service-1", MANIFEST);
            expect(inDialog(".found strong")[0].text()).toBe("Letters");
            expect(inDialog(".found .hint")[0].text()).toBe(
                "The Museum · 4 images · IIIF Presentation 3",
            );
            expect(inDialog(".check-text")[0].text()).toContain(
                "will be added as a partner image server",
            );
            expect(canvasNames()).toEqual([
                "#1Letter 1",
                "#2Canvas 2",
                "#3Letter 3",
                "#4Letter 4",
            ]);
            expect(inDialog(".canvas.unavailable")[0].text()).toContain(
                "No IIIF image",
            );
            expect(inDialog(".thumbnail")[0].attributes("src")).toBe(
                `${PARTNER_IMAGES}letter-1/full/!96,96/0/default.jpg`,
            );
            // Without its size, the thumbnail is asked for at 96.
            expect(inDialog(".thumbnail")[1].attributes("src")).toBe(
                `${PARTNER_IMAGES}letter-2/full/!96,96/0/default.jpg`,
            );
            expect(chosenSummary()).toBe("3 of 3 chosen");
            expect(buttonLabelled("Add 3 images").exists()).toBe(true);
        });

        it("chooses none, all or some", async () => {
            checkMock.mockResolvedValue(previewOf());
            await openOnManifest();
            await checkAddress();

            await buttonLabelled("None").trigger("click");
            expect(chosenSummary()).toBe("0 of 3 chosen");
            expect(buttonLabelled("Add 0 images").attributes("disabled")).toBe(
                "",
            );

            await buttonLabelled("All").trigger("click");
            await canvasBox(4).trigger("click");
            expect(chosenSummary()).toBe("2 of 3 chosen");
        });

        it("adds the chosen images after the selected one", async () => {
            checkMock.mockResolvedValue(previewOf());
            addCanvasesMock.mockResolvedValue({
                images: [makeImage(6), makeImage(7)],
                warnings: ["Canvas 4 has more than one image; kept the first."],
                servers_added: [PARTNER_IMAGES],
            });
            const { added, visible } = await openOnManifest({
                selectedPosition: 5,
            });
            await checkAddress();
            await canvasBox(2).trigger("click");

            await buttonLabelled("Add 2 images").trigger("click");
            await flushPromises();

            expect(addCanvasesMock).toHaveBeenCalledWith(
                "service-1",
                MANIFEST,
                [1, 4],
                5,
            );
            expect(added).toEqual([
                {
                    imageIds: [makeImage(6).id, makeImage(7).id],
                    afterPosition: 5,
                },
            ]);
            expect(visible.value).toBe(false);
            const toast = document.body.querySelector(".p-toast")!.textContent;
            expect(toast).toContain("Added 2 images from the manifest");
            expect(toast).toContain(
                `${PARTNER_IMAGES} was added as a partner image server.`,
            );
            expect(toast).toContain("Canvas 4 has more than one image");
        });

        it("adds at the end, with nothing more to say", async () => {
            checkMock.mockResolvedValue(previewOf());
            addCanvasesMock.mockResolvedValue({
                images: [makeImage(13)],
                warnings: [],
                servers_added: [],
            });
            const { added } = await openOnManifest();
            await checkAddress();
            await buttonLabelled("None").trigger("click");
            await canvasBox(2).trigger("click");

            await buttonLabelled("Add 1 image").trigger("click");
            await flushPromises();

            expect(addCanvasesMock.mock.calls[0][3]).toBeNull();
            expect(added[0].afterPosition).toBeNull();
            expect(
                document.body.querySelector(".p-toast")!.textContent,
            ).toContain("Added 1 image from the manifest");
        });

        it("says why adding failed, and stays open", async () => {
            checkMock.mockResolvedValue(previewOf());
            addCanvasesMock.mockRejectedValue(
                new ApiError(400, "The manifest couldn't be read.", {}),
            );
            const { added, visible } = await openOnManifest();
            await checkAddress();

            await buttonLabelled("Add 3 images").trigger("click");
            await flushPromises();

            expect(inDialog(".note.failed")[0].text()).toBe(
                "The manifest couldn't be read.",
            );
            expect(added).toEqual([]);
            expect(visible.value).toBe(true);

            addCanvasesMock.mockRejectedValue("offline");
            await buttonLabelled("Add 3 images").trigger("click");
            await flushPromises();
            expect(inDialog(".note.failed")[0].text()).toBe("offline");
        });

        it("says why the address couldn't be read, until it changes", async () => {
            checkMock.mockRejectedValueOnce(
                new ApiError(400, "This isn't a IIIF manifest.", {}),
            );
            checkMock.mockRejectedValueOnce("offline");
            await openOnManifest();

            await checkAddress("https://museum.example/page");
            expect(inDialog(".p-message")[0].text()).toContain(
                "This isn't a IIIF manifest.",
            );

            await checkAddress("https://museum.example/other");
            expect(inDialog(".p-message")[0].text()).toContain("offline");

            await new DOMWrapper(addressInput()).setValue("");
            expect(inDialog(".p-message")).toEqual([]);
        });

        it("forgets the manifest when the address changes", async () => {
            checkMock.mockResolvedValue(previewOf());
            await openOnManifest();
            await checkAddress();

            await new DOMWrapper(addressInput()).setValue(`${MANIFEST}/2`);

            expect(inDialog(".canvas")).toEqual([]);
            expect(
                inDialog(".footer button").some((button) =>
                    button.text().startsWith("Add "),
                ),
            ).toBe(false);
        });

        it("checks on Enter, and a link dropped on the address", async () => {
            checkMock.mockResolvedValue(previewOf());
            await openOnManifest();
            const input = new DOMWrapper(addressInput());

            await input.trigger("keydown", { key: "Enter" });
            expect(checkMock).not.toHaveBeenCalled();
            await input.setValue(MANIFEST);
            await input.trigger("keydown", { key: "Enter" });
            await flushPromises();
            expect(checkMock).toHaveBeenCalledTimes(1);

            const drop = (types: Record<string, string>) => {
                const event = new Event("drop", { cancelable: true });
                Object.defineProperty(event, "dataTransfer", {
                    value: { getData: (type: string) => types[type] ?? "" },
                });
                addressInput().dispatchEvent(event);
            };
            drop({ "text/uri-list": "" });
            addressInput().dispatchEvent(
                new Event("drop", { cancelable: true }),
            );
            await flushPromises();
            expect(checkMock).toHaveBeenCalledTimes(1);

            drop({ "text/plain": `${MANIFEST}/2\n# a comment` });
            await flushPromises();
            expect(addressInput().value).toBe(`${MANIFEST}/2`);
            expect(checkMock).toHaveBeenLastCalledWith(
                "service-1",
                `${MANIFEST}/2`,
            );
        });

        it("names an untitled manifest, and goes back to uploads", async () => {
            checkMock.mockResolvedValue(
                previewOf({
                    label: {},
                    provider: "",
                    presentation_version: "2",
                }),
            );
            await openOnManifest();
            await checkAddress();

            expect(inDialog(".found strong")[0].text()).toBe(
                "Untitled manifest",
            );
            expect(inDialog(".found .hint")[0].text()).toBe(
                "4 images · IIIF Presentation 2",
            );

            await buttonLabelled("Upload files").trigger("click");
            expect(inDialog(".empty strong")[0].text()).toBe(
                "Drop image files here",
            );
            expect(inDialog(".starting").length).toBe(1);
        });
    });

    describe("from image URLs", () => {
        const READY = `${PARTNER_IMAGES}letter%201.jpg`;
        const SECOND = `${PARTNER_IMAGES}letter-2`;
        const GONE = `${PARTNER_IMAGES}gone`;

        function previewOf(): ImageAddressesPreview {
            return {
                images: [
                    {
                        address: READY,
                        width: 2000,
                        height: 3000,
                        api_version: "3",
                        error: "",
                    },
                    {
                        address: GONE,
                        width: null,
                        height: null,
                        api_version: null,
                        error: "No answer.",
                    },
                    {
                        address: SECOND,
                        width: 800,
                        height: 600,
                        api_version: "2",
                        error: "",
                    },
                ],
                servers: [
                    {
                        base_url: PARTNER_IMAGES,
                        api_version: "3",
                        image_count: 2,
                        server_id: null,
                        kind: "partner",
                        answers: true,
                        cors_allowed: true,
                    },
                ],
            };
        }

        function addressesInput(): DOMWrapper<Element> {
            return inDialog("#add-images-addresses")[0];
        }

        async function checkAddresses(text: string) {
            await addressesInput().setValue(text);
            await buttonLabelled("Check").trigger("click");
            await flushPromises();
        }

        it("checks each address and says what it gives", async () => {
            checkAddressesMock.mockResolvedValue(previewOf());
            await openOn("From image URLs");

            expect(inDialog(".source.active")[0].text()).toBe(
                "From image URLs",
            );
            expect(inDialog(".starting").length).toBe(1);
            expect(buttonLabelled("Check").attributes("disabled")).toBe("");
            await checkAddresses(`${READY}\r\n${GONE}\n${SECOND}/info.json`);

            expect(checkAddressesMock).toHaveBeenCalledWith("service-1", [
                READY,
                GONE,
                `${SECOND}/info.json`,
            ]);
            expect(inDialog(".check-text")[0].text()).toContain(
                "will be added as a partner image server",
            );
            expect(inDialog(".found-heading .hint")[0].text()).toBe(
                "2 of 3 images can be added",
            );
            expect(
                inDialog(".address-row").map((row) => [
                    row.find(".address").text(),
                    row.classes("failed"),
                ]),
            ).toEqual([
                [READY, false],
                [GONE, true],
                [SECOND, false],
            ]);
            expect(inDialog(".address-row .size")[0].text()).toBe(
                "2000 × 3000",
            );
            expect(inDialog(".address-row .reason")[0].text()).toBe(
                "No answer.",
            );
            expect(inDialog(".address-row img")[1].attributes("src")).toBe(
                `${SECOND}/full/!64,64/0/default.jpg`,
            );
            expect(buttonLabelled("Add 2 images").exists()).toBe(true);
        });

        it("adds the images that can be added, with their starting fields", async () => {
            checkAddressesMock.mockResolvedValue(previewOf());
            addAddressesMock.mockResolvedValue({
                images: [makeImage(5), makeImage(6)],
                servers_added: [PARTNER_IMAGES],
            });
            const { wrapper, added, visible } = await openOn(
                "From image URLs",
                { selectedPosition: 4 },
            );
            await checkAddresses(`${READY}\n${GONE}\n${SECOND}`);
            await dateInput().setValue("1921-03");

            await buttonLabelled("Add 2 images").trigger("click");
            await flushPromises();

            expect(addAddressesMock).toHaveBeenCalledWith("service-1", {
                images: [
                    { url: READY, label: { en: ["letter 1"] } },
                    { url: SECOND, label: { en: ["letter-2"] } },
                ],
                after_position: 4,
                rights: CC_BY,
                nav_date: "1921-03-01T00:00:00Z",
            });
            expect(added).toEqual([
                {
                    imageIds: [makeImage(5).id, makeImage(6).id],
                    afterPosition: 4,
                },
            ]);
            expect(visible.value).toBe(false);
            const toast = document.body.querySelector(".p-toast")!.textContent;
            expect(toast).toContain("Added 2 images from their addresses");
            expect(toast).toContain(
                `${PARTNER_IMAGES} was added as a partner image server.`,
            );
            expect(wrapper.exists()).toBe(true);
        });

        it("can leave the labels empty, with no date", async () => {
            checkAddressesMock.mockResolvedValue(previewOf());
            addAddressesMock.mockResolvedValue({
                images: [makeImage(13)],
                servers_added: [],
            });
            const { wrapper } = await openOn("From image URLs");
            await checkAddresses(READY);
            const labels = wrapper.findAllComponents(Select)[0];
            expect(
                (labels.props("options") as { label: string }[]).map(
                    (option) => option.label,
                )[0],
            ).toBe("Names from the addresses");

            labels.vm.$emit("update:modelValue", "empty");
            await flushPromises();
            await buttonLabelled("Add 2 images").trigger("click");
            await flushPromises();

            const request = addAddressesMock.mock.calls[0][1];
            expect(request.images[0].label).toEqual({});
            expect(request.after_position).toBeNull();
            expect(request.nav_date).toBeUndefined();
            expect(
                document.body.querySelector(".p-toast")!.textContent,
            ).toContain("Added 1 image from its address");
        });

        it("waits for a valid date, and says why adding failed", async () => {
            checkAddressesMock.mockResolvedValue(previewOf());
            addAddressesMock.mockRejectedValue(
                new ApiError(
                    400,
                    "https://images.example/gone: No answer.",
                    {},
                ),
            );
            const { visible } = await openOn("From image URLs");
            await checkAddresses(READY);

            await dateInput().setValue("March");
            expect(buttonLabelled("Add 2 images").attributes("disabled")).toBe(
                "",
            );
            await dateInput().setValue("");
            await buttonLabelled("Add 2 images").trigger("click");
            await flushPromises();

            expect(inDialog(".note.failed")[0].text()).toBe(
                "https://images.example/gone: No answer.",
            );
            expect(visible.value).toBe(true);
        });

        it("says why the addresses couldn't be checked, until they change", async () => {
            checkAddressesMock.mockRejectedValueOnce(
                new ApiError(400, "Add at most 100 images at a time.", {}),
            );
            checkAddressesMock.mockRejectedValueOnce("offline");
            await openOn("From image URLs");

            await checkAddresses(READY);
            expect(inDialog(".p-message")[0].text()).toContain(
                "Add at most 100 images at a time.",
            );
            await checkAddresses(SECOND);
            expect(inDialog(".p-message")[0].text()).toContain("offline");

            await addressesInput().setValue("");
            expect(inDialog(".p-message")).toEqual([]);
        });

        it("forgets what was found when the addresses change", async () => {
            checkAddressesMock.mockResolvedValue(previewOf());
            await openOn("From image URLs");
            await checkAddresses(READY);

            await addressesInput().setValue(SECOND);

            expect(inDialog(".address-row")).toEqual([]);
            expect(
                inDialog(".footer button").some((button) =>
                    button.text().startsWith("Add "),
                ),
            ).toBe(false);
        });
    });
});
