import { enableAutoUnmount, flushPromises } from "@vue/test-utils";

import IiifApp from "@/arches_iiif/IiifApp.vue";
import PreviewManifestDialog from "@/arches_iiif/ServicePage/components/PreviewManifestDialog.vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    ApiError,
    deleteServiceImage,
    fetchFieldValues,
    fetchManifestPreview,
    fetchImageServers,
    fetchFields,
    fetchSections,
    fetchService,
    fetchServiceImages,
    fetchServiceNeighbours,
    fetchServices,
    onServiceEdited,
    updateService,
} from "@/arches_iiif/api.ts";
import {
    RouterViewHost,
    makeImages,
    makeService,
    mountPage,
    pageOf,
} from "@/arches_iiif/test-utils.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchService: vi.fn(),
    fetchManifestPreview: vi.fn(),
    fetchServiceNeighbours: vi.fn(),
    fetchServices: vi.fn(),
    fetchServiceImages: vi.fn(),
    fetchImageServers: vi.fn(),
    deleteServiceImage: vi.fn(),
    fetchFields: vi.fn(),
    fetchFieldValues: vi.fn(),
    fetchSections: vi.fn(),
    updateService: vi.fn(),
    onServiceEdited: vi.fn(() => () => true),
}));

const fetchServiceMock = vi.mocked(fetchService);
const fetchNeighboursMock = vi.mocked(fetchServiceNeighbours);
const fetchServicesMock = vi.mocked(fetchServices);

async function mountService(serviceId = "service-1") {
    const mounted = await mountPage(RouterViewHost, {
        path: `/plugins/arches-iiif/services/${serviceId}`,
    });
    await flushPromises();
    return mounted;
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    fetchServiceMock.mockReset();
    fetchNeighboursMock.mockReset();
    fetchServicesMock.mockReset();
    fetchNeighboursMock.mockResolvedValue({
        position: 1,
        count: 1,
        previous: null,
        next: null,
    });
    fetchServicesMock.mockResolvedValue({
        count: 0,
        next: null,
        previous: null,
        results: [],
    });
    vi.mocked(fetchServiceImages).mockResolvedValue(pageOf(makeImages(2)));
    vi.mocked(fetchFields).mockResolvedValue([]);
    vi.mocked(fetchFieldValues).mockResolvedValue(pageOf([]));
    vi.mocked(fetchSections).mockResolvedValue([]);
    vi.mocked(fetchImageServers).mockResolvedValue([]);
    vi.mocked(deleteServiceImage).mockResolvedValue(undefined);
});

