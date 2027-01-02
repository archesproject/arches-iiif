import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { defineComponent, h } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Toast from "openvue/toast";

import PartnerServiceForm from "@/arches_iiif/components/PartnerServiceForm.vue";
import {
    ApiError,
    addPartnerService,
    checkPartnerService,
} from "@/arches_iiif/api.ts";
import {
    makePartnerPreview,
    makeService,
    mountPage,
} from "@/arches_iiif/test-utils.ts";

import type { VueWrapper } from "@vue/test-utils";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    checkPartnerService: vi.fn(),
    addPartnerService: vi.fn(),
}));

const checkMock = vi.mocked(checkPartnerService);
const addMock = vi.mocked(addPartnerService);

const ADDRESS = "https://museum.example/iiif/ledger/manifest";

// The form with the toasts its page hosts.
const FormHost = defineComponent({
    setup() {
        return () => h("div", [h(PartnerServiceForm), h(Toast)]);
    },
});

async function mountForm() {
    const mounted = await mountPage(FormHost);
    await flushPromises();
    return mounted;
}

function form(): Element {
    return document.body.querySelector(".partner-service")!;
}

function emitted(wrapper: VueWrapper, event: string): number {
    return (
        wrapper.findComponent(PartnerServiceForm).emitted(event)?.length ?? 0
    );
}

function button(label: string): HTMLButtonElement {
    return [...form().querySelectorAll<HTMLButtonElement>("button")].find(
        (candidate) => candidate.textContent?.trim() === label,
    )!;
}

function addressInput(): HTMLInputElement {
    return form().querySelector<HTMLInputElement>(".address-row input")!;
}

async function type(value: string): Promise<void> {
    const input = addressInput();
    input.value = value;
    input.dispatchEvent(new Event("input"));
    await flushPromises();
}

async function click(label: string): Promise<void> {
    button(label).click();
    await flushPromises();
}

async function checkAddress(): Promise<void> {
    await type(`  ${ADDRESS} `);
    await click("Check");
}

function checkTexts(): string[] {
    return [...form().querySelectorAll(".check-text")].map(
        (check) => check.textContent?.trim() ?? "",
    );
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    checkMock.mockReset();
    addMock.mockReset();
    checkMock.mockResolvedValue(makePartnerPreview());
});

