<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";

// The Arches resources that use this service. Linking comes in a later
// release, so there are none yet. The Publish and Source tabs show it; the
// default slot adds a tab's own options below.
const { $gettext } = useGettext();
const laterFeatures = useLaterFeatures();
</script>

<template>
    <section
        class="linked-resources-card"
        :aria-label="$gettext('Used by Arches resources')"
    >
        <div class="title-row">
            <h2>{{ $gettext("Used by Arches resources") }}</h2>
            <LaterFeature :message="laterFeatures.resourceLinks">
                <Button
                    size="small"
                    variant="outlined"
                    :label="$gettext('+ Link a resource')"
                    :disabled="true"
                />
            </LaterFeature>
        </div>
        <span class="muted">
            {{ $gettext("No resources use this service yet.") }}
        </span>
        <slot />
    </section>
</template>

<style scoped>
.linked-resources-card {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    padding: 1.4rem 2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.linked-resources-card .title-row {
    display: flex;
    align-items: center;
    gap: 0.8rem;
}

.linked-resources-card h2 {
    flex: 1;
    font-size: 1.5rem;
}

.linked-resources-card .muted {
    color: var(--p-text-muted-color);
}
</style>
