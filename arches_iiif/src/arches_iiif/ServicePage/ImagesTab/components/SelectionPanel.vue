<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";

// Several images of a read-only service are selected: there is nothing to
// edit together, so the panel only offers to open them.
const props = defineProps<{
    count: number;
}>();

const { $gettext, $ngettext, interpolate } = useGettext();
const laterFeatures = useLaterFeatures();
</script>

<template>
    <section
        class="selection-panel"
        :aria-label="$gettext('Selected images')"
    >
        <h2>
            {{
                interpolate(
                    $ngettext(
                        "%{count} image selected",
                        "%{count} images selected",
                        props.count,
                    ),
                    { count: props.count },
                )
            }}
        </h2>
        <p class="muted">
            {{
                $gettext(
                    "This service is read only, so there is nothing to edit together. You can open them together in a IIIF viewer.",
                )
            }}
        </p>
        <LaterFeature :message="laterFeatures.contentState">
            <Button
                :label="$gettext('Open in a IIIF viewer')"
                :disabled="true"
            />
        </LaterFeature>
    </section>
</template>

<style scoped>
.selection-panel {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 1.2rem;
}

.selection-panel h2 {
    font-size: 1.5rem;
}

.selection-panel .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}
</style>