describe("PartnerServiceForm", () => {
    it("checks the address and shows what adding it would give", async () => {
        await mountForm();
        expect(button("Check").disabled).toBe(true);
        expect(button("Link service").disabled).toBe(true);

        await checkAddress();

        expect(checkMock).toHaveBeenCalledWith(ADDRESS);
        expect(form().querySelector(".found strong")!.textContent).toBe(
            "Accession ledger",
        );
        expect(form().querySelector(".found .hint")!.textContent).toBe(
            "The Museum · 3 images · IIIF Presentation 3",
        );
        const thumbnails = [
            ...form().querySelectorAll<HTMLImageElement>(".preview-image"),
        ].map((image) => image.getAttribute("src"));
        expect(thumbnails).toEqual([
            "https://images.museum.example/iiif/3/page-1/full/!96,96/0/default.jpg",
            "https://images.museum.example/iiif/3/page-2/full/!96,96/0/default.jpg",
            "https://images.museum.example/iiif/3/page-3/full/!96,96/0/default.jpg",
        ]);
        expect(checkTexts()[0]).toBe(
            "Valid IIIF Presentation 3 manifest · 3 images",
        );
        expect(button("Link service").disabled).toBe(false);
    });

    it("names an untitled manifest, and leaves out a provider it doesn't name", async () => {
        checkMock.mockResolvedValue(
            makePartnerPreview({ label: {}, provider: "" }),
        );
        await mountForm();

        await checkAddress();

        expect(form().querySelector(".found strong")!.textContent).toBe(
            "Untitled image service",
        );
        expect(form().querySelector(".found .hint")!.textContent).toBe(
            "3 images · IIIF Presentation 3",
        );
    });

    it("checks when Enter is pressed, if there is an address", async () => {
        await mountForm();

        addressInput().dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter" }),
        );
        await flushPromises();
        expect(checkMock).not.toHaveBeenCalled();

        await type(ADDRESS);
        addressInput().dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter" }),
        );
        await flushPromises();
        expect(checkMock).toHaveBeenCalledWith(ADDRESS);
    });

    it("checks a link dropped on the address", async () => {
        await mountForm();
        const drop = (types: Record<string, string>) => {
            const event = new Event("drop", { cancelable: true });
            Object.defineProperty(event, "dataTransfer", {
                value: { getData: (type: string) => types[type] ?? "" },
            });
            addressInput().dispatchEvent(event);
            return event;
        };

        drop({ "text/uri-list": "" });
        // Dropped files, say, carry no text.
        addressInput().dispatchEvent(new Event("drop", { cancelable: true }));
        await flushPromises();
        expect(checkMock).not.toHaveBeenCalled();

        const event = drop({ "text/uri-list": `${ADDRESS}\r\n# a comment` });
        await flushPromises();

        expect(event.defaultPrevented).toBe(true);
        expect(addressInput().value).toBe(ADDRESS);
        expect(checkMock).toHaveBeenCalledWith(ADDRESS);
    });

    it("says why the address couldn't be read, until it changes", async () => {
        checkMock.mockRejectedValue(
            new ApiError(400, "This isn't a IIIF manifest.", {
                url: ["This isn't a IIIF manifest."],
            }),
        );
        await mountForm();

        await checkAddress();

        expect(form().querySelector(".p-message")!.textContent).toContain(
            "This isn't a IIIF manifest.",
        );
        expect(form().querySelector(".found")).toBeNull();

        await type("https://museum.example/other");
        expect(form().querySelector(".p-message")).toBeNull();
    });

    it("needs checking again after the address changes", async () => {
        await mountForm();
        await checkAddress();

        await type("https://museum.example/other");

        expect(form().querySelector(".found")).toBeNull();
        expect(button("Link service").disabled).toBe(true);
    });

    it("links to it, then opens the new service", async () => {
        addMock.mockResolvedValue({
            ...makeService({ id: "linked-1", is_linked: true }),
            warnings: ["Canvas 4 has no IIIF image service; not imported."],
        });
        const { wrapper, router } = await mountForm();
        await checkAddress();

        await click("Link service");

        expect(addMock).toHaveBeenCalledWith(ADDRESS, "link");
        expect(emitted(wrapper, "added")).toBe(1);
        expect(router.currentRoute.value.fullPath).toBe(
            "/plugins/arches-iiif/services/linked-1",
        );
        const toast = document.body.querySelector(".p-toast")!.textContent;
        expect(toast).toContain("Linked “Ledger”");
        expect(toast).toContain(
            "Canvas 4 has no IIIF image service; not imported.",
        );
    });

    it("makes an editable copy when that is chosen", async () => {
        addMock.mockResolvedValue({
            ...makeService({ id: "copy-1", label: {} }),
            warnings: [],
        });
        await mountForm();
        await checkAddress();
        const modes = [...form().querySelectorAll<HTMLButtonElement>(".mode")];
        expect(modes.map((mode) => mode.getAttribute("aria-checked"))).toEqual([
            "true",
            "false",
        ]);

        modes[1].click();
        await flushPromises();
        expect(modes[1].getAttribute("aria-checked")).toBe("true");
        await click("Make copy");

        expect(addMock).toHaveBeenCalledWith(ADDRESS, "copy");
        // An untitled copy is named after what the check found.
        expect(document.body.querySelector(".p-toast")!.textContent).toContain(
            "Copied “Accession ledger”",
        );
    });

    it("says why it wasn't added, and stays put", async () => {
        addMock.mockRejectedValue("No answer from museum.example.");
        const { wrapper } = await mountForm();
        await checkAddress();

        await click("Link service");

        expect(emitted(wrapper, "added")).toBe(0);
        expect(form().querySelector(".p-message")!.textContent).toContain(
            "No answer from museum.example.",
        );
    });

    it("says when it is cancelled", async () => {
        const { wrapper } = await mountForm();

        await click("Cancel");

        expect(emitted(wrapper, "cancelled")).toBe(1);
        expect(addMock).not.toHaveBeenCalled();
    });
});
