<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import LanguageTags from "@/arches_iiif/ServicePage/components/LanguageTags.vue";

import { useService } from "@/arches_iiif/ServicePage/service-context.ts";

import type { LanguageMap } from "@/arches_iiif/types.ts";

// Which language an image panel edits: the page's editing language, with
// tags for the image's other languages and + Language.
const props = defineProps<{
    // The image's text values, for the tags.
    values: LanguageMap[];
    canAdd: boolean;
}>();

const { $gettext, current } = useGettext();
const { editingLanguage } = useService();

const note = computed((): string =>
    editingLanguage.value === current
        ? $gettext("set by the Arches language menu")
        : $gettext("chosen on this page"),
);
</script>

<template>
    <LanguageTags
        class="editing-language"
        :values="props.values"
        :can-add="props.canAdd"
    >
        <span class="language-note">{{ note }}</span>
    </LanguageTags>
</template>

<style scoped>
.editing-language {
    font-size: 1.2rem;
}

.editing-language .language-note {
    flex-basis: 100%;
    order: 1;
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
}
</style>
