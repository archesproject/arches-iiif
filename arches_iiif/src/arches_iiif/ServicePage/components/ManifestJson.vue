<script setup lang="ts">
import { computed, ref } from "vue";
import { useGettext } from "vue3-gettext";

import SelectButton from "openvue/selectbutton";

type IiifVersion = "3" | "2";

interface VersionOption {
    label: string;
    value: IiifVersion;
}

const JSON_INDENT = 2;

// A service's manifest as JSON, in IIIF Presentation 3 or 2.1. The parent
// keys it by what it shows, so each starts on version 3.
const props = defineProps<{
    manifestV3: Record<string, unknown>;
    manifestV2: Record<string, unknown>;
}>();

const { $gettext } = useGettext();

const iiifVersion = ref<IiifVersion>("3");

const versionOptions = computed((): VersionOption[] => [
    { label: $gettext("Version 3"), value: "3" },
    { label: $gettext("Version 2"), value: "2" },
]);

const json = computed((): string =>
    JSON.stringify(
        iiifVersion.value === "3" ? props.manifestV3 : props.manifestV2,
        null,
        JSON_INDENT,
    ),
);
</script>

<template>
    <section
        class="manifest-json"
        :aria-label="$gettext('Manifest')"
    >
        <div class="manifest-heading">
            <h3>{{ $gettext("Manifest") }}</h3>
            <SelectButton
                v-model="iiifVersion"
                size="small"
                option-label="label"
                option-value="value"
                :options="versionOptions"
                :allow-empty="false"
                :aria-label="$gettext('IIIF version')"
            />
        </div>
        <pre>{{ json }}</pre>
    </section>
</template>

<style scoped>
.manifest-json {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    min-inline-size: 0;
}

.manifest-json h3 {
    margin: 0;
    font-size: 1.4rem;
    font-weight: 600;
}

.manifest-json .manifest-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.8rem;
}

.manifest-json pre {
    max-block-size: 40vh;
    margin: 0;
    padding: 1.2rem;
    border: 0;
    border-radius: 0.4rem;
    background: var(--iiif-viewer-background);
    color: var(--iiif-viewer-text);
    font-size: 1.1rem;
    line-height: 1.5;
    white-space: pre;
    overflow: auto;
}
</style>
