<script setup lang="ts">
import { computed, ref } from "vue";
import { useGettext } from "vue3-gettext";

import AddLanguageDialog from "@/arches_iiif/ServicePage/components/AddLanguageDialog.vue";

import { useService } from "@/arches_iiif/ServicePage/service-context.ts";
import { languageName, languagesIn } from "@/arches_iiif/utils/language-map.ts";

import type { LanguageChosenEvent } from "@/arches_iiif/ServicePage/components/AddLanguageDialog.vue";
import type { LanguageMap } from "@/arches_iiif/types.ts";

interface LanguageTag {
    code: string;
    label: string;
    isEditing: boolean;
}

// The language tags: the language every editor on the page edits, the
// other languages these values have text in, which switch to that
// language, and + Language for one they don't have yet. The default slot
// goes before + Language, such as a note.
const props = defineProps<{
    // The text values the tags count, such as a service's title and summary.
    values: LanguageMap[];
    // Whether + Language shows: there is nothing to add on a partner's
    // service.
    canAdd: boolean;
}>();

const { $gettext, $ngettext, interpolate, current } = useGettext();
const { editingLanguage, unsavedEditors } = useService();

const isAddDialogOpen = ref(false);

// Switching language waits while any editor has unsaved changes.
const isHeld = computed((): boolean => unsavedEditors.size > 0);

const filledTotal = computed(
    (): number =>
        props.values.filter((value) =>
            Object.values(value).some((strings) => strings.length > 0),
        ).length,
);

const tags = computed((): LanguageTag[] => {
    const others = languagesIn(props.values)
        .filter((code) => code !== editingLanguage.value)
        .map((code) => ({
            code,
            name: languageName(code, current),
            filled: props.values.filter(
                (value) => (value[code] ?? []).length > 0,
            ).length,
        }))
        .sort((first, second) => first.name.localeCompare(second.name));
    return [
        {
            code: editingLanguage.value,
            label: languageName(editingLanguage.value, current),
            isEditing: true,
        },
        ...others.map((other) => ({
            code: other.code,
            label: interpolate(
                $ngettext(
                    "%{language} · %{filled} of %{total} field",
                    "%{language} · %{filled} of %{total} fields",
                    filledTotal.value,
                ),
                {
                    language: other.name,
                    filled: other.filled,
                    total: filledTotal.value,
                },
            ),
            isEditing: false,
        })),
    ];
});

const heldTitle = computed((): string =>
    isHeld.value
        ? $gettext("Save or discard your changes before switching language.")
        : "",
);

function switchTo(code: string): void {
    editingLanguage.value = code;
}

function addLanguage(chosen: LanguageChosenEvent): void {
    switchTo(chosen.code);
}
</script>

<template>
    <span
        class="language-tags"
        role="group"
        :aria-label="$gettext('Editing language')"
    >
        <template
            v-for="tag in tags"
            :key="tag.code"
        >
            <span
                v-if="tag.isEditing"
                class="language-tag editing"
                :title="
                    $gettext('The language every editor on this page edits')
                "
            >
                {{ tag.label }}
            </span>
            <button
                v-else
                class="language-tag other"
                type="button"
                :disabled="isHeld"
                :title="heldTitle"
                @click="switchTo(tag.code)"
            >
                {{ tag.label }}
            </button>
        </template>
        <slot />
        <button
            v-if="props.canAdd"
            class="add-language"
            type="button"
            :disabled="isHeld"
            :title="heldTitle"
            @click="isAddDialogOpen = true"
        >
            {{ $gettext("+ Language") }}
        </button>
        <AddLanguageDialog
            v-model:visible="isAddDialogOpen"
            :shown="tags.map((tag) => tag.code)"
            @chosen="addLanguage"
        />
    </span>
</template>

<style scoped>
.language-tags {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
}

.language-tags .language-tag,
.language-tags .add-language {
    padding: 0.3rem 0.8rem;
    border: 0;
    border-radius: 10rem;
    font: inherit;
    font-size: 1.2rem;
    font-weight: 600;
}

.language-tags .editing {
    background: var(--p-highlight-background);
    color: var(--p-highlight-color);
}

.language-tags .other {
    background: var(--p-tag-secondary-background);
    color: var(--p-tag-secondary-color);
    cursor: pointer;
}

.language-tags .add-language {
    background: transparent;
    color: var(--p-primary-color);
    cursor: pointer;
}

.language-tags button:disabled {
    opacity: 0.6;
    cursor: default;
}
</style>
