<script setup lang="ts">
import { useGettext } from "vue3-gettext";

// How the Details tab's fields appear in the manifest, as they are edited.
const props = defineProps<{
    json: string;
    // A partner's service: the fields are as the partner's manifest has
    // them.
    readOnly: boolean;
}>();

const { $gettext } = useGettext();
</script>

<template>
    <div class="manifest-panel">
        <h2>{{ $gettext("In the manifest") }}</h2>
        <p class="muted">
            {{
                props.readOnly
                    ? $gettext(
                          "This page’s fields as they are in the partner’s manifest. Read only.",
                      )
                    : $gettext(
                          "How this page’s fields appear in the published manifest, including changes not saved yet. Other fields become “metadata”, in the order shown.",
                      )
            }}
        </p>
        <pre>{{ props.json }}</pre>
        <span class="muted">
            {{
                $gettext(
                    "Then the images, as “items”, and the sections, as “structures”.",
                )
            }}
        </span>
    </div>
</template>

<style scoped>
.manifest-panel {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    min-inline-size: 0;
}

.manifest-panel h2 {
    font-size: 1.5rem;
}

.manifest-panel .muted {
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.manifest-panel pre {
    margin: 0;
    padding: 1.2rem;
    border: 0;
    border-radius: 0.4rem;
    background: var(--iiif-viewer-background);
    color: var(--iiif-viewer-text);
    font-size: 1.1rem;
    line-height: 1.5;
    white-space: pre;
    overflow-x: auto;
}
</style>
