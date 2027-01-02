<script setup lang="ts">
import LanguageTags from "@/arches_iiif/ServicePage/components/LanguageTags.vue";

import type { LanguageMap } from "@/arches_iiif/types.ts";

// Which language an image panel edits: the page's editing language, with
// tags for the image's other languages and + Language.
const props = defineProps<{
    // The image's text values, for the tags.
    values: LanguageMap[];
    canAdd: boolean;
}>();
</script>

<template>
    <LanguageTags
        class="editing-language"
        :values="props.values"
        :can-add="props.canAdd"
    />
</template>

<style scoped>
.editing-language {
    font-size: 1.2rem;
}
</style>
