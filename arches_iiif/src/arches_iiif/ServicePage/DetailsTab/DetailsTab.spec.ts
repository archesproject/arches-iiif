import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { defineComponent, h } from "vue";
import { RouterView } from "vue-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import InputText from "openvue/inputtext";
import Select from "openvue/select";
import Textarea from "openvue/textarea";
import Toast from "openvue/toast";

import SidePanel from "@/arches_iiif/ServicePage/components/SidePanel.vue";
import LeaveDialog from "@/arches_iiif/ServicePage/DetailsTab/components/LeaveDialog.vue";
import ProviderDialog from "@/arches_iiif/ServicePage/DetailsTab/components/ProviderDialog.vue";
import {
    ApiError,
    createField,
    deleteField,
    deleteService,
    fetchFieldValues,
    fetchFields,
    fetchImageServerSetup,
    fetchImageServers,
    fetchLanguages,
    fetchSections,
    fetchService,
    fetchServiceImages,
    fetchServiceNeighbours,
    fetchServices,
    renameField,
    setFieldValue,
    updateService,
} from "@/arches_iiif/api.ts";
import {
    makeImage,
    makeImageServer,
    makeImages,
    makeSection,
    makeServerSetup,
    makeService,
    mountPage,
    pageOf,
} from "@/arches_iiif/test-utils.ts";

import type { DOMWrapper, VueWrapper } from "@vue/test-utils";
import type { Router } from "vue-router";

import type {
    FieldDefinition,
    ImageServer,
    Service,
} from "@/arches_iiif/types.ts";

vi.mock("@/arches_iiif/api.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/arches_iiif/api.ts")>()),
    fetchService: vi.fn(),
    fetchServiceNeighbours: vi.fn(),
    fetchServices: vi.fn(),
    fetchServiceImages: vi.fn(),
    fetchImageServers: vi.fn(),
    fetchImageServerSetup: vi.fn(),
    fetchLanguages: vi.fn(),
    fetchFields: vi.fn(),
    fetchFieldValues: vi.fn(),
    fetchSections: vi.fn(),
    updateService: vi.fn(),
    createField: vi.fn(),
    renameField: vi.fn(),
    deleteField: vi.fn(),
    deleteService: vi.fn(),
    setFieldValue: vi.fn(),
}));

const DETAILS_PATH = "/plugins/arches-iiif/services/service-1/details";
const CC_BY_SA = "http://creativecommons.org/licenses/by-sa/4.0/";

const LOCAL: ImageServer = makeImageServer({
    id: "local",
    name: "Cantaloupe",
    upload_directory: "/images",
    is_default: true,
});

const ARCHIVE: ImageServer = makeImageServer({
    id: "archive",
    name: "Archive",
    upload_directory: "/archive",
});

// A local server without an upload directory: it takes no uploads.
const READ_ONLY: ImageServer = makeImageServer({
    id: "read-only",
    name: "Read-only",
});

const PARTNER: ImageServer = makeImageServer({
    id: "partner",
    name: "Partner museum",
    kind: "partner",
    base_url: "https://images.partner.example/iiif/",
});

const Host = defineComponent({
    setup() {
        return () => [h(RouterView), h(Toast)];
    },
});

function makeField(
    id: string,
    level: FieldDefinition["level"],
    label: string,
    filledCount = 0,
): FieldDefinition {
    return {
        id,
        level,
        label: label ? { en: [label] } : {},
        position: 1,
        filled_count: filledCount,
        created_at: "",
        updated_at: "",
    };
}

enableAutoUnmount(afterEach);

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchService).mockResolvedValue(makeService());
    vi.mocked(fetchServiceNeighbours).mockResolvedValue({
        position: 1,
        count: 2,
        previous: null,
        next: { id: "service-2", label: { en: ["Diary"] } },
    });
    vi.mocked(fetchServices).mockResolvedValue(pageOf([]));
    vi.mocked(fetchServiceImages).mockResolvedValue(pageOf(makeImages(3)));
    vi.mocked(fetchImageServers).mockResolvedValue([LOCAL, PARTNER]);
    vi.mocked(fetchFields).mockResolvedValue([]);
    vi.mocked(fetchFieldValues).mockResolvedValue(pageOf([]));
    vi.mocked(fetchSections).mockResolvedValue([]);
    vi.mocked(fetchImageServerSetup).mockResolvedValue(makeServerSetup());
});

async function mountTab(service: Service = makeService()) {
    vi.mocked(fetchService).mockResolvedValue(service);
    const mounted = await mountPage(Host, { path: DETAILS_PATH });
    await flushPromises();
    return mounted;
}

// A card's Save: the Service card's unless another card is named.
function saveButton(
    wrapper: VueWrapper,
    card = ".service-card",
): DOMWrapper<HTMLButtonElement> {
    return wrapper.find<HTMLButtonElement>(`${card} .card-actions .save`);
}

function cancelButton(
    wrapper: VueWrapper,
    card = ".service-card",
): DOMWrapper<HTMLButtonElement> {
    return wrapper.find<HTMLButtonElement>(`${card} .card-actions .cancel`);
}

function selectOf(wrapper: VueWrapper, controlId: string) {
    return wrapper
        .findAllComponents(Select)
        .find((select) => select.props("labelId") === controlId)!;
}

async function choose(
    wrapper: VueWrapper,
    controlId: string,
    value: unknown,
): Promise<void> {
    selectOf(wrapper, controlId).vm.$emit("update:modelValue", value);
    await flushPromises();
}

async function editTitle(wrapper: VueWrapper, title: string): Promise<void> {
    await wrapper.find("#service-details-label").setValue(title);
    await flushPromises();
}

function manifest(wrapper: VueWrapper): Record<string, unknown> {
    return JSON.parse(wrapper.find(".manifest-panel pre").text());
}

function dialogButton(name: string): HTMLButtonElement {
    return [
        ...document.body.querySelectorAll<HTMLButtonElement>(
            ".p-dialog button",
        ),
    ].find((button) => button.textContent?.includes(name))!;
}

async function goTo(router: Router, path: string): Promise<void> {
    void router.push(path);
    await flushPromises();
}

