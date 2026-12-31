<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Checkbox from "openvue/checkbox";
import InputText from "openvue/inputtext";
import Message from "openvue/message";

import CheckList from "@/arches_iiif/components/CheckList.vue";

import { checkManifestImages } from "@/arches_iiif/api.ts";
import { usePartnerChecks } from "@/arches_iiif/composables/use-partner-checks.ts";
import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";
import { textIn } from "@/arches_iiif/utils/language-map.ts";

import type { CheckItem } from "@/arches_iiif/components/CheckList.vue";
import type {
    ManifestCanvas,
    ManifestImagesPreview,
} from "@/arches_iiif/types.ts";

const ADDRESS_INPUT_ID = "add-images-manifest";
const THUMBNAIL_SIZE = 96;
// What a link dropped from a viewer or a browser comes as.
const DROPPED_TYPES = ["text/uri-list", "text/plain"];

// Add images › From a IIIF manifest: check another manifest, then choose
// which of its canvases to add. All are chosen to start with.
const props = defineProps<{
    serviceId: string;
    // While the images are being added: nothing can change.
    isBusy: boolean;
}>();

const preview = defineModel<ManifestImagesPreview | null>("preview", {
    required: true,
});
// The chosen canvases' numbers.
const chosen = defineModel<number[]>("chosen", { required: true });

const { $gettext, $ngettext, interpolate, current } = useGettext();
const { serverChecks } = usePartnerChecks();

const address = ref("");
const isChecking = ref(false);
const checkError = ref<string | null>(null);

// Shown once checked.
const found = computed(
    (): ManifestImagesPreview => preview.value as ManifestImagesPreview,
);

const addable = computed((): ManifestCanvas[] => addableIn(found.value));

const title = computed(
    (): string =>
        textIn(found.value.label, current) || $gettext("Untitled manifest"),
);

const facts = computed((): string => {
    const images = interpolate(
        $ngettext(
            "%{count} image",
            "%{count} images",
            found.value.canvases.length,
        ),
        { count: found.value.canvases.length },
    );
    const version = interpolate($gettext("IIIF Presentation %{version}"), {
        version: found.value.presentation_version,
    });
    return [found.value.provider, images, version]
        .filter((fact) => fact !== "")
        .join(" · ");
});

const checks = computed((): CheckItem[] =>
    found.value.servers.flatMap(serverChecks),
);

const chosenSummary = computed((): string =>
    interpolate($gettext("%{chosen} of %{total} chosen"), {
        chosen: chosen.value.length,
        total: addable.value.length,
    }),
);

// Another address needs another check.
watch(address, () => {
    preview.value = null;
    chosen.value = [];
    checkError.value = null;
});

function addableIn(manifest: ManifestImagesPreview): ManifestCanvas[] {
    return manifest.canvases.filter(
        (canvas) => canvas.image_service_url !== null,
    );
}

function messageOf(caught: unknown): string {
    return caught instanceof Error ? caught.message : String(caught);
}

