<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { useService } from "@/arches_iiif/ServicePage/service-context.ts";

const { $gettext, $ngettext, interpolate } = useGettext();
const laterFeatures = useLaterFeatures();
const service = useService();

const imageCount = computed((): number => service.value?.image_count ?? 0);

const resultText = computed((): string =>
    interpolate(
        $ngettext("%{count} image", "%{count} images", imageCount.value),
        { count: imageCount.value },
    ),
);
</script>

<template>
    <section
        class="images-tab"
        :aria-label="$gettext('Images')"
    >
        <div class="results-bar">
            <strong aria-live="polite">{{ resultText }}</strong>
            <LaterFeature
                class="add"
                :message="laterFeatures.upload"
            >
                <Button
                    size="small"
                    variant="outlined"
                    icon="pi pi-plus"
                    :label="$gettext('Add images')"
                    :disabled="true"
                />
            </LaterFeature>
        </div>
    </section>
</template>

<style scoped>
.images-tab {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
}

.images-tab .results-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
    padding: 0.8rem 1.2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.images-tab .results-bar .add {
    margin-inline-start: auto;
}

.images-tab .results-bar .p-button {
    min-block-size: 3rem;
}
</style>
