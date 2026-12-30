<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Checkbox from "openvue/checkbox";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";

const CHECKBOX_ID = "publish-package-export";

// Whether Arches package exports include the service: a later release.
const { $gettext } = useGettext();
const laterFeatures = useLaterFeatures();
</script>

<template>
    <section
        class="package-export-card"
        :aria-label="$gettext('Package export')"
    >
        <h2>{{ $gettext("Package export") }}</h2>
        <LaterFeature :message="laterFeatures.packageExport">
            <span class="option">
                <Checkbox
                    :input-id="CHECKBOX_ID"
                    :model-value="false"
                    :binary="true"
                    :disabled="true"
                />
                <label :for="CHECKBOX_ID">
                    {{
                        $gettext(
                            "Include this service when exporting an Arches package",
                        )
                    }}
                </label>
            </span>
        </LaterFeature>
    </section>
</template>

<style scoped>
.package-export-card {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    padding: 1.4rem 2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.package-export-card h2 {
    font-size: 1.5rem;
}

.package-export-card .option {
    display: flex;
    align-items: center;
    gap: 0.8rem;
}

.package-export-card .option label {
    font-weight: 400;
}
</style>