describe("DetailsTab", () => {
    describe("the Service card", () => {
        it("explains the required statement below its inputs", async () => {
            const { wrapper } = await mountTab();

            const field = wrapper
                .findAll(".panel-field")
                .find((candidate) =>
                    candidate.text().startsWith("Required statement"),
                )!;
            expect(field.find(".help").exists()).toBe(false);
            expect(field.find(".note").text()).toBe(
                "Text every IIIF viewer must show with these images, such as a credit line or a condition of use the image owner requires.",
            );
            expect(field.element.lastElementChild).toBe(
                field.find(".note").element,
            );
        });

        it("shows the service's fields, with nothing to save", async () => {
            const { wrapper } = await mountTab(
                makeService({
                    rights: CC_BY_SA,
                    required_statement: {
                        label: { en: ["Attribution"] },
                        value: { en: ["Archives"] },
                    },
                    behavior: ["paged"],
                    viewing_direction: "right-to-left",
                    image_server: "local",
                    start_image: "image-2",
                }),
            );

            expect(
                (
                    wrapper.find("#service-details-label")
                        .element as HTMLInputElement
                ).value,
            ).toBe("Ledger");
            expect(
                (
                    wrapper.find("#service-details-summary")
                        .element as HTMLTextAreaElement
                ).value,
            ).toBe("Accounts, 1921–1924");
            const statement = wrapper.findAll(".statement input");
            expect(
                statement.map(
                    (input) => (input.element as HTMLInputElement).value,
                ),
            ).toEqual(["Attribution", "Archives"]);
            expect(
                [
                    "service-details-image-server",
                    "service-details-rights",
                    "service-details-layout",
                    "service-details-direction",
                    "service-details-start",
                ].map((id) => selectOf(wrapper, id).props("modelValue")),
            ).toEqual(["local", CC_BY_SA, "paged", "right-to-left", "image-2"]);
            expect(wrapper.find(".service-card .language-tag").text()).toBe(
                "English",
            );
            expect(saveButton(wrapper).element.disabled).toBe(true);
            expect(cancelButton(wrapper).element.disabled).toBe(true);
            expect(wrapper.find(".service-header .actions").text()).toBe(
                "Preview manifest",
            );
        });

        describe("uploads go to", () => {
            beforeEach(() => {
                vi.mocked(fetchImageServers).mockResolvedValue([
                    LOCAL,
                    ARCHIVE,
                    READ_ONLY,
                    PARTNER,
                ]);
            });

            function labels(wrapper: VueWrapper): string[] {
                return selectOf(wrapper, "service-details-image-server")
                    .props("options")
                    .map((option: { label: string }) => option.label);
            }

            it("offers the default, then the servers that take uploads", async () => {
                const { wrapper } = await mountTab();

                expect(wrapper.find(".service-card").text()).toContain(
                    "Uploads go to",
                );
                expect(wrapper.find(".service-card").text()).toContain(
                    "Images already added stay where they are.",
                );
                expect(labels(wrapper)).toEqual([
                    "The default (Cantaloupe)",
                    "Cantaloupe · default",
                    "Archive",
                ]);
                expect(
                    selectOf(wrapper, "service-details-image-server").props(
                        "modelValue",
                    ),
                ).toBe("default");
            });

            it("keeps the service's server when it takes no uploads", async () => {
                const { wrapper } = await mountTab(
                    makeService({ image_server: "read-only" }),
                );

                expect(labels(wrapper)).toEqual([
                    "The default (Cantaloupe)",
                    "Cantaloupe · default",
                    "Archive",
                    "Read-only · takes no uploads",
                ]);
            });

            it("saves the default as none", async () => {
                const { wrapper } = await mountTab(
                    makeService({ image_server: "archive" }),
                );

                await choose(
                    wrapper,
                    "service-details-image-server",
                    "default",
                );
                await saveButton(wrapper).trigger("click");
                await flushPromises();

                expect(updateService).toHaveBeenCalledWith("service-1", {
                    image_server: null,
                });
            });

            it("counts the images on each server when there are several", async () => {
                vi.mocked(fetchServiceImages).mockResolvedValue(
                    pageOf([
                        makeImage(1, { image_server: "local" }),
                        makeImage(2, { image_server: "archive" }),
                        makeImage(3, { image_server: "local" }),
                        makeImage(4, { image_server: "gone" }),
                        makeImage(5, { image_server: "local" }),
                        makeImage(6),
                    ]),
                );
                const { wrapper } = await mountTab();

                expect(wrapper.find(".uploads-field .note").text()).toBe(
                    "3 images on Cantaloupe, 1 on Archive, and 1 on an unknown server",
                );
            });

            it("says nothing about where the images are when they share one server", async () => {
                vi.mocked(fetchServiceImages).mockResolvedValue(
                    pageOf([
                        makeImage(1, { image_server: "archive" }),
                        makeImage(2),
                    ]),
                );
                const { wrapper } = await mountTab();

                expect(wrapper.find(".uploads-field .note").exists()).toBe(
                    false,
                );
            });

            it("words a single image on the first server", async () => {
                vi.mocked(fetchServiceImages).mockResolvedValue(
                    pageOf([
                        makeImage(1, { image_server: "local" }),
                        makeImage(2, { image_server: "archive" }),
                    ]),
                );
                const { wrapper } = await mountTab();

                expect(wrapper.find(".uploads-field .note").text()).toBe(
                    "1 image on Cantaloupe and 1 on Archive",
                );
            });
        });

        it("treats a cleared text field as blank", async () => {
            const { wrapper } = await mountTab(
                makeService({
                    required_statement: {
                        label: { en: ["Attribution"] },
                        value: { en: ["Archives"] },
                    },
                }),
            );

            // One edit at a time, as typing makes them: the card's draft
            // model reads the tab's draft, which changes on the next render.
            for (const input of wrapper.findAllComponents(InputText)) {
                input.vm.$emit("update:modelValue", undefined);
                await flushPromises();
            }
            wrapper
                .findComponent(Textarea)
                .vm.$emit("update:modelValue", undefined);
            await flushPromises();

            expect(manifest(wrapper)).toMatchObject({ label: { none: [""] } });
            expect(manifest(wrapper)).not.toHaveProperty("summary");
            expect(manifest(wrapper)).not.toHaveProperty("requiredStatement");
        });

        it("shows no servers when they can't be listed", async () => {
            vi.mocked(fetchImageServers).mockRejectedValue(
                new Error("Offline"),
            );
            const { wrapper } = await mountTab();

            expect(
                selectOf(wrapper, "service-details-image-server").props(
                    "options",
                ),
            ).toEqual([
                {
                    value: "default",
                    label: "The default (no server takes uploads yet)",
                },
            ]);
        });

        it("says which image is the cover", async () => {
            const { wrapper } = await mountTab();

            expect(wrapper.find(".cover-name").text()).toBe("#1 Page 1");
            expect(wrapper.find(".cover-note").text()).toBe(
                "The first image, until you pick one with “Use as cover image” in the Viewer",
            );

            const picked = await mountTab(
                makeService({ thumbnail_image: "image-3" }),
            );
            expect(picked.wrapper.find(".cover-name").text()).toBe("#3 Page 3");
            expect(picked.wrapper.find(".cover-note").text()).toBe(
                "Image 3 · use “Use as cover image” in the Viewer to change it",
            );
        });

        it("names images by file name when untitled, and has no cover without images", async () => {
            vi.mocked(fetchServiceImages).mockResolvedValue(
                pageOf([makeImage(1, { label: {} })]),
            );
            const { wrapper } = await mountTab();

            expect(wrapper.find(".cover-name").text()).toBe("#1 page-1.jpg");

            vi.mocked(fetchServiceImages).mockResolvedValue(pageOf([]));
            const empty = await mountTab();
            expect(empty.wrapper.find(".cover-name").exists()).toBe(false);
            expect(empty.wrapper.find(".cover-note").text()).toBe(
                "The first image, once the service has images.",
            );
        });

        it("filters the Open at list for more than twelve images", async () => {
            vi.mocked(fetchServiceImages).mockResolvedValue(
                pageOf(makeImages(13)),
            );
            const { wrapper } = await mountTab();

            const start = selectOf(wrapper, "service-details-start");
            expect(start.props("filter")).toBe(true);
            expect(start.props("modelValue")).toBe("first");
            expect(start.props("options")).toHaveLength(14);
        });

        it("shows the provider when there is one", async () => {
            const { wrapper } = await mountTab();
            expect(wrapper.find(".provider-text").text()).toContain("Not set.");

            const provided = await mountTab(
                makeService({
                    provider: [
                        {
                            id: "https://museum.example/about",
                            type: "Agent",
                            label: { en: ["Example Museum"] },
                            homepage: [{ id: "https://museum.example" }],
                        },
                    ],
                }),
            );
            expect(provided.wrapper.find(".provider-text strong").text()).toBe(
                "Example Museum",
            );
            expect(provided.wrapper.find(".provider-home").text()).toBe(
                "https://museum.example",
            );

            const bare = await mountTab(
                makeService({ provider: [{ id: "x", type: "Agent" }] }),
            );
            expect(bare.wrapper.find(".provider-text strong").text()).toBe("");
            expect(bare.wrapper.find(".provider-home").text()).toBe("");
        });
    });

    describe("languages", () => {
        const BILINGUAL = makeService({
            label: { en: ["Ledger"], fr: ["Registre"] },
            summary: { en: ["Accounts"] },
        });

        function tagTexts(wrapper: VueWrapper): string[] {
            return wrapper
                .findAll(".service-card .language-tags > *")
                .map((tag) => tag.text())
                .filter(Boolean);
        }

        function otherTag(
            wrapper: VueWrapper,
            text: string,
        ): DOMWrapper<HTMLButtonElement> {
            return wrapper
                .findAll<HTMLButtonElement>(".service-card .language-tag.other")
                .find((tag) => tag.text().startsWith(text))!;
        }

        function dialogButton(label: string): HTMLButtonElement {
            const dialog = [...document.querySelectorAll(".p-dialog")].pop()!;
            return [...dialog.querySelectorAll("button")].find(
                (button) => button.textContent?.trim() === label,
            ) as HTMLButtonElement;
        }

        it("shows the editing language and the others with their counts", async () => {
            const { wrapper } = await mountTab(BILINGUAL);

            expect(tagTexts(wrapper)).toEqual([
                "English",
                "French · 1 of 2 fields",
                "+ Language",
            ]);
            expect(
                wrapper.find(".service-card .language-tag.editing").exists(),
            ).toBe(true);
        });

        it("switches every field to another language, hinting at the rest", async () => {
            const { wrapper } = await mountTab(BILINGUAL);

            await otherTag(wrapper, "French").trigger("click");
            await flushPromises();

            expect(tagTexts(wrapper)).toEqual([
                "French",
                "English · 2 of 2 fields",
                "+ Language",
            ]);
            const title = wrapper.find<HTMLInputElement>(
                "#service-details-label",
            );
            const summary = wrapper.find<HTMLTextAreaElement>(
                "#service-details-summary",
            );
            expect(title.element.value).toBe("Registre");
            expect(summary.element.value).toBe("");
            expect(summary.attributes("placeholder")).toBe(
                "Accounts (English)",
            );

            await summary.setValue("Comptes");
            vi.mocked(updateService).mockResolvedValue(BILINGUAL);
            await saveButton(wrapper).trigger("click");
            await flushPromises();

            expect(updateService).toHaveBeenCalledWith("service-1", {
                summary: { en: ["Accounts"], fr: ["Comptes"] },
            });
        });

        it("waits for unsaved changes before switching", async () => {
            const { wrapper } = await mountTab(BILINGUAL);

            await wrapper.find("#service-details-label").setValue("Ledger 1");

            const french = otherTag(wrapper, "French");
            expect(french.element.disabled).toBe(true);
            expect(french.attributes("title")).toBe(
                "Save or discard your changes before switching language.",
            );
            expect(
                wrapper.find<HTMLButtonElement>(".service-card .add-language")
                    .element.disabled,
            ).toBe(true);
        });

        it("adds a language Arches has, from + Language", async () => {
            vi.mocked(fetchLanguages).mockResolvedValue([
                { code: "en", name: "English" },
                { code: "fr", name: "French" },
                { code: "es", name: "Spanish" },
                { code: "de", name: "German" },
                { code: "qaa", name: "Local dialect" },
            ]);
            const { wrapper } = await mountTab(BILINGUAL);

            await wrapper.find(".service-card .add-language").trigger("click");
            await flushPromises();
            const select = wrapper
                .findAllComponents(Select)
                .find(
                    (each) => each.props("labelId") === "add-language-select",
                )!;
            expect(select.props("options")).toEqual([
                { value: "de", label: "German (de)" },
                { value: "qaa", label: "Local dialect (qaa)" },
                { value: "es", label: "Spanish (es)" },
            ]);
            expect(dialogButton("Edit in this language").disabled).toBe(true);

            select.vm.$emit("update:modelValue", "es");
            await flushPromises();
            dialogButton("Edit in this language").click();
            await flushPromises();

            expect(tagTexts(wrapper)[0]).toBe("Spanish");
            expect(
                wrapper.find<HTMLInputElement>("#service-details-label").element
                    .value,
            ).toBe("");
            expect(
                wrapper
                    .find("#service-details-label")
                    .attributes("placeholder"),
            ).toBe("Ledger (English)");
        });

        it("chooses with Enter once a language is picked, and can be cancelled", async () => {
            vi.mocked(fetchLanguages).mockResolvedValue([
                { code: "es", name: "Spanish" },
            ]);
            const { wrapper } = await mountTab(BILINGUAL);
            await wrapper.find(".service-card .add-language").trigger("click");
            await flushPromises();
            const form = document.querySelector(".add-language-form")!;

            form.dispatchEvent(new Event("submit"));
            await flushPromises();
            expect(document.querySelector(".add-language-form")).not.toBeNull();

            dialogButton("Cancel").click();
            await flushPromises();
            expect(tagTexts(wrapper)[0]).toBe("English");

            await wrapper.find(".service-card .add-language").trigger("click");
            await flushPromises();
            [...document.querySelectorAll(".p-dialog")]
                .pop()!
                .querySelector<HTMLButtonElement>(".p-dialog-close-button")!
                .click();
            await flushPromises();
            expect(tagTexts(wrapper)[0]).toBe("English");

            await wrapper.find(".service-card .add-language").trigger("click");
            await flushPromises();
            wrapper
                .findAllComponents(Select)
                .find(
                    (each) => each.props("labelId") === "add-language-select",
                )!
                .vm.$emit("update:modelValue", "es");
            await flushPromises();
            document
                .querySelector(".add-language-form")!
                .dispatchEvent(new Event("submit"));
            await flushPromises();

            expect(tagTexts(wrapper)[0]).toBe("Spanish");
        });

        it("says when Arches' languages can't be loaded", async () => {
            vi.mocked(fetchLanguages).mockRejectedValue(new Error("Offline"));
            const { wrapper } = await mountTab(BILINGUAL);

            await wrapper.find(".service-card .add-language").trigger("click");
            await flushPromises();

            expect(
                [...document.querySelectorAll(".p-dialog")].pop()!.textContent,
            ).toContain("Arches' languages couldn't be loaded.");
        });

        it("hints at an Other field's name and value in another language", async () => {
            vi.mocked(fetchFields).mockResolvedValue([
                {
                    ...makeField("collector", "service", ""),
                    label: { fr: ["Collecteur"] },
                },
            ]);
            vi.mocked(fetchFieldValues).mockResolvedValue(
                pageOf([
                    {
                        id: "value-1",
                        definition: "collector",
                        image: null,
                        section: null,
                        value: { fr: ["A. S."] },
                    },
                ]),
            );
            const { wrapper } = await mountTab();

            const row = wrapper.find(".other-fields-card input.name");
            expect((row.element as HTMLInputElement).value).toBe("");
            expect(row.attributes("placeholder")).toBe("Collecteur (French)");
            expect(
                wrapper
                    .find(".other-fields-card input.value")
                    .attributes("placeholder"),
            ).toBe("A. S. (French)");
        });
    });

    describe("summary formatting", () => {
        function summaryField(wrapper: VueWrapper): HTMLTextAreaElement {
            return wrapper.find<HTMLTextAreaElement>("#service-details-summary")
                .element;
        }

        async function select(
            wrapper: VueWrapper,
            start: number,
            end: number,
        ): Promise<void> {
            summaryField(wrapper).setSelectionRange(start, end);
        }

        async function tool(wrapper: VueWrapper, name: string): Promise<void> {
            await wrapper
                .find(
                    `.service-card .summary-tools button[aria-label="${name}"]`,
                )
                .trigger("click");
            await flushPromises();
        }

        function linkDialog(): Element {
            return [...document.querySelectorAll(".p-dialog")].pop()!;
        }

        function linkButton(label: string): HTMLButtonElement {
            return [...linkDialog().querySelectorAll("button")].find(
                (button) => button.textContent?.trim() === label,
            ) as HTMLButtonElement;
        }

        async function typeInto(id: string, text: string): Promise<void> {
            const input = document.getElementById(id) as HTMLInputElement;
            input.value = text;
            input.dispatchEvent(new Event("input"));
            await flushPromises();
        }

        it("edits a saved summary without its <p>, and saves a link as HTML", async () => {
            const { wrapper } = await mountTab(
                makeService({
                    summary: {
                        en: ['<p>See <a href="https://e.org">us</a></p>'],
                    },
                }),
            );
            expect(summaryField(wrapper).value).toBe(
                'See <a href="https://e.org">us</a>',
            );
            expect(saveButton(wrapper).element.disabled).toBe(true);
            expect(
                wrapper.findAll(".summary-tools button").map((b) => b.text()),
            ).toEqual(["a"]);

            await select(wrapper, 0, 3);
            await tool(wrapper, "Link");
            await typeInto("summary-link-address", "https://museum.example");
            linkButton("Add link").click();
            await flushPromises();
            expect([
                summaryField(wrapper).selectionStart,
                summaryField(wrapper).selectionEnd,
            ]).toEqual([40, 40]);

            vi.mocked(updateService).mockResolvedValue(makeService());
            await saveButton(wrapper).trigger("click");
            await flushPromises();

            expect(updateService).toHaveBeenCalledWith("service-1", {
                summary: {
                    en: [
                        // It starts and ends with a tag, so viewers read it as HTML
                        // without a <p> around it.
                        '<a href="https://museum.example">See</a> <a href="https://e.org">us</a>',
                    ],
                },
            });
        });

        it("adds a link to the selected text", async () => {
            const { wrapper } = await mountTab(
                makeService({ summary: { en: ["See the museum."] } }),
            );
            await select(wrapper, 4, 14);
            await tool(wrapper, "Link");

            expect(
                (
                    document.getElementById(
                        "summary-link-text",
                    ) as HTMLInputElement
                ).value,
            ).toBe("the museum");
            expect(linkButton("Add link").disabled).toBe(true);

            await typeInto("summary-link-address", "museum.example");
            expect(linkDialog().textContent).toContain(
                "Use an address starting with http://, https:// or mailto:.",
            );
            expect(linkButton("Add link").disabled).toBe(true);

            await typeInto("summary-link-address", "https://museum.example");
            await typeInto("summary-link-text", "our museum");
            linkButton("Add link").click();
            await flushPromises();

            expect(summaryField(wrapper).value).toBe(
                'See <a href="https://museum.example">our museum</a>.',
            );
        });

        it("adds a link with Enter only once it has an address", async () => {
            const { wrapper } = await mountTab(makeService({ summary: {} }));
            await tool(wrapper, "Link");
            const form = document.querySelector(".link-form")!;

            form.dispatchEvent(new Event("submit"));
            await flushPromises();
            expect(document.querySelector(".link-form")).not.toBeNull();

            await typeInto(
                "summary-link-address",
                "mailto:archives@museum.example",
            );
            form.dispatchEvent(new Event("submit"));
            await flushPromises();

            expect(summaryField(wrapper).value).toBe(
                '<a href="mailto:archives@museum.example">mailto:archives@museum.example</a>',
            );
        });

        it("adds nothing when the link is cancelled or closed", async () => {
            const { wrapper } = await mountTab();
            const summary = summaryField(wrapper).value;

            await tool(wrapper, "Link");
            await typeInto("summary-link-address", "https://museum.example");
            linkButton("Cancel").click();
            await flushPromises();

            await tool(wrapper, "Link");
            linkDialog()
                .querySelector<HTMLButtonElement>(".p-dialog-close-button")!
                .click();
            await flushPromises();

            expect(summaryField(wrapper).value).toBe(summary);
            expect(saveButton(wrapper).element.disabled).toBe(true);
        });
    });

    describe("provider", () => {
        const SITE_PROVIDER = [
            {
                type: "Agent",
                label: { none: ["Site archives"] },
                homepage: [{ id: "https://site.example", type: "Text" }],
            },
        ];
        const OWN_PROVIDER = [
            {
                type: "Agent",
                label: { en: ["Example Museum"] },
                homepage: [{ id: "https://museum.example", type: "Text" }],
                logo: [{ id: "https://museum.example/logo.png" }],
            },
        ];

        function providerDialog(wrapper: VueWrapper): VueWrapper {
            return wrapper.findComponent(ProviderDialog);
        }

        function dialogButton(label: string): HTMLButtonElement {
            const dialog = [...document.querySelectorAll(".p-dialog")].pop()!;
            return [...dialog.querySelectorAll("button")].find(
                (button) => button.textContent?.trim() === label,
            ) as HTMLButtonElement;
        }

        function dialogInput(id: string): HTMLInputElement {
            return document.getElementById(id) as HTMLInputElement;
        }

        async function typeInto(id: string, text: string): Promise<void> {
            const input = dialogInput(id);
            input.value = text;
            input.dispatchEvent(new Event("input"));
            await flushPromises();
        }

        async function openDialog(wrapper: VueWrapper): Promise<void> {
            await wrapper.find(".provider-box button").trigger("click");
            await flushPromises();
        }

        it("shows the site default, with a note", async () => {
            const { wrapper } = await mountTab(
                makeService({ site_provider: SITE_PROVIDER }),
            );

            expect(wrapper.find(".provider-text strong").text()).toBe(
                "Site archives",
            );
            expect(wrapper.find(".provider-home").text()).toBe(
                "https://site.example",
            );
            expect(wrapper.find(".provider-note").text()).toBe(
                "Site default, from this site’s settings. Change it here for this service.",
            );
        });

        it("sets the provider from the dialog, and Save saves it", async () => {
            const { wrapper } = await mountTab(
                makeService({ site_provider: SITE_PROVIDER }),
            );
            await openDialog(wrapper);

            expect(providerDialog(wrapper).props("visible")).toBe(true);
            expect(dialogInput("provider-name").value).toBe("Site archives");
            expect(dialogButton("Use the site default")).toBeUndefined();

            await typeInto("provider-name", " Example Museum ");
            await typeInto("provider-homepage", "museum.example");
            expect(document.body.textContent).toContain(
                "Use a web address starting with http:// or https://, or leave it blank.",
            );
            expect(dialogButton("Apply").disabled).toBe(true);

            await typeInto("provider-homepage", "https://museum.example");
            dialogButton("Apply").click();
            await flushPromises();

            expect(providerDialog(wrapper).props("visible")).toBe(false);
            expect(wrapper.find(".provider-text strong").text()).toBe(
                "Example Museum",
            );
            expect(wrapper.find(".provider-note").exists()).toBe(false);

            vi.mocked(updateService).mockResolvedValue(makeService());
            await saveButton(wrapper).trigger("click");
            await flushPromises();

            expect(updateService).toHaveBeenCalledWith("service-1", {
                provider: [
                    {
                        type: "Agent",
                        label: { en: ["Example Museum"] },
                        homepage: [
                            {
                                id: "https://museum.example",
                                type: "Text",
                                label: { en: ["Example Museum"] },
                                format: "text/html",
                            },
                        ],
                    },
                ],
            });
        });

        it("applies with Enter only when the provider has a name", async () => {
            const { wrapper } = await mountTab();
            await openDialog(wrapper);
            const form = document.querySelector(".provider-form")!;

            form.dispatchEvent(new Event("submit"));
            await flushPromises();
            expect(providerDialog(wrapper).props("visible")).toBe(true);

            await typeInto("provider-name", "Example Museum");
            form.dispatchEvent(new Event("submit"));
            await flushPromises();

            expect(providerDialog(wrapper).props("visible")).toBe(false);
            expect(wrapper.find(".provider-text strong").text()).toBe(
                "Example Museum",
            );
            expect(wrapper.find(".provider-home").text()).toBe("");
        });

        it("needs a name to apply, and Cancel or × changes nothing", async () => {
            const { wrapper } = await mountTab();
            await openDialog(wrapper);

            expect(dialogButton("Apply").disabled).toBe(true);
            expect(dialogButton("Remove the provider")).toBeUndefined();

            await typeInto("provider-name", "Example Museum");
            dialogButton("Cancel").click();
            await flushPromises();

            expect(providerDialog(wrapper).props("visible")).toBe(false);
            expect(wrapper.find(".provider-text").text()).toContain("Not set.");
            expect(saveButton(wrapper).element.disabled).toBe(true);

            await openDialog(wrapper);
            [...document.querySelectorAll(".p-dialog")]
                .pop()!
                .querySelector<HTMLButtonElement>(".p-dialog-close-button")!
                .click();
            await flushPromises();
            expect(providerDialog(wrapper).props("visible")).toBe(false);
        });

        it("goes back to the site default", async () => {
            const { wrapper } = await mountTab(
                makeService({
                    provider: OWN_PROVIDER,
                    site_provider: SITE_PROVIDER,
                }),
            );
            expect(wrapper.find(".provider-text strong").text()).toBe(
                "Example Museum",
            );
            await openDialog(wrapper);

            dialogButton("Use the site default").click();
            await flushPromises();

            expect(wrapper.find(".provider-text strong").text()).toBe(
                "Site archives",
            );
            expect(saveButton(wrapper).element.disabled).toBe(false);
        });

        it("removes the provider when there is no site default", async () => {
            const { wrapper } = await mountTab(
                makeService({ provider: OWN_PROVIDER }),
            );
            await openDialog(wrapper);

            dialogButton("Remove the provider").click();
            await flushPromises();

            expect(wrapper.find(".provider-text").text()).toContain("Not set.");
        });

        it("keeps the provider's logo when its name changes", async () => {
            const { wrapper } = await mountTab(
                makeService({ provider: OWN_PROVIDER }),
            );
            await openDialog(wrapper);
            await typeInto("provider-name", "The Museum");
            dialogButton("Apply").click();
            await flushPromises();

            vi.mocked(updateService).mockResolvedValue(makeService());
            await saveButton(wrapper).trigger("click");
            await flushPromises();

            const changes = vi.mocked(updateService).mock.calls[0][1];
            expect(changes.provider?.[0]).toMatchObject({
                label: { en: ["The Museum"] },
                logo: OWN_PROVIDER[0].logo,
            });
        });
    });

    describe("saving", () => {
        it("saves only the fields edited, from the header", async () => {
            const { wrapper } = await mountTab();
            const saved = makeService({
                label: { en: ["Ledger 1"] },
                behavior: ["paged"],
                updated_at: "2026-12-30T10:00:00Z",
            });
            vi.mocked(updateService).mockResolvedValue(saved);

            await editTitle(wrapper, "Ledger 1");
            await wrapper.find("#service-details-summary").setValue("");
            await wrapper
                .findAll(".statement input")[1]
                .setValue("Museum archives");
            await choose(wrapper, "service-details-rights", CC_BY_SA);
            await choose(wrapper, "service-details-rights", null);
            await choose(wrapper, "service-details-layout", "paged");
            await choose(wrapper, "service-details-direction", "top-to-bottom");
            await choose(wrapper, "service-details-image-server", "local");
            await choose(wrapper, "service-details-start", "image-2");
            await choose(wrapper, "service-details-start", "first");
            expect(saveButton(wrapper).element.disabled).toBe(false);

            await saveButton(wrapper).trigger("click");
            await flushPromises();

            expect(updateService).toHaveBeenCalledWith("service-1", {
                label: { en: ["Ledger 1"] },
                summary: {},
                required_statement: {
                    label: {},
                    value: { en: ["Museum archives"] },
                },
                behavior: ["paged"],
                viewing_direction: "top-to-bottom",
                image_server: "local",
            });
            expect(wrapper.find(".service-header h1").text()).toBe("Ledger 1");
            expect(document.body.textContent).toContain("Saved");
            expect(saveButton(wrapper).element.disabled).toBe(true);
        });

        it("asks for a title before saving", async () => {
            const { wrapper } = await mountTab();

            await editTitle(wrapper, " ");

            expect(wrapper.find(".service-card").text()).toContain(
                "Give the service a title.",
            );
            expect(saveButton(wrapper).element.disabled).toBe(true);
        });

        it("shows what the server refused, beside each field", async () => {
            const { wrapper } = await mountTab();
            vi.mocked(updateService).mockRejectedValue(
                new ApiError(400, "The service wasn't saved.", {
                    rights: ["Enter a valid URL.", "Use a rights URI."],
                }),
            );

            await choose(wrapper, "service-details-rights", CC_BY_SA);
            await saveButton(wrapper).trigger("click");
            await flushPromises();

            expect(wrapper.find(".details-body > .p-message").text()).toBe(
                "The service wasn't saved.",
            );
            expect(wrapper.find(".service-card").text()).toContain(
                "Enter a valid URL. Use a rights URI.",
            );
            expect(saveButton(wrapper).element.disabled).toBe(false);
        });

        it("says when saving failed for another reason", async () => {
            const { wrapper } = await mountTab();
            vi.mocked(updateService).mockRejectedValue("Offline");

            await editTitle(wrapper, "Ledger 1");
            await saveButton(wrapper).trigger("click");
            await flushPromises();

            expect(wrapper.find(".details-body > .p-message").text()).toBe(
                "Offline",
            );
        });
    });

    describe("leaving with unsaved changes", () => {
        it("names an untitled service, and can't save it without a title", async () => {
            const { wrapper, router } = await mountTab(
                makeService({ label: {} }),
            );
            await wrapper.find("#service-details-summary").setValue("Notes");

            await goTo(
                router,
                "/plugins/arches-iiif/services/service-1/images",
            );
            expect(document.body.textContent).toContain(
                "the details of “Untitled image service”",
            );
            dialogButton("Save and go").click();
            await flushPromises();

            expect(updateService).not.toHaveBeenCalled();
            expect(router.currentRoute.value.name).toBe("service-details");
        });

        it("goes straight to another tab without changes", async () => {
            const { router } = await mountTab();

            await goTo(
                router,
                "/plugins/arches-iiif/services/service-1/images",
            );

            expect(router.currentRoute.value.name).toBe("service-images");
            expect(document.body.querySelector(".p-dialog")).toBeNull();
        });

        it("asks first, and stays when asked to", async () => {
            const { wrapper, router } = await mountTab();
            await editTitle(wrapper, "Ledger 1");

            await goTo(
                router,
                "/plugins/arches-iiif/services/service-1/sections",
            );

            const dialog = document.body.querySelector(".p-dialog")!;
            expect(dialog.textContent).toContain("Leave without saving?");
            expect(dialog.textContent).toContain(
                "You have unsaved changes to the details of “Ledger”. If you go to the Sections tab now, they will be lost.",
            );
            dialogButton("Stay on this page").click();
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-details");
            expect(
                (
                    wrapper.find("#service-details-label")
                        .element as HTMLInputElement
                ).value,
            ).toBe("Ledger 1");
        });

        it("leaves without saving", async () => {
            const { wrapper, router } = await mountTab();
            await editTitle(wrapper, "Ledger 1");

            await goTo(
                router,
                "/plugins/arches-iiif/services/service-1/viewer",
            );
            expect(document.body.textContent).toContain("the Viewer tab");
            dialogButton("Leave without saving").click();
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-viewer");
            expect(updateService).not.toHaveBeenCalled();
        });

        it("saves and goes, or stays when saving fails", async () => {
            const { wrapper, router } = await mountTab();
            await editTitle(wrapper, "Ledger 1");
            vi.mocked(updateService).mockRejectedValueOnce(
                new Error("Offline"),
            );

            await goTo(router, "/plugins/arches-iiif");
            expect(document.body.textContent).toContain(
                "the list of image services",
            );
            dialogButton("Save and go").click();
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-details");
            expect(document.body.querySelector(".p-dialog")).not.toBeNull();

            vi.mocked(updateService).mockResolvedValue(
                makeService({ label: { en: ["Ledger 1"] } }),
            );
            dialogButton("Save and go").click();
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("library");
        });

        it("asks before going to another service, or a page it can't name", async () => {
            const { wrapper, router } = await mountTab();
            await editTitle(wrapper, "Ledger 1");

            await goTo(
                router,
                "/plugins/arches-iiif/services/service-2/details",
            );
            expect(document.body.textContent).toContain(
                "another image service",
            );
            dialogButton("Stay on this page").click();
            await flushPromises();
            expect(router.currentRoute.value.params.serviceId).toBe(
                "service-1",
            );

            await goTo(router, "/plugins/arches-iiif/new");
            expect(document.body.textContent).toContain("another page");
            wrapper.findComponent(LeaveDialog).vm.$emit("stayed");
            wrapper.findComponent(LeaveDialog).vm.$emit("stayed");
            await flushPromises();
            expect(router.currentRoute.value.name).toBe("service-details");
        });

        it("has nothing to save after stepping to a service with other fields", async () => {
            vi.mocked(fetchService).mockImplementation(async (id) =>
                makeService({ id }),
            );
            vi.mocked(fetchFields).mockImplementation(async (id) =>
                id === "service-1"
                    ? [makeField("collector", "service", "Collector")]
                    : [makeField("date", "service", "Date")],
            );
            const { wrapper, router } = await mountPage(Host, {
                path: DETAILS_PATH,
            });
            await flushPromises();

            await goTo(
                router,
                "/plugins/arches-iiif/services/service-2/details",
            );
            expect(router.currentRoute.value.params.serviceId).toBe(
                "service-2",
            );
            expect(
                wrapper
                    .findAll<HTMLInputElement>(".other-fields-card input")
                    .map((input) => input.element.value),
            ).toContain("Date");
            expect(saveButton(wrapper).element.disabled).toBe(true);

            await goTo(router, "/plugins/arches-iiif");
            expect(document.body.textContent).not.toContain(
                "Leave without saving?",
            );
            expect(router.currentRoute.value.name).toBe("library");
        });

        it("stays when the dialog is closed", async () => {
            const { wrapper, router } = await mountTab();
            await editTitle(wrapper, "Ledger 1");
            await goTo(
                router,
                "/plugins/arches-iiif/services/service-1/images",
            );

            wrapper
                .findComponent(LeaveDialog)
                .findComponent({ name: "Dialog" })
                .vm.$emit("update:visible", false);
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-details");
        });

        it("asks the browser before the page unloads", async () => {
            const { wrapper } = await mountTab();
            const event = new Event("beforeunload", { cancelable: true });
            window.dispatchEvent(event);
            expect(event.defaultPrevented).toBe(false);

            await editTitle(wrapper, "Ledger 1");
            const edited = new Event("beforeunload", { cancelable: true });
            window.dispatchEvent(edited);

            expect(edited.defaultPrevented).toBe(true);
        });
    });

    describe("the Other fields", () => {
        const COLLECTOR = makeField("collector", "service", "Collector");
        const BOX = makeField("box", "image", "Box", 3);
        const FOLDER = makeField("folder", "image", "Folder", 1);
        const DATES = makeField("dates", "section", "Dates", 0);

        async function mountWithFields() {
            vi.mocked(fetchFields).mockResolvedValue([
                COLLECTOR,
                BOX,
                FOLDER,
                DATES,
            ]);
            vi.mocked(fetchFieldValues).mockResolvedValue(
                pageOf([
                    {
                        id: "value-1",
                        definition: "collector",
                        image: null,
                        section: null,
                        value: { en: ["A. Smith"] },
                    },
                ]),
            );
            vi.mocked(fetchSections).mockResolvedValue([
                makeSection("vol-1", 1, 2),
                makeSection("vol-2", 3, 3),
            ]);
            return mountTab();
        }

        function column(wrapper: VueWrapper, level: string) {
            return wrapper.find(`.other-fields-card .${level}-fields`);
        }

        function rowTexts(wrapper: VueWrapper, level: string): string[] {
            return column(wrapper, level)
                .findAll(".field-row")
                .map((row) =>
                    [
                        ...row
                            .findAll("input")
                            .map(
                                (input) =>
                                    (input.element as HTMLInputElement).value,
                            ),
                        ...row
                            .findAll(".filled, .muted, .deleted-name")
                            .map((part) => part.text()),
                    ].join(" "),
                );
        }

        function rowOf(wrapper: VueWrapper, level: string, index: number) {
            return column(wrapper, level).findAll(".field-row")[index];
        }

        async function add(
            wrapper: VueWrapper,
            level: string,
            ...texts: string[]
        ): Promise<void> {
            await column(wrapper, level).find(".add-field").trigger("click");
            const inputs = column(wrapper, level)
                .findAll(".field-row")
                .at(-1)!
                .findAll("input");
            for (const [index, text] of texts.entries()) {
                await inputs[index].setValue(text);
            }
            await flushPromises();
        }

        async function saveAll(wrapper: VueWrapper): Promise<void> {
            await saveButton(wrapper, ".other-fields-card").trigger("click");
            await flushPromises();
        }

        it("lists each level's fields, with how many have a value", async () => {
            const { wrapper } = await mountWithFields();

            expect(rowTexts(wrapper, "service")).toEqual([
                "Collector A. Smith",
            ]);
            expect(rowTexts(wrapper, "image")).toEqual([
                "Box 3 of 3 filled",
                "Folder 1 of 3 filled",
            ]);
            expect(rowTexts(wrapper, "section")).toEqual([
                "Dates 0 of 2 sections",
            ]);
            expect(
                column(wrapper, "image")
                    .findAll(".show-missing")
                    .map((button) => button.text()),
            ).toEqual(["1 of 3 filled"]);
            expect(saveButton(wrapper).element.disabled).toBe(true);
        });

        it("adds fields at each level, saved with the service's value", async () => {
            const { wrapper } = await mountWithFields();
            vi.mocked(createField).mockImplementation(
                async (_service, level, label) =>
                    makeField(`new-${level}`, level, label.en[0]),
            );
            vi.mocked(setFieldValue).mockResolvedValue(undefined);

            await add(wrapper, "service", "", "Accession 12");
            expect(column(wrapper, "service").find(".row-error").text()).toBe(
                "Give the field a name.",
            );
            expect(saveButton(wrapper).element.disabled).toBe(true);
            await rowOf(wrapper, "service", 1)
                .find("input")
                .setValue("Accession");
            await add(wrapper, "image", "Shelf");
            await add(wrapper, "section", "Clerk");
            await add(wrapper, "image");
            expect(rowTexts(wrapper, "image")).toEqual([
                "Box 3 of 3 filled",
                "Folder 1 of 3 filled",
                "Shelf New",
                " New",
            ]);
            expect(manifest(wrapper).metadata).toEqual([
                { label: { en: ["Collector"] }, value: { en: ["A. Smith"] } },
                {
                    label: { en: ["Accession"] },
                    value: { en: ["Accession 12"] },
                },
            ]);

            await saveAll(wrapper);

            expect(vi.mocked(createField).mock.calls).toEqual([
                ["service-1", "service", { en: ["Accession"] }],
                ["service-1", "image", { en: ["Shelf"] }],
                ["service-1", "section", { en: ["Clerk"] }],
            ]);
            expect(setFieldValue).toHaveBeenCalledTimes(1);
            expect(setFieldValue).toHaveBeenCalledWith(
                "service-1",
                "new-service",
                { en: ["Accession 12"] },
            );
            expect(updateService).not.toHaveBeenCalled();
            expect(document.body.textContent).toContain("Saved");
            expect(saveButton(wrapper).element.disabled).toBe(true);
            expect(rowTexts(wrapper, "image")).toEqual([
                "Box 3 of 3 filled",
                "Folder 1 of 3 filled",
                "Shelf 0 of 3 filled",
            ]);
        });

        it("renames fields and changes the service's values", async () => {
            const { wrapper } = await mountWithFields();
            vi.mocked(renameField).mockImplementation(
                async (_service, fieldId, label) =>
                    makeField(
                        fieldId,
                        fieldId === "dates" ? "section" : "image",
                        label.en[0],
                    ),
            );
            vi.mocked(setFieldValue).mockResolvedValue(undefined);

            await rowOf(wrapper, "image", 1)
                .find("input")
                .setValue("Folder no.");
            await rowOf(wrapper, "section", 0).find("input").setValue("Years");
            await rowOf(wrapper, "service", 0).findAll("input")[1].setValue("");
            await flushPromises();
            await saveAll(wrapper);

            expect(vi.mocked(renameField).mock.calls).toEqual([
                ["service-1", "folder", { en: ["Folder no."] }],
                ["service-1", "dates", { en: ["Years"] }],
            ]);
            expect(setFieldValue).toHaveBeenCalledWith(
                "service-1",
                "collector",
                {},
            );
            expect(rowTexts(wrapper, "service")).toEqual(["Collector "]);
            expect(manifest(wrapper)).not.toHaveProperty("metadata");
        });

        it("deletes a field with values at once, saying what goes with it, and can bring it back", async () => {
            const { wrapper } = await mountWithFields();
            vi.mocked(deleteField).mockResolvedValue(undefined);

            await rowOf(wrapper, "image", 0)
                .find(".remove button")
                .trigger("click");
            await flushPromises();
            expect(document.body.querySelector(".p-dialog")).toBeNull();
            expect(rowTexts(wrapper, "image")[0]).toBe(
                "Box Deleted on Save, with its values on 3 images",
            );
            expect(
                saveButton(wrapper, ".other-fields-card").element.disabled,
            ).toBe(false);

            await rowOf(wrapper, "image", 0).find(".undo").trigger("click");
            expect(rowTexts(wrapper, "image")[0]).toBe("Box 3 of 3 filled");
            expect(
                saveButton(wrapper, ".other-fields-card").element.disabled,
            ).toBe(true);

            await rowOf(wrapper, "image", 0)
                .find(".remove button")
                .trigger("click");
            await flushPromises();
            await saveAll(wrapper);

            expect(deleteField).toHaveBeenCalledWith("service-1", "box");
            expect(rowTexts(wrapper, "image")).toEqual([
                "Folder 1 of 3 filled",
            ]);
        });

        it("treats a cleared name or value as blank", async () => {
            const { wrapper } = await mountWithFields();
            const [name, value] = rowOf(
                wrapper,
                "service",
                0,
            ).findAllComponents(InputText);

            value.vm.$emit("update:modelValue", undefined);
            await flushPromises();
            name.vm.$emit("update:modelValue", undefined);
            await flushPromises();

            expect(rowTexts(wrapper, "service")).toEqual([" "]);
            expect(column(wrapper, "service").find(".row-error").text()).toBe(
                "Give the field a name.",
            );
        });

        it("names the values a section field takes with it", async () => {
            vi.mocked(fetchFields).mockResolvedValue([
                makeField("dates", "section", "Dates", 1),
                makeField("era", "section", "Era", 2),
            ]);
            vi.mocked(fetchSections).mockResolvedValue([
                makeSection("vol-1", 1, 2),
                makeSection("vol-2", 3, 3),
            ]);
            const { wrapper } = await mountTab();

            await column(wrapper, "section")
                .find(".remove-all")
                .trigger("click");
            await flushPromises();

            expect(rowTexts(wrapper, "section")).toEqual([
                "Dates Deleted on Save, with its value on 1 section",
                "Era Deleted on Save, with its values on 2 sections",
            ]);
        });

        it("deletes every field of a column, and Undo all brings them back", async () => {
            const { wrapper } = await mountWithFields();
            vi.mocked(deleteField).mockResolvedValue(undefined);
            await add(wrapper, "image", "Shelf");
            expect(column(wrapper, "image").find(".undo").exists()).toBe(false);

            await column(wrapper, "image").find(".remove-all").trigger("click");
            await flushPromises();

            // The new field goes at once; the saved ones wait for Save.
            expect(rowTexts(wrapper, "image")).toEqual([
                "Box Deleted on Save, with its values on 3 images",
                "Folder Deleted on Save, with its value on 1 image",
            ]);
            expect(column(wrapper, "image").find(".remove-all").exists()).toBe(
                false,
            );
            expect(rowTexts(wrapper, "service")).toEqual([
                "Collector A. Smith",
            ]);

            await column(wrapper, "image")
                .find(".column-title .undo")
                .trigger("click");
            await flushPromises();
            expect(rowTexts(wrapper, "image")).toEqual([
                "Box 3 of 3 filled",
                "Folder 1 of 3 filled",
            ]);
            expect(saveButton(wrapper).element.disabled).toBe(true);

            // One already marked stays marked; the rest follow.
            await rowOf(wrapper, "image", 0)
                .find(".remove button")
                .trigger("click");
            await column(wrapper, "image").find(".remove-all").trigger("click");
            await column(wrapper, "service")
                .find(".remove-all")
                .trigger("click");
            await flushPromises();
            await saveAll(wrapper);

            expect(vi.mocked(deleteField).mock.calls).toEqual([
                ["service-1", "collector"],
                ["service-1", "box"],
                ["service-1", "folder"],
            ]);
        });

        it("offers no Delete all for an empty column", async () => {
            vi.mocked(fetchFields).mockResolvedValue([]);
            const { wrapper } = await mountTab();

            expect(
                wrapper.findAll(".other-fields-card .remove-all"),
            ).toHaveLength(0);
        });

        it("deletes a field without values, or a new one, without asking", async () => {
            const { wrapper } = await mountWithFields();
            vi.mocked(deleteField).mockResolvedValue(undefined);

            await rowOf(wrapper, "section", 0)
                .find(".remove button")
                .trigger("click");
            await rowOf(wrapper, "service", 0)
                .find(".remove button")
                .trigger("click");
            await add(wrapper, "image", "Shelf");
            await rowOf(wrapper, "image", 2)
                .find(".remove button")
                .trigger("click");
            await flushPromises();

            expect(document.body.querySelector(".p-dialog")).toBeNull();
            expect(rowTexts(wrapper, "section")).toEqual([
                "Dates Deleted on Save",
            ]);
            expect(rowTexts(wrapper, "image")).toHaveLength(2);

            await saveAll(wrapper);

            expect(vi.mocked(deleteField).mock.calls).toEqual([
                ["service-1", "collector"],
                ["service-1", "dates"],
            ]);
            expect(manifest(wrapper)).not.toHaveProperty("metadata");
        });

        it("stops at a step that fails, keeping what was saved", async () => {
            const { wrapper } = await mountWithFields();
            vi.mocked(deleteField).mockResolvedValue(undefined);
            vi.mocked(renameField).mockRejectedValueOnce(new Error("Offline"));

            await rowOf(wrapper, "section", 0)
                .find(".remove button")
                .trigger("click");
            await rowOf(wrapper, "image", 0).find("input").setValue("Boxes");
            await flushPromises();
            await saveAll(wrapper);

            expect(wrapper.find(".details-body > .p-message").text()).toBe(
                "The field “Boxes” wasn't saved: Offline",
            );
            expect(
                column(wrapper, "section").findAll(".field-row"),
            ).toHaveLength(0);
            expect(
                saveButton(wrapper, ".other-fields-card").element.disabled,
            ).toBe(false);

            vi.mocked(renameField).mockResolvedValue(
                makeField("box", "image", "Boxes", 3),
            );
            await saveAll(wrapper);

            expect(deleteField).toHaveBeenCalledTimes(1);
            expect(rowTexts(wrapper, "image")[0]).toBe("Boxes 3 of 3 filled");
        });

        it("keeps a new field's value to save again when only the value failed", async () => {
            const { wrapper } = await mountWithFields();
            vi.mocked(createField).mockResolvedValue(
                makeField("accession", "service", "Accession"),
            );
            vi.mocked(setFieldValue).mockRejectedValueOnce(
                new Error("Offline"),
            );

            await add(wrapper, "service", "Accession", "12");
            await saveAll(wrapper);
            expect(wrapper.find(".details-body > .p-message").text()).toBe(
                "The field “Accession” wasn't saved: Offline",
            );

            vi.mocked(setFieldValue).mockResolvedValue(undefined);
            await saveAll(wrapper);

            expect(createField).toHaveBeenCalledTimes(1);
            expect(setFieldValue).toHaveBeenLastCalledWith(
                "service-1",
                "accession",
                { en: ["12"] },
            );
        });

        it("names an untitled field that fails", async () => {
            vi.mocked(fetchFields).mockResolvedValue([
                makeField("blank", "image", ""),
            ]);
            const { wrapper } = await mountTab();
            vi.mocked(deleteField).mockRejectedValue("Offline");

            await rowOf(wrapper, "image", 0)
                .find(".remove button")
                .trigger("click");
            await saveAll(wrapper);

            expect(wrapper.find(".details-body > .p-message").text()).toBe(
                "The field “Untitled field” wasn't saved: Offline",
            );
        });

        it("saves each card on its own", async () => {
            const { wrapper } = await mountWithFields();
            vi.mocked(updateService).mockResolvedValue(
                makeService({ label: { en: ["Ledger 1"] } }),
            );
            vi.mocked(renameField).mockResolvedValue(
                makeField("box", "image", "Boxes", 3),
            );

            await editTitle(wrapper, "Ledger 1");
            await rowOf(wrapper, "image", 0).find("input").setValue("Boxes");
            await flushPromises();
            await saveAll(wrapper);

            // The fields are saved; the title waits for its own card's Save.
            expect(renameField).toHaveBeenCalled();
            expect(updateService).not.toHaveBeenCalled();
            expect(
                saveButton(wrapper, ".other-fields-card").element.disabled,
            ).toBe(true);
            expect(saveButton(wrapper).element.disabled).toBe(false);

            await saveButton(wrapper).trigger("click");
            await flushPromises();
            expect(updateService).toHaveBeenCalledWith("service-1", {
                label: { en: ["Ledger 1"] },
            });
            expect(saveButton(wrapper).element.disabled).toBe(true);
        });

        it("puts each card back as saved with its Cancel", async () => {
            const { wrapper } = await mountWithFields();

            await editTitle(wrapper, "Ledger 1");
            await rowOf(wrapper, "image", 0).find("input").setValue("Boxes");
            await add(wrapper, "image", "Shelf");
            expect(cancelButton(wrapper).element.disabled).toBe(false);

            await cancelButton(wrapper, ".other-fields-card").trigger("click");
            await flushPromises();
            expect(rowTexts(wrapper, "image")).toEqual([
                "Box 3 of 3 filled",
                "Folder 1 of 3 filled",
            ]);
            expect(
                cancelButton(wrapper, ".other-fields-card").element.disabled,
            ).toBe(true);
            // The Service card keeps its change until its own Cancel.
            expect(
                (
                    wrapper.find("#service-details-label")
                        .element as HTMLInputElement
                ).value,
            ).toBe("Ledger 1");

            await cancelButton(wrapper).trigger("click");
            await flushPromises();
            expect(
                (
                    wrapper.find("#service-details-label")
                        .element as HTMLInputElement
                ).value,
            ).toBe("Ledger");
            expect(cancelButton(wrapper).element.disabled).toBe(true);
            expect(updateService).not.toHaveBeenCalled();
            expect(renameField).not.toHaveBeenCalled();
        });

        it("asks before leaving with field changes", async () => {
            const { wrapper, router } = await mountWithFields();

            await add(wrapper, "image", "Shelf");
            await goTo(
                router,
                "/plugins/arches-iiif/services/service-1/images",
            );

            expect(document.body.textContent).toContain(
                "Leave without saving?",
            );
        });

        it("opens the images without a value", async () => {
            const { wrapper, router } = await mountWithFields();

            await column(wrapper, "image")
                .find(".show-missing")
                .trigger("click");
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-images");
            expect(wrapper.find(".results-bar").text()).toContain(
                "Missing: Folder",
            );
        });
    });

    describe("the other cards", () => {
        it("says when the images and fields couldn't be loaded", async () => {
            vi.mocked(fetchSections).mockRejectedValue(new Error("Offline"));
            const { wrapper } = await mountTab();

            expect(wrapper.find(".details-body > .p-message").text()).toBe(
                "Offline",
            );
        });
    });

    describe("deleting the service", () => {
        it("says what goes with it", async () => {
            vi.mocked(fetchSections).mockResolvedValue([
                makeSection("vol-1", 1, 2),
            ]);
            const { wrapper } = await mountTab();

            const card = wrapper.find(".delete-service-card");
            expect(card.find("h2").text()).toBe("Delete this service");
            expect(card.text()).toContain(
                "Deletes the service with its 12 images, 1 section and 0 other fields. The image files stay on the image server.",
            );
            expect(card.find(".published").exists()).toBe(false);
            expect(card.find(".p-message").exists()).toBe(false);
        });

        it("warns that a published service's addresses stop working", async () => {
            const { wrapper } = await mountTab(
                makeService({ published_version: 4 }),
            );

            expect(wrapper.find(".delete-service-card .published").text()).toBe(
                "It's published (version 4): its manifest addresses stop working, and Arches' own copy of the manifest is removed.",
            );
        });

        it("deletes it after asking, then opens the library", async () => {
            vi.mocked(deleteService).mockResolvedValue();
            const { wrapper, router } = await mountTab(
                makeService({ published_version: 4 }),
            );
            // Unsaved changes don't hold up leaving a deleted service.
            await editTitle(wrapper, "Ledger, edited");

            await wrapper.find(".delete-service-card button").trigger("click");
            await flushPromises();
            const dialog = document.body.querySelector(
                ".delete-service-dialog",
            )!;
            expect(dialog.textContent).toContain("Delete “Ledger”?");
            expect(dialog.textContent).toContain("Version 4 is live");
            dialogButton("Delete service").click();
            await flushPromises();

            expect(deleteService).toHaveBeenCalledWith("service-1");
            expect(router.currentRoute.value.name).toBe("library");
            expect(document.body.textContent).toContain("Deleted “Ledger”");
            expect(wrapper.findComponent(LeaveDialog).exists()).toBe(false);
        });

        it("stays when it wasn't deleted", async () => {
            vi.mocked(deleteService).mockRejectedValue(
                new ApiError(409, "Its images have annotations."),
            );
            const { wrapper, router } = await mountTab();

            await wrapper.find(".delete-service-card button").trigger("click");
            await flushPromises();
            dialogButton("Delete service").click();
            await flushPromises();

            expect(router.currentRoute.value.name).toBe("service-details");
            expect(document.body.textContent).toContain(
                "“Ledger” wasn't deleted",
            );
        });

        it("can't be deleted while annotations point at its images", async () => {
            const { wrapper } = await mountTab(
                makeService({
                    annotations: { image_count: 3, resource_count: 2 },
                }),
            );

            const card = wrapper.find(".delete-service-card");
            expect(card.find(".p-message").text()).toBe(
                "Arches can't delete it while annotations point at its images: 3 images in 2 resources have annotations. Remove those annotations first, in the resources' IIIF fields.",
            );
            expect(card.find("button").attributes("disabled")).toBeDefined();
        });

        it("names one annotated image in one resource", async () => {
            const { wrapper } = await mountTab(
                makeService({
                    annotations: { image_count: 1, resource_count: 1 },
                }),
            );

            expect(
                wrapper.find(".delete-service-card .p-message").text(),
            ).toContain("1 image in 1 resource has annotations");
        });
    });

    describe("the manifest panel", () => {
        it("shows the fields as the manifest will, with changes not saved", async () => {
            vi.mocked(fetchFields).mockResolvedValue([
                makeField("collector", "service", "Collector"),
                makeField("unused", "service", "Unused"),
            ]);
            vi.mocked(fetchFieldValues).mockResolvedValue(
                pageOf([
                    {
                        id: "value-1",
                        definition: "collector",
                        image: null,
                        section: null,
                        value: { en: ["A. Smith"] },
                    },
                ]),
            );
            const { wrapper } = await mountTab();

            await choose(wrapper, "service-details-direction", "right-to-left");

            expect(manifest(wrapper)).toMatchObject({
                label: { en: ["Ledger"] },
                metadata: [
                    {
                        label: { en: ["Collector"] },
                        value: { en: ["A. Smith"] },
                    },
                ],
                viewingDirection: "right-to-left",
            });
        });

        it("can be hidden to a rail", async () => {
            const { wrapper } = await mountTab();

            await wrapper.find(".side-panel .hide-panel").trigger("click");

            expect(
                wrapper
                    .findComponent(SidePanel)
                    .find(".panel-rail")
                    .attributes("title"),
            ).toBe("Show the manifest panel");
        });
    });
});

