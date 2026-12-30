<script setup lang="ts">
import { computed, onUnmounted, ref } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import InputText from "openvue/inputtext";
import SelectButton from "openvue/selectbutton";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";

type IiifVersion = "3" | "2";

interface VersionOption {
    label: string;
    value: IiifVersion;
}

const COPIED_MS = 2000;

// Where viewers load the manifest, for each IIIF Presentation version.
const props = defineProps<{
    manifestUrl: string;
    manifestV2Url: string;
    isPublished: boolean;
}>();

const { $gettext } = useGettext();
const laterFeatures = useLaterFeatures();

const version = ref<IiifVersion>("3");
const copyState = ref<"idle" | "copied" | "failed">("idle");
let copiedTimer: ReturnType<typeof setTimeout> | undefined;

const versionOptions = computed((): VersionOption[] => [
    { label: $gettext("Version 3"), value: "3" },
    { label: $gettext("Version 2"), value: "2" },
]);

const url = computed((): string =>
    version.value === "3" ? props.manifestUrl : props.manifestV2Url,
);

const note = computed((): string =>
    props.isPublished
        ? $gettext(
              "Both versions serve the live version; pick the one your viewer needs.",
          )
        : $gettext("This address starts working when you publish."),
);

// What the Presentation 2.1 copy can't hold (docs/manifests.md).
const v2Losses = computed((): string[] => [
    $gettext("Summary is written as “description” and rights as “license”."),
    $gettext(
        "Labels, summaries and other fields keep one language: the site's, else the first one.",
    ),
    $gettext(
        "The required statement's label is dropped: 2.1 “attribution” has only a value.",
    ),
    $gettext("Provider has no 2.1 equivalent and is dropped."),
    $gettext(
        "How viewers show it becomes “viewingHint”; sections become a flat list of “ranges”.",
    ),
    $gettext("Properties kept from an import are left out."),
]);

const copyLabel = computed((): string =>
    copyState.value === "copied" ? $gettext("Copied") : $gettext("Copy"),
);

onUnmounted(() => clearTimeout(copiedTimer));

async function copy(): Promise<void> {
    clearTimeout(copiedTimer);
    try {
        await navigator.clipboard.writeText(url.value);
        copyState.value = "copied";
        copiedTimer = setTimeout(() => {
            copyState.value = "idle";
        }, COPIED_MS);
    } catch {
        copyState.value = "failed";
    }
}

function pickVersion(picked: IiifVersion): void {
    version.value = picked;
    copyState.value = "idle";
}
</script>

<template>
    <section
        class="manifest-address-card"
        :aria-label="$gettext('Manifest address')"
    >
        <h2>{{ $gettext("Manifest address") }}</h2>
        <div class="version-row">
            <span class="muted">{{ $gettext("IIIF version") }}</span>
            <SelectButton
                size="small"
                option-label="label"
                option-value="value"
                :model-value="version"
                :options="versionOptions"
                :allow-empty="false"
                :aria-label="$gettext('IIIF version')"
                @update:model-value="pickVersion"
            />
        </div>
        <div class="address-row">
            <InputText
                class="address"
                :model-value="url"
                :readonly="true"
                :aria-label="$gettext('Manifest URL')"
            />
            <Button
                variant="outlined"
                :label="copyLabel"
                @click="copy"
            />
        </div>
        <span
            v-if="copyState === 'failed'"
            class="copy-failed"
            role="alert"
        >
            {{
                $gettext(
                    "The address couldn't be copied. Select it and copy it yourself.",
                )
            }}
        </span>
        <span class="muted">{{ note }}</span>
        <div
            v-if="version === '2'"
            class="v2-losses"
        >
            <strong>{{
                $gettext("What changes in the version 2.1 copy")
            }}</strong>
            <ul>
                <li
                    v-for="loss in v2Losses"
                    :key="loss"
                >
                    {{ loss }}
                </li>
            </ul>
        </div>
        <div class="viewer-row">
            <LaterFeature :message="laterFeatures.openInViewer">
                <Button
                    size="small"
                    variant="outlined"
                    :label="$gettext('Open in Mirador')"
                    :disabled="true"
                />
            </LaterFeature>
            <LaterFeature :message="laterFeatures.openInViewer">
                <Button
                    size="small"
                    variant="outlined"
                    :label="$gettext('Open in Universal Viewer')"
                    :disabled="true"
                />
            </LaterFeature>
        </div>
    </section>
</template>

<style scoped>
.manifest-address-card {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 1.4rem 2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.manifest-address-card h2 {
    font-size: 1.5rem;
}

.manifest-address-card .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.manifest-address-card .version-row {
    display: flex;
    align-items: center;
    gap: 0.6rem;
}

.manifest-address-card .address-row {
    display: flex;
    gap: 0.6rem;
}

.manifest-address-card .address {
    flex: 1;
    min-inline-size: 0;
    font-size: 1.2rem;
}

.manifest-address-card .copy-failed {
    color: var(--p-message-error-color);
    font-size: 1.2rem;
}

.manifest-address-card .v2-losses {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding: 0.8rem 1.2rem;
    border-radius: 0.4rem;
    background: var(--iiif-tag-warn-background);
    color: var(--iiif-tag-warn-color);
    font-size: 1.2rem;
}

.manifest-address-card .v2-losses ul {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    padding-inline-start: 1.6rem;
    color: var(--p-text-color);
}

.manifest-address-card .viewer-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.8rem;
}
</style>
