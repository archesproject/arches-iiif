<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Tag from "openvue/tag";

// A service's publishing status: a draft, or the version viewers see.
const props = defineProps<{
    // The live version; null if the service has never been published.
    publishedVersion: number | null;
}>();

const { $gettext, interpolate } = useGettext();

const label = computed((): string =>
    props.publishedVersion === null
        ? $gettext("Draft")
        : interpolate($gettext("Version %{number} live"), {
              number: props.publishedVersion,
          }),
);
</script>

<template>
    <Tag
        class="status"
        :class="{ live: props.publishedVersion !== null }"
        severity="secondary"
        :value="label"
    />
</template>

<style scoped>
.status.live {
    background: var(--iiif-live-background);
    color: var(--iiif-live-color);
}
</style>
