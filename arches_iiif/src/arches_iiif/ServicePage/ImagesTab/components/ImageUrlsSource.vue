<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Message from "openvue/message";
import Textarea from "openvue/textarea";

import CheckList from "@/arches_iiif/components/CheckList.vue";

import { checkImageAddresses } from "@/arches_iiif/api.ts";
import { usePartnerChecks } from "@/arches_iiif/composables/use-partner-checks.ts";
import { thumbnailUrl } from "@/arches_iiif/utils/iiif-image.ts";

import type { CheckItem } from "@/arches_iiif/components/CheckList.vue";
import type {
    ImageAddressCheck,
    ImageAddressesPreview,
} from "@/arches_iiif/types.ts";

const ADDRESSES_INPUT_ID = "add-images-addresses";
const THUMBNAIL_SIZE = 64;
const ADDRESS_ROWS = 5;

// Add images › From image URLs: IIIF image addresses, one per line, each
// checked for its size before it can be added.
const props = defineProps<{
    serviceId: string;
    // While the images are being added: nothing can change.
    isBusy: boolean;
}>();

const preview = defineModel<ImageAddressesPreview | null>("preview", {
    required: true,
});

const { $gettext, $ngettext, interpolate } = useGettext();
const { serverChecks } = usePartnerChecks();

const addresses = ref("");
const isChecking = ref(false);
const checkError = ref<string | null>(null);

// Shown once checked.
const found = computed(
    (): ImageAddressesPreview => preview.value as ImageAddressesPreview,
);

const checks = computed((): CheckItem[] =>
    found.value.servers.flatMap(serverChecks),
);

const readySummary = computed((): string => {
    const ready = found.value.images.filter((image) => !image.error).length;
    return interpolate(
        $ngettext(
            "%{ready} of %{total} image can be added",
            "%{ready} of %{total} images can be added",
            found.value.images.length,
        ),
        { ready, total: found.value.images.length },
    );
});

// Other addresses need another check.
watch(addresses, () => {
    preview.value = null;
    checkError.value = null;
});

async function check(): Promise<void> {
    isChecking.value = true;
    checkError.value = null;
    try {
        preview.value = await checkImageAddresses(
            props.serviceId,
            addresses.value.split(/\r?\n/),
        );
    } catch (caught) {
        checkError.value =
            caught instanceof Error ? caught.message : String(caught);
    } finally {
        isChecking.value = false;
    }
}

function sizeOf(image: ImageAddressCheck): string {
    return interpolate($gettext("%{width} × %{height}"), {
        width: image.width as number,
        height: image.height as number,
    });
}

function thumbnailOf(image: ImageAddressCheck): string {
    return thumbnailUrl(
        image.address,
        THUMBNAIL_SIZE,
        Math.max(image.width as number, image.height as number),
    );
}
</script>

<template>
    <div class="image-urls-source">
        <div class="field">
            <label :for="ADDRESSES_INPUT_ID">
                {{ $gettext("Image addresses, one per line") }}
            </label>
            <Textarea
                :id="ADDRESSES_INPUT_ID"
                v-model="addresses"
                class="addresses"
                :rows="ADDRESS_ROWS"
                :disabled="props.isBusy"
                :aria-describedby="`${ADDRESSES_INPUT_ID}-hint`"
            />
            <span class="check-row">
                <span
                    :id="`${ADDRESSES_INPUT_ID}-hint`"
                    class="hint"
                >
                    {{
                        $gettext(
                            "A IIIF image service, its info.json, or a link to the image itself (…/full/max/0/default.jpg).",
                        )
                    }}
                </span>
                <Button
                    variant="outlined"
                    :label="$gettext('Check')"
                    :loading="isChecking"
                    :disabled="addresses.trim() === '' || props.isBusy"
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
            <CheckList :checks="checks" />
            <div class="found">
                <span class="found-heading">
                    <span>{{ $gettext("Images to add") }}</span>
                    <span class="hint">{{ readySummary }}</span>
                </span>
                <ul class="address-list">
                    <li
                        v-for="image in found.images"
                        :key="image.address"
                        class="address-row"
                        :class="{ failed: image.error !== '' }"
                    >
                        <img
                            v-if="image.error === ''"
                            class="thumbnail"
                            loading="lazy"
                            alt=""
                            :src="thumbnailOf(image)"
                        />
                        <span
                            v-else
                            class="thumbnail missing"
                            aria-hidden="true"
                        >
                            <i class="pi pi-times" />
                        </span>
                        <span class="address">{{ image.address }}</span>
                        <span
                            v-if="image.error === ''"
                            class="size"
                        >
                            {{ sizeOf(image) }}
                        </span>
                        <span
                            v-else
                            class="reason"
                        >
                            {{ image.error }}
                        </span>
                    </li>
                </ul>
            </div>
            <span class="hint">
                {{
                    $gettext(
                        "The images stay on their image server. Only the ones that can be added are added.",
                    )
                }}
            </span>
        </template>
    </div>
</template>

<style scoped>
.image-urls-source {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.image-urls-source .field {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

.image-urls-source .field label {
    margin: 0;
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.image-urls-source .addresses {
    inline-size: 100%;
    font-family: ui-monospace, Menlo, monospace;
    font-size: 1.2rem;
}

.image-urls-source .check-row {
    display: flex;
    align-items: flex-start;
    gap: 0.8rem;
}

.image-urls-source .check-row .hint {
    flex: 1;
}

.image-urls-source .hint {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.image-urls-source .found {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

.image-urls-source .found-heading {
    display: flex;
    align-items: baseline;
    gap: 0.8rem;
    color: var(--iiif-subdued-title);
    font-size: 1.2rem;
    font-weight: 600;
}

.image-urls-source .found-heading .hint {
    font-weight: 400;
}

.image-urls-source .address-list {
    display: flex;
    flex-direction: column;
    max-block-size: 24rem;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.4rem;
    list-style: none;
}

.image-urls-source .address-row {
    display: flex;
    align-items: center;
    gap: 1rem;
    padding: 0.6rem 1.2rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
    font-size: 1.2rem;
}

.image-urls-source .address-row:first-child {
    border-block-start: 0;
}

.image-urls-source .thumbnail {
    flex: none;
    block-size: 3.2rem;
    inline-size: 3.2rem;
    background: var(--p-content-hover-background);
    object-fit: contain;
}

.image-urls-source .thumbnail.missing {
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--p-red-600);
}

.image-urls-source .address {
    flex: 1;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.image-urls-source .size {
    flex: none;
    color: var(--p-text-muted-color);
}

.image-urls-source .reason {
    flex: 0 1 50%;
    color: var(--p-red-600);
}
</style>
