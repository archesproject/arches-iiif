<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import RadioButton from "openvue/radiobutton";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";

interface AccessOption {
    value: string;
    title: string;
    note: string;
}

const PUBLIC = "public";

// Who can see the published service. Every published service is public
// until IIIF Authorization comes in a later release.
const { $gettext } = useGettext();
const laterFeatures = useLaterFeatures();

const options = computed((): AccessOption[] => [
    {
        value: PUBLIC,
        title: $gettext("Anyone with the link"),
        note: $gettext(
            "Manifest and images are public. Needed for most outside viewers.",
        ),
    },
    {
        value: "users",
        title: $gettext("Signed-in Arches users"),
        note: $gettext(
            "Viewers ask people to sign in with their Arches account (IIIF Authorization 2.0).",
        ),
    },
    {
        value: "editors",
        title: $gettext("Only people who can edit this service"),
        note: $gettext(
            "Same sign-in, limited to this service’s editors. For work in progress.",
        ),
    },
]);
</script>

<template>
    <section
        class="access-card"
        :aria-label="$gettext('Who can see it')"
    >
        <h2>{{ $gettext("Who can see it") }}</h2>
        <LaterFeature :message="laterFeatures.access">
            <div
                class="options"
                role="radiogroup"
                :aria-label="$gettext('Who can see it')"
            >
                <label
                    v-for="option in options"
                    :key="option.value"
                    class="option"
                >
                    <RadioButton
                        name="publish-access"
                        :input-id="`publish-access-${option.value}`"
                        :value="option.value"
                        :model-value="PUBLIC"
                        :disabled="true"
                    />
                    <span class="option-text">
                        <strong>{{ option.title }}</strong>
                        <span class="muted">{{ option.note }}</span>
                    </span>
                </label>
            </div>
        </LaterFeature>
    </section>
</template>

<style scoped>
.access-card {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    padding: 1.4rem 2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.access-card h2 {
    font-size: 1.5rem;
}

.access-card .options {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
}

.access-card .option {
    display: flex;
    align-items: flex-start;
    gap: 0.8rem;
    font-weight: 400;
}

.access-card .option-text {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
}

.access-card .option-text strong {
    font-weight: 600;
}

.access-card .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}
</style>
