<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { languageName } from "@/arches_iiif/utils/language-map.ts";

// Which language an image panel edits: the one Arches shows. Adding another
// is for a later release.
const { $gettext, current } = useGettext();
const laterFeatures = useLaterFeatures();
</script>

<template>
    <div class="editing-language">
        <span
            class="language"
            :title="$gettext('Follows the language menu at the top of Arches')"
        >
            {{ languageName(current, current) }}
        </span>
        <span class="language-note">
            {{ $gettext("set by the Arches language menu") }}
        </span>
        <LaterFeature :message="laterFeatures.languages">
            <button
                class="add-language"
                type="button"
                :disabled="true"
            >
                {{ $gettext("+ Language") }}
            </button>
        </LaterFeature>
    </div>
</template>

<style scoped>
.editing-language {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    font-size: 1.2rem;
    font-weight: 600;
}

.editing-language .language-note {
    flex: 1;
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
    font-weight: 400;
}

.editing-language .language,
.editing-language .add-language {
    padding: 0.3rem 0.8rem;
    border: 0;
    border-radius: 10rem;
    font: inherit;
}

.editing-language .language {
    background: var(--p-highlight-background);
    color: var(--p-highlight-color);
}

.editing-language .add-language {
    background: transparent;
    color: var(--p-primary-color);
}

.editing-language .add-language:disabled {
    opacity: 0.6;
}
</style>
