<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Dialog from "openvue/dialog";
import InputText from "openvue/inputtext";
import Message from "openvue/message";
import { useToast } from "openvue/usetoast";

import CheckList from "@/arches_iiif/components/CheckList.vue";

import { addPartnerService, checkPartnerService } from "@/arches_iiif/api.ts";
import { usePartnerChecks } from "@/arches_iiif/composables/use-partner-checks.ts";
import { useServicesChanged } from "@/arches_iiif/composables/use-services-changed.ts";
import { routeNames } from "@/arches_iiif/route-names.ts";
import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { CheckItem } from "@/arches_iiif/components/CheckList.vue";
import type { PartnerMode, PartnerPreview } from "@/arches_iiif/types.ts";

interface ModeOption {
    mode: PartnerMode;
    title: string;
    text: string;
}

const THUMBNAIL_COUNT = 3;
const THUMBNAIL_SIZE = 96;
const TOAST_LIFE_MS = 6000;
// What a link dropped from a viewer or a browser comes as.
const DROPPED_TYPES = ["text/uri-list", "text/plain"];

// Adds a partner's manifest to the library: check it, see what it gives,
// then link to it or copy it. Opens the new service once added.
const visible = defineModel<boolean>("visible", { required: true });

const router = useRouter();
const toast = useToast();
const servicesChanged = useServicesChanged();
const { $gettext, $ngettext, interpolate, current } = useGettext();
const { checksOf } = usePartnerChecks();

const address = ref("");
const preview = ref<PartnerPreview | null>(null);
const mode = ref<PartnerMode>("link");
const isChecking = ref(false);
const isAdding = ref(false);
const checkError = ref<string | null>(null);
const addError = ref<string | null>(null);

const modeOptions = computed((): ModeOption[] => [
    {
        mode: "link",
        title: $gettext("Link to it"),
        text: $gettext(
            "Read only. Stays in step with the partner’s changes. Best when the partner maintains it.",
        ),
    },
    {
        mode: "copy",
        title: $gettext("Make an editable copy"),
        text: $gettext(
            "Copied into Arches so you can edit it. Images still come from the partner. Stops following their changes.",
        ),
    },
]);

// Shown once checked.
const found = computed((): PartnerPreview => preview.value as PartnerPreview);

const title = computed(
    (): string =>
        textIn(found.value.label, current) ||
        $gettext("Untitled image service"),
);

const thumbnails = computed((): string[] =>
    found.value.images
        .slice(0, THUMBNAIL_COUNT)
        .map((image) => thumbnailUrl(image.image_service_url, THUMBNAIL_SIZE)),
);

const facts = computed((): string => {
    const images = interpolate(
        $ngettext("%{count} image", "%{count} images", found.value.image_count),
        { count: found.value.image_count },
    );
    const version = interpolate($gettext("IIIF Presentation %{version}"), {
        version: found.value.presentation_version,
    });
    return [found.value.provider, images, version]
        .filter((fact) => fact !== "")
        .join(" · ");
});

const checks = computed((): CheckItem[] => checksOf(found.value));

const addLabel = computed((): string =>
    mode.value === "link" ? $gettext("Link service") : $gettext("Make copy"),
);

// Another address needs another check.
watch(address, () => {
    preview.value = null;
    checkError.value = null;
    addError.value = null;
});

watch(visible, (isVisible) => {
    if (isVisible) {
        address.value = "";
        mode.value = "link";
        preview.value = null;
        checkError.value = null;
        addError.value = null;
    }
});

function messageOf(caught: unknown): string {
    return caught instanceof Error ? caught.message : String(caught);
}

async function check(): Promise<void> {
    isChecking.value = true;
    checkError.value = null;
    try {
        preview.value = await checkPartnerService(address.value.trim());
    } catch (caught) {
        checkError.value = messageOf(caught);
    } finally {
        isChecking.value = false;
    }
}

function checkTyped(): void {
    if (address.value.trim() !== "") {
        void check();
    }
}

function dropLink(event: DragEvent): void {
    const dropped = DROPPED_TYPES.map(
        (type) => event.dataTransfer?.getData(type) ?? "",
    ).find((text) => text.trim() !== "");
    if (dropped) {
        address.value = dropped.trim().split(/\r?\n/)[0];
        void check();
    }
}