describe("ServicePage", () => {
    it("opens a larger service on the Images tab, with the title and counts in the header", async () => {
        fetchServiceMock.mockResolvedValue(
            makeService({ image_count: 13, section_count: 2 }),
        );

        const { wrapper, router } = await mountService();

        expect(router.currentRoute.value.name).toBe("service-images");
        expect(wrapper.find("h1").text()).toBe("Ledger");
        expect(fetchServiceMock).toHaveBeenCalledWith("service-1");
        const images = wrapper.find(".service-tabs .tab.active");
        expect(images.text()).toBe("Images13");
        expect(images.attributes("aria-current")).toBe("page");
        expect(images.attributes("href")).toBe(
            "/plugins/arches-iiif/services/service-1/images",
        );
        expect(vi.mocked(fetchServiceImages)).toHaveBeenCalledWith(
            "service-1",
            { limit: 500, offset: 0 },
        );
        expect(wrapper.find(".images-tab .results-bar").text()).toContain(
            "2 of 2 images",
        );
    });

    it("offers Preview manifest, and Save only when a tab has changes", async () => {
        fetchServiceMock.mockResolvedValue(makeService({ section_count: 3 }));

        const { wrapper } = await mountService();

        expect(wrapper.find(".service-tabs a.tab:nth-of-type(3)").text()).toBe(
            "Sections3",
        );
        const buttons = wrapper.findAll(".service-header .actions button");
        expect(buttons.map((button) => button.text())).toEqual([
            "Preview manifest",
            "Save",
        ]);
        expect(
            buttons.map(
                (button) => button.attributes("disabled") !== undefined,
            ),
        ).toEqual([false, true]);
        expect(
            wrapper
                .find(".service-header .actions span[title]")
                .attributes("title"),
        ).toBe(
            "The Images, Viewer and Sections tabs save each change as you make it.",
        );
        expect(wrapper.find(".service-header .status").text()).toBe("Draft");
    });

    it("shows the live version in the header", async () => {
        fetchServiceMock.mockResolvedValue(
            makeService({ published_version: 4 }),
        );

        const { wrapper } = await mountService();

        const status = wrapper.find(".service-header .status");
        expect(status.text()).toBe("Version 4 live");
        expect(status.classes()).toContain("live");
    });

    it("offers Publish changes once an edit to this service is saved", async () => {
        fetchServiceMock.mockResolvedValue(
            makeService({ published_version: 4 }),
        );
        const { wrapper, router } = await mountService();
        expect(wrapper.find(".service-header .publish-changes").exists()).toBe(
            false,
        );
        const listener = vi.mocked(onServiceEdited).mock.lastCall![0];

        listener("service-2");
        await flushPromises();
        expect(wrapper.find(".service-header .publish-changes").exists()).toBe(
            false,
        );

        listener("service-1");
        await flushPromises();
        const button = wrapper.find(".service-header .publish-changes");
        expect(button.text()).toBe("Publish changes");
        expect(button.attributes("href")).toBe(
            "/plugins/arches-iiif/services/service-1/publish",
        );
        expect(button.attributes("title")).toBe(
            "Edits saved since version 4 reach viewers when you publish again.",
        );

        await router.push("/plugins/arches-iiif/services/service-1/publish");
        await flushPromises();
        expect(wrapper.find(".service-header .publish-changes").exists()).toBe(
            false,
        );
    });

    it("doesn't mark a draft's changes: all of it is unpublished", async () => {
        fetchServiceMock.mockResolvedValue(
            makeService({ has_unpublished_changes: true }),
        );

        const { wrapper } = await mountService();

        expect(wrapper.find(".service-header .status").text()).toBe("Draft");
        expect(wrapper.find(".service-header .publish-changes").exists()).toBe(
            false,
        );
    });

    it.each([
        [1, "service-viewer"],
        [12, "service-viewer"],
        [0, "service-images"],
        [13, "service-images"],
    ])(
        "opens a service of %i images on its opening tab",
        async (imageCount, routeName) => {
            fetchServiceMock.mockResolvedValue(
                makeService({ image_count: imageCount }),
            );

            const { router } = await mountService();

            expect(router.currentRoute.value.name).toBe(routeName);
        },
    );

    it("goes to the Viewer and back through the tabs", async () => {
        fetchServiceMock.mockResolvedValue(makeService({ image_count: 2 }));
        const { wrapper, router } = await mountService();
        const tabs = () => wrapper.findAll(".service-tabs a.tab");

        expect(tabs().map((tab) => tab.text())).toEqual([
            "Images2",
            "Viewer",
            "Sections",
            "Details",
            "Publish",
        ]);
        expect(wrapper.find(".service-tabs .tab.active").text()).toBe("Viewer");
        await tabs()[0].trigger("click");
        await flushPromises();

        expect(router.currentRoute.value.name).toBe("service-images");
    });

    describe("previewing the manifest", () => {
        const PREVIEW = {
            manifest_v3: { type: "Manifest", id: "v3-id" },
            manifest_v2: { "@type": "sc:Manifest", "@id": "v2-id" },
        };

        function dialog(): HTMLElement {
            return [
                ...document.body.querySelectorAll<HTMLElement>(".p-dialog"),
            ].at(-1)!;
        }

        async function openPreview(path?: string) {
            fetchServiceMock.mockResolvedValue(makeService());
            const mounted = path
                ? await mountPage(RouterViewHost, { path })
                : await mountService();
            await flushPromises();
            await mounted.wrapper
                .findAll(".service-header .actions button")
                .find((button) => button.text() === "Preview manifest")!
                .trigger("click");
            await flushPromises();
            return mounted;
        }

        it("shows the manifest publishing would make, in either version", async () => {
            vi.mocked(fetchManifestPreview).mockResolvedValue(PREVIEW);

            await openPreview();

            expect(fetchManifestPreview).toHaveBeenCalledWith("service-1");
            expect(dialog().querySelector(".p-dialog-title")!.textContent).toBe(
                "Preview manifest",
            );
            expect(dialog().textContent).toContain(
                "It isn’t published, so viewers can’t open it yet.",
            );
            expect(dialog().querySelector(".p-message")).toBeNull();
            expect(dialog().querySelector("pre")!.textContent).toContain(
                '"id": "v3-id"',
            );

            [...dialog().querySelectorAll<HTMLElement>(".p-togglebutton")]
                .find((button) => button.textContent === "Version 2")!
                .click();
            await flushPromises();

            expect(dialog().querySelector("pre")!.textContent).toContain(
                '"@id": "v2-id"',
            );
        });

        it("says the Details tab's unsaved changes aren't in it", async () => {
            vi.mocked(fetchManifestPreview).mockResolvedValue(PREVIEW);
            const { wrapper } = await openPreview(
                "/plugins/arches-iiif/services/service-1/details",
            );
            dialog()
                .querySelector<HTMLButtonElement>(".p-dialog-close-button")!
                .click();
            await flushPromises();
            expect(
                wrapper.findComponent(PreviewManifestDialog).props("visible"),
            ).toBe(false);

            await wrapper.find("#service-details-label").setValue("Renamed");
            await wrapper
                .findAll(".service-header .actions button")
                .find((button) => button.text() === "Preview manifest")!
                .trigger("click");
            await flushPromises();

            expect(dialog().querySelector(".p-message")!.textContent).toContain(
                "Changes not saved yet aren’t in it.",
            );
            expect(fetchManifestPreview).toHaveBeenCalledTimes(2);
        });

        it("says why the preview couldn't be made", async () => {
            vi.mocked(fetchManifestPreview).mockRejectedValue(
                new Error("Server error"),
            );

            const { wrapper } = await openPreview();

            expect(dialog().querySelector(".p-message")!.textContent).toContain(
                "Server error",
            );
            expect(dialog().querySelector("pre")).toBeNull();

            dialog()
                .querySelector<HTMLButtonElement>(".actions button")!
                .click();
            await flushPromises();

            expect(
                wrapper.findComponent(PreviewManifestDialog).props("visible"),
            ).toBe(false);
        });
    });

    describe("a service linked to a partner's manifest", () => {
        const SOURCE_URL = "https://museum.example/iiif/ledger/manifest";

        function linked(overrides = {}) {
            return makeService({
                image_count: 13,
                source_url: SOURCE_URL,
                is_linked: true,
                source_version: "3",
                source_servers: [
                    {
                        id: "partner",
                        name: "images.museum.example",
                        kind: "partner",
                        owner: "The Museum",
                    },
                ],
                source_checked_at: `${new Date().getFullYear()}-03-04T10:00:00Z`,
                source_updated_at: `${new Date().getFullYear()}-03-04T10:00:00Z`,
                ...overrides,
            });
        }

        it("says it is read only and where it comes from", async () => {
            fetchServiceMock.mockResolvedValue(linked());

            const { wrapper } = await mountService();

            expect(wrapper.find(".service-header .partner-tag").text()).toBe(
                "Partner · read only",
            );
            expect(wrapper.find(".service-header .status").exists()).toBe(
                false,
            );
            const actions = wrapper.findAll(".service-header .actions a");
            expect(actions.map((action) => action.text())).toEqual([
                "Partner’s manifest",
                "Make a copy",
            ]);
            expect(actions[0].attributes("href")).toBe(SOURCE_URL);
            expect(actions[0].attributes("target")).toBe("_blank");
            expect(actions[1].attributes("href")).toBe(
                "/plugins/arches-iiif/services/service-1/source",
            );
            expect(wrapper.findAll(".service-tabs a.tab").at(-1)!.text()).toBe(
                "Source",
            );

            const note = wrapper.find(".partner-note");
            expect(note.attributes("role")).toBe("note");
            expect(note.find(".partner-note-text").text()).toMatch(
                /^Hosted by The Museum\.You can view, search and link these images, but changes are made by the partner\.Last checked Mar 4 at /,
            );
            expect(note.find(".partner-note-text a").attributes("href")).toBe(
                "/plugins/arches-iiif/servers/partner",
            );
            expect(note.find("a.p-button").text()).toBe("About this source");
        });

        it("says a partner hosts it when it doesn't know who", async () => {
            fetchServiceMock.mockResolvedValue(linked({ source_servers: [] }));

            const { wrapper } = await mountService();

            expect(wrapper.find(".partner-note-text").text()).toContain(
                "Hosted by a partner.",
            );
        });

        it("has Source in place of Publish, without the note's link", async () => {
            fetchServiceMock.mockResolvedValue(linked());
            const { wrapper, router } = await mountService();

            await router.push(
                "/plugins/arches-iiif/services/service-1/publish",
            );
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-source");
            expect(wrapper.find(".source-tab").exists()).toBe(true);
            expect(wrapper.find(".partner-note a.p-button").exists()).toBe(
                false,
            );
        });

        it("sends a service that isn't linked from Source to Publish", async () => {
            fetchServiceMock.mockResolvedValue(makeService());
            const { wrapper, router } = await mountService();

            await router.push("/plugins/arches-iiif/services/service-1/source");
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-publish");
            expect(wrapper.find(".partner-note").exists()).toBe(false);
        });
    });

    it("loads the service again when a tab removes images", async () => {
        fetchServiceMock.mockResolvedValueOnce(makeService({ image_count: 2 }));
        fetchServiceMock.mockResolvedValueOnce(makeService({ image_count: 1 }));
        const { wrapper } = await mountPage(IiifApp, {
            path: "/plugins/arches-iiif/services/service-1/images",
        });
        await flushPromises();

        await wrapper.find(".image-card .select").setValue(true);
        await wrapper
            .findAll(".results-bar button")
            .find((button) => button.text() === "Remove image")!
            .trigger("click");
        await flushPromises();
        document.body
            .querySelector<HTMLButtonElement>(".p-confirmdialog-accept-button")!
            .click();
        await flushPromises();

        expect(fetchServiceMock).toHaveBeenCalledTimes(2);
        expect(wrapper.find(".service-tabs .tab.active").text()).toBe(
            "Images1",
        );
    });

    it("leaves out the Sections count when there are none", async () => {
        fetchServiceMock.mockResolvedValue(makeService());

        const { wrapper } = await mountService();

        expect(wrapper.findAll(".service-tabs .tab")[2].text()).toBe(
            "Sections",
        );
    });

    it("keeps the last service on screen until the next one loads", async () => {
        fetchServiceMock.mockResolvedValueOnce(makeService());
        const { wrapper, router } = await mountService();
        let finishLoading = (_service: ReturnType<typeof makeService>) => {};
        fetchServiceMock.mockReturnValueOnce(
            new Promise((resolve) => {
                finishLoading = resolve;
            }),
        );

        await router.push("/plugins/arches-iiif/services/service-2");
        await flushPromises();
        expect(wrapper.find("h1").text()).toBe("Ledger");

        finishLoading(makeService({ id: "service-2", label: {} }));
        await flushPromises();
        expect(wrapper.find("h1").text()).toBe("Untitled image service");
    });

    it("ignores a slow answer for a service it has moved on from", async () => {
        let finishFirst = (_service: ReturnType<typeof makeService>) => {};
        fetchServiceMock.mockReturnValueOnce(
            new Promise((resolve) => {
                finishFirst = resolve;
            }),
        );
        let failFirst = (_reason: unknown) => {};
        fetchServiceMock.mockReturnValueOnce(
            new Promise((_resolve, reject) => {
                failFirst = reject;
            }),
        );
        fetchServiceMock.mockResolvedValueOnce(
            makeService({ id: "service-3", label: { en: ["Third"] } }),
        );
        const { wrapper, router } = await mountService();
        await router.push("/plugins/arches-iiif/services/service-2");
        await router.push("/plugins/arches-iiif/services/service-3");
        await flushPromises();

        finishFirst(makeService({ label: { en: ["Stale"] } }));
        failFirst(new Error("Stale error"));
        await flushPromises();

        expect(wrapper.find("h1").text()).toBe("Third");
        expect(wrapper.text()).not.toContain("Stale");
    });

    it("shows the service a tab saved", async () => {
        fetchServiceMock.mockResolvedValue(makeService({ image_count: 30 }));
        vi.mocked(fetchServiceImages).mockResolvedValue(pageOf(makeImages(30)));
        vi.mocked(updateService).mockResolvedValue(
            makeService({ image_count: 30, thumbnail_image: "image-4" }),
        );
        const { wrapper, router } = await mountService();
        await router.push(
            "/plugins/arches-iiif/services/service-1/viewer?image=4",
        );
        await flushPromises();

        await wrapper
            .findAll(".fix-image-panel .service-links button")[0]
            .trigger("click");
        await flushPromises();

        expect(
            wrapper.find(".fix-image-panel .service-links button").text(),
        ).toBe("Cover image ✓");
    });

    it("ignores a saved service it has moved on from", async () => {
        fetchServiceMock.mockImplementation(async (serviceId) =>
            makeService({ id: serviceId, image_count: 30 }),
        );
        vi.mocked(fetchServiceImages).mockResolvedValue(pageOf(makeImages(30)));
        let finish: () => void = () => {};
        vi.mocked(updateService).mockImplementation(
            () =>
                new Promise((resolve) => {
                    finish = () =>
                        resolve(
                            makeService({
                                image_count: 30,
                                label: { en: ["Saved"] },
                            }),
                        );
                }),
        );
        const { wrapper, router } = await mountService();
        await router.push(
            "/plugins/arches-iiif/services/service-1/viewer?image=4",
        );
        await flushPromises();
        await wrapper
            .findAll(".fix-image-panel .service-links button")[0]
            .trigger("click");

        await router.push("/plugins/arches-iiif/services/service-2/viewer");
        await flushPromises();
        finish();
        await flushPromises();

        expect(wrapper.find("h1").text()).toBe("Ledger");
    });

    it("shows a placeholder while loading", async () => {
        fetchServiceMock.mockReturnValue(new Promise(() => {}));

        const { wrapper } = await mountService();

        expect(wrapper.find(".header-placeholder .p-skeleton").exists()).toBe(
            true,
        );
        expect(wrapper.find(".service-header").exists()).toBe(false);
    });

    it("explains a service that doesn't exist", async () => {
        fetchServiceMock.mockRejectedValue(new ApiError(404, "Not found."));

        const { wrapper } = await mountService();

        expect(wrapper.text()).toContain(
            "This image service doesn't exist. It may have been deleted.",
        );
        expect(wrapper.find(".header-placeholder a").attributes("href")).toBe(
            "/plugins/arches-iiif",
        );
        expect(wrapper.find(".p-skeleton").exists()).toBe(false);
    });

    it("shows other errors as they are", async () => {
        fetchServiceMock.mockRejectedValueOnce(
            new ApiError(500, "Server error"),
        );
        const { wrapper, router } = await mountService();
        expect(wrapper.text()).toContain("Server error");

        fetchServiceMock.mockRejectedValueOnce("offline");
        await router.push("/plugins/arches-iiif/services/service-2");
        await flushPromises();
        expect(wrapper.text()).toContain("offline");
    });
});