async function check(): Promise<void> {
    isChecking.value = true;
    checkError.value = null;
    try {
        const checked = await checkManifestImages(
            props.serviceId,
            address.value.trim(),
        );
        // The models update once the dialog passes them back.
        preview.value = checked;
        chosen.value = addableIn(checked).map((canvas) => canvas.number);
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

function chooseAll(): void {
    chosen.value = addable.value.map((canvas) => canvas.number);
}

function chooseNone(): void {
    chosen.value = [];
}

function canvasTitle(canvas: ManifestCanvas): string {
    return (
        textIn(canvas.label, current) ||
        interpolate($gettext("Canvas %{number}"), { number: canvas.number })
    );
}

function thumbnailOf(canvas: ManifestCanvas): string {
    return thumbnailUrl(
        canvas.image_service_url as string,
        THUMBNAIL_SIZE,
        Math.max(canvas.width ?? 0, canvas.height ?? 0),
    );
}
</script>

<template>
    <div class="manifest-source">
        <div class="field">
            <label :for="ADDRESS_INPUT_ID">
                {{
                    $gettext(
                        "The IIIF manifest’s address, or a IIIF link copied from a viewer",
                    )
                }}
            </label>
            <span class="address-row">
                <InputText
                    :id="ADDRESS_INPUT_ID"
                    v-model="address"
                    type="url"
                    placeholder="https://"
                    :disabled="props.isBusy"
                    @drop.prevent="dropLink"
                    @keydown.enter="checkTyped"
                />
                <Button
                    variant="outlined"
                    :label="$gettext('Check')"
                    :loading="isChecking"
                    :disabled="address.trim() === '' || props.isBusy"
                    @click="check"
                />
            </span>
        </div>
        <Message
            v-if="checkError"
            severity="error"
        >
            {{ checkError }}
        </Message>
        <template v-if="preview">
            <div class="found">
                <strong>{{ title }}</strong>
                <span class="hint">{{ facts }}</span>
            </div>
            <CheckList :checks="checks" />
            <fieldset
                class="canvases"
                :disabled="props.isBusy"
            >
                <legend class="canvases-heading">
                    <span>{{ $gettext("Images to add") }}</span>
                    <span class="hint">{{ chosenSummary }}</span>
                    <Button
                        class="choose"
                        variant="link"
                        size="small"
                        :label="$gettext('All')"
                        :disabled="props.isBusy"
                        @click="chooseAll"
                    />
                    <Button
                        class="choose"
                        variant="link"
                        size="small"
                        :label="$gettext('None')"
                        :disabled="props.isBusy"
                        @click="chooseNone"
                    />
                </legend>
                <ul class="canvas-grid">
                    <li
                        v-for="canvas in found.canvases"
                        :key="canvas.number"
                    >
                        <label
                            class="canvas"
                            :class="{
                                unavailable: canvas.image_service_url === null,
                            }"
                        >
                            <img
                                v-if="canvas.image_service_url !== null"
                                class="thumbnail"
                                loading="lazy"
                                alt=""
                                :src="thumbnailOf(canvas)"
                            />
                            <span
                                v-else
                                class="thumbnail missing"
                            >
                                {{ $gettext("No IIIF image") }}
                            </span>
                            <span class="canvas-name">
                                <Checkbox
                                    v-model="chosen"
                                    :value="canvas.number"
                                    :disabled="
                                        canvas.image_service_url === null ||
                                        props.isBusy
                                    "
                                />
                                <span class="number">#{{ canvas.number }}</span>
                                <span class="canvas-label">{{
                                    canvasTitle(canvas)
                                }}</span>
                            </span>
                        </label>
                    </li>
                </ul>
            </fieldset>
            <span class="hint">
                {{
                    $gettext(
                        "They keep the manifest’s labels, rights and other fields, and stay on its image server. Its title and sections aren’t added.",
                    )
                }}
            </span>
        </template>
    </div>
</template>

<style scoped>
.manifest-source {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.manifest-source .field {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

.manifest-source .field label {
    margin: 0;
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.manifest-source .address-row {
    display: flex;
    gap: 0.8rem;
}

.manifest-source .address-row .p-inputtext {
    flex: 1;
}

.manifest-source .hint {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.manifest-source .found {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: 1.3rem;
}

.manifest-source .canvases {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    min-inline-size: 0;
    margin: 0;
    padding: 0;
    border: 0;
}

.manifest-source .canvases-heading {
    display: flex;
    align-items: baseline;
    gap: 0.8rem;
    margin-block-end: 0.6rem;
    padding: 0;
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.manifest-source .canvases-heading .hint {
    flex: 1;
    font-weight: 400;
}

.manifest-source .choose {
    padding: 0;
    font-size: 1.2rem;
}

.manifest-source .canvas-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(10.4rem, 1fr));
    gap: 0.8rem;
    max-block-size: 30rem;
    margin: 0;
    padding: 0.2rem;
    overflow-y: auto;
    list-style: none;
}

.manifest-source .canvas {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    margin: 0;
    padding: 0.4rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.4rem;
    font-weight: 400;
    cursor: pointer;
}

.manifest-source .canvas.unavailable {
    cursor: default;
    opacity: 0.6;
}

.manifest-source .thumbnail {
    display: flex;
    align-items: center;
    justify-content: center;
    block-size: 9.6rem;
    inline-size: 100%;
    background: var(--p-content-hover-background);
    object-fit: contain;
}

.manifest-source .thumbnail.missing {
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
    text-align: center;
}

.manifest-source .canvas-name {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-inline-size: 0;
    font-size: 1.2rem;
}

.manifest-source .canvas-name .number {
    flex: none;
    color: var(--p-text-muted-color);
}

.manifest-source .canvas-name .canvas-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
</style>
