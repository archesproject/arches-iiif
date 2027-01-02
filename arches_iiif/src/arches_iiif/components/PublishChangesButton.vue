<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import { routeNames } from "@/arches_iiif/route-names.ts";

// Opens a published service's Publish tab, where edits saved since its live
// version wait to be published.
const props = defineProps<{
    serviceId: string;
    publishedVersion: number;
}>();

const { $gettext, interpolate } = useGettext();

const buttonTitle = computed((): string =>
    interpolate(
        $gettext(
            "Edits saved since version %{number} reach viewers when you publish again.",
        ),
        { number: props.publishedVersion },
    ),
);
</script>

<template>
    <Button
        as="router-link"
        class="publish-changes"
        size="small"
        variant="outlined"
        icon="pi pi-arrow-right"
        icon-pos="right"
        :label="$gettext('Publish changes')"
        :title="buttonTitle"
        :to="{
            name: routeNames.servicePublish,
            params: { serviceId: props.serviceId },
        }"
    />
</template>

<style scoped>
.publish-changes {
    text-decoration: none;
    white-space: nowrap;
}

.publish-changes :deep(.p-button-label) {
    font-size: 1.2rem;
    font-weight: 600;
}

.publish-changes :deep(.pi) {
    font-size: 1.2rem;
}
</style>