describe("DetailsTab for a partner's service", () => {
    const COLLECTOR = makeField("collector", "service", "Collector");
    const BOX = makeField("box", "image", "Box", 3);

    function linkedService(): Service {
        return makeService({
            source_url: "https://museum.example/manifest.json",
            is_linked: true,
        });
    }

    it("shows the Service card read only, with the provider from the partner", async () => {
        const { wrapper } = await mountTab(linkedService());

        expect(
            wrapper.find("#service-details-label").attributes("readonly"),
        ).toBeDefined();
        expect(
            wrapper.find("#service-details-summary").attributes("readonly"),
        ).toBeDefined();
        expect(
            wrapper
                .findAllComponents(Select)
                .filter((select) => !select.props("disabled")),
        ).toEqual([]);
        expect(wrapper.find(".provider-text").text()).toBe(
            "The partner’s manifest names no provider.",
        );
        expect(wrapper.find(".provider-note").exists()).toBe(false);
        expect(wrapper.find(".provider-box button").exists()).toBe(false);
        expect(
            wrapper
                .findAll(".service-card .summary-tools button")
                .map((button) => button.attributes("disabled")),
        ).toEqual([""]);
        expect(wrapper.find(".cover-note").text()).toBe(
            "Image 1 · from the partner’s manifest",
        );
    });

    it("names the partner's server by its address as given when it isn't a URL", async () => {
        vi.mocked(fetchImageServers).mockResolvedValue([
            LOCAL,
            { ...PARTNER, base_url: "not a url" },
        ]);
        const { wrapper } = await mountTab({
            ...linkedService(),
            source_servers: [
                {
                    id: "partner",
                    name: "Partner museum",
                    kind: "partner",
                    owner: "The Museum",
                },
            ],
        });

        expect(
            selectOf(wrapper, "service-details-image-server")
                .props("options")
                .map((option: { label: string }) => option.label),
        ).toEqual(["Partner museum · not a url"]);
    });

    it("shows the partner's server its images are on, with no unsaved change", async () => {
        const { wrapper, router } = await mountTab({
            ...linkedService(),
            source_servers: [
                {
                    id: "partner",
                    name: "Partner museum",
                    kind: "partner",
                    owner: "The Museum",
                },
            ],
        });
        const select = selectOf(wrapper, "service-details-image-server");

        expect(select.props("modelValue")).toBe("partner");
        expect(
            select
                .props("options")
                .map((option: { label: string }) => option.label),
        ).toEqual(["Partner museum · images.partner.example"]);
        expect(wrapper.find(".service-card").text()).toContain(
            "Where the partner’s images are.",
        );

        await goTo(router, "/plugins/arches-iiif/services/service-1/images");

        expect(router.currentRoute.value.name).toBe("service-images");
    });

    it("says the provider comes from the partner's manifest", async () => {
        const { wrapper } = await mountTab({
            ...linkedService(),
            provider: [
                {
                    id: "https://museum.example/about",
                    type: "Agent",
                    label: { en: ["Example Museum"] },
                },
            ],
        });

        expect(wrapper.find(".provider-text strong").text()).toBe(
            "Example Museum",
        );
        expect(wrapper.find(".provider-note").text()).toBe(
            "From the partner’s manifest.",
        );
    });

    it("shows the Other fields read only, with nothing to add or delete", async () => {
        vi.mocked(fetchFields).mockResolvedValue([COLLECTOR, BOX]);
        const { wrapper } = await mountTab(linkedService());
        const card = wrapper.find(".other-fields-card");

        expect(
            card
                .findAll("input")
                .every((input) => input.attributes("readonly") !== undefined),
        ).toBe(true);
        expect(card.findAll("input").length).toBeGreaterThan(0);
        expect(card.find(".remove").exists()).toBe(false);
        expect(card.find(".add-field").exists()).toBe(false);
    });

    it("says the manifest is the partner's", async () => {
        const { wrapper } = await mountTab(linkedService());

        expect(wrapper.find(".sections-link-card").exists()).toBe(false);
        expect(wrapper.find(".manifest-panel p").text()).toBe(
            "This page’s fields as they are in the partner’s manifest. Read only.",
        );
    });
});