async function add(): Promise<void> {
    isAdding.value = true;
    addError.value = null;
    try {
        const service = await addPartnerService(
            found.value.manifest_url,
            mode.value,
        );
        const added = textIn(service.label, current) || title.value;
        toast.add({
            severity: "success",
            summary: interpolate(
                mode.value === "link"
                    ? $gettext("Linked “%{title}”")
                    : $gettext("Copied “%{title}”"),
                { title: added },
            ),
            detail: service.warnings.join(" ") || undefined,
            life: TOAST_LIFE_MS,
        });
        servicesChanged.notify();
        visible.value = false;
        await router.push({
            name: routeNames.service,
            params: { serviceId: service.id },
        });
    } catch (caught) {
        addError.value = messageOf(caught);
    } finally {
        isAdding.value = false;
    }
}
</script>

<template>
    <Dialog
        v-model:visible="visible"
        class="partner-service-dialog"
        :modal="true"
        :header="$gettext('Add a partner’s IIIF service')"
    >
        <div class="partner-service">
            <label class="field">
                <span>{{
                    $gettext(
                        "Their IIIF manifest address, or a shared IIIF link",
                    )
                }}</span>
                <span class="address-row">
                    <InputText
                        v-model="address"
                        type="url"
                        placeholder="https://"
                        @drop.prevent="dropLink"
                        @keydown.enter="checkTyped"
                    />
                    <Button
                        variant="outlined"
                        :label="$gettext('Check')"
                        :loading="isChecking"
                        :disabled="address.trim() === ''"
                        @click="check"
                    />
                </span>
                <span class="hint">{{
                    $gettext(
                        "You can also paste or drop a link copied from another IIIF viewer (IIIF Content State, “iiif-content=…”). Arches finds the manifest in it.",
                    )
                }}</span>
            </label>
            <Message
                v-if="checkError"
                severity="error"
            >
                {{ checkError }}
            </Message>
            <template v-if="preview">
                <div class="found">
                    <div
                        class="thumbnails"
                        aria-hidden="true"
                    >
                        <img
                            v-for="thumbnail in thumbnails"
                            :key="thumbnail"
                            class="preview-image"
                            :src="thumbnail"
                            alt=""
                        />
                    </div>
                    <div class="found-text">
                        <strong>{{ title }}</strong>
                        <span class="hint">{{ facts }}</span>
                    </div>
                </div>
                <CheckList :checks="checks" />
                <div
                    class="modes"
                    role="radiogroup"
                    :aria-label="$gettext('How to add it')"
                >
                    <button
                        v-for="option in modeOptions"
                        :key="option.mode"
                        class="mode"
                        type="button"
                        role="radio"
                        :class="{ chosen: mode === option.mode }"
                        :aria-checked="mode === option.mode"
                        @click="mode = option.mode"
                    >
                        <strong>{{ option.title }}</strong>
                        <span class="hint">{{ option.text }}</span>
                    </button>
                </div>
            </template>
            <Message
                v-if="addError"
                severity="error"
            >
                {{ addError }}
            </Message>
            <div class="actions">
                <span class="hint note">{{
                    $gettext(
                        "You can make an editable copy of a linked service later.",
                    )
                }}</span>
                <Button
                    variant="outlined"
                    :label="$gettext('Cancel')"
                    @click="visible = false"
                />
                <Button
                    :label="addLabel"
                    :loading="isAdding"
                    :disabled="!preview"
                    @click="add"
                />
            </div>
        </div>
    </Dialog>
</template>

<style scoped>
.partner-service {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    inline-size: 65.3rem;
    max-inline-size: 100%;
    font-size: 1.3rem;
}

.partner-service .field {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.partner-service .address-row {
    display: flex;
    gap: 0.8rem;
}

.partner-service .address-row .p-inputtext {
    flex: 1;
    font-size: 1.2rem;
}

.partner-service .hint {
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    font-weight: 400;
}

.partner-service .found {
    display: flex;
    align-items: center;
    gap: 1.4rem;
    padding: 1.2rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.4rem;
}

.partner-service .thumbnails {
    display: flex;
    flex: none;
    gap: 0.4rem;
}

.partner-service .preview-image {
    inline-size: 3.6rem;
    block-size: 4.8rem;
    border-radius: 0.2rem;
    background: var(--p-content-hover-background);
    object-fit: cover;
}

.partner-service .found-text {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    min-inline-size: 0;
}

.partner-service .modes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
}

.partner-service .mode {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding: 1.2rem 1.4rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.4rem;
    background: transparent;
    color: var(--p-text-color);
    font: inherit;
    text-align: start;
    cursor: pointer;
}

.partner-service .mode.chosen {
    border: 0.2rem solid var(--p-primary-color);
    background: var(--p-highlight-background);
}

.partner-service .actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.8rem;
}

.partner-service .actions .note {
    flex: 1;
}
</style>
