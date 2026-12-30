<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";

// The Other fields of the service, its images and its sections. Lists
// them by name; editing them here comes in a later release.
const props = defineProps<{
    serviceFields: string[];
    imageFields: string[];
    sectionFields: string[];
}>();

const { $gettext } = useGettext();
const laterFeatures = useLaterFeatures();

const columns = computed(() => [
    {
        key: "service",
        title: $gettext("About this service"),
        names: props.serviceFields,
        add: $gettext("+ Add field"),
    },
    {
        key: "image",
        title: $gettext("Fields on every image"),
        names: props.imageFields,
        add: $gettext("+ Add image field"),
    },
    {
        key: "section",
        title: $gettext("Fields on every section"),
        names: props.sectionFields,
        add: $gettext("+ Add section field"),
    },
]);
</script>

<template>
    <section
        class="other-fields-card"
        :aria-label="$gettext('Other fields')"
    >
        <h2>
            <span>{{ $gettext("Other fields") }}</span>
            <span class="muted">
                {{
                    $gettext(
                        "IIIF “metadata”: label and value pairs that viewers show in order",
                    )
                }}
            </span>
        </h2>
        <div class="columns">
            <div
                v-for="column in columns"
                :key="column.key"
                class="column"
            >
                <strong>{{ column.title }}</strong>
                <ul v-if="column.names.length > 0">
                    <li
                        v-for="name in column.names"
                        :key="name"
                    >
                        {{ name }}
                    </li>
                </ul>
                <span
                    v-else
                    class="muted"
                >
                    {{ $gettext("None yet.") }}
                </span>
                <LaterFeature :message="laterFeatures.otherFields">
                    <button
                        class="add-field"
                        type="button"
                        :disabled="true"
                    >
                        {{ column.add }}
                    </button>
                </LaterFeature>
            </div>
        </div>
    </section>
</template>

<style scoped>
.other-fields-card {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    padding: 1.6rem 2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.other-fields-card h2 {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.6rem;
    font-size: 1.5rem;
}

.other-fields-card .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    font-weight: 400;
}

.other-fields-card .columns {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 2rem;
}

.other-fields-card .column {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.6rem;
    font-size: 1.3rem;
}

.other-fields-card ul {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.other-fields-card .add-field {
    padding: 0;
    border: 0;
    background: none;
    color: var(--p-primary-color);
    font: inherit;
    font-size: 1.2rem;
    text-decoration: underline;
}
</style>
