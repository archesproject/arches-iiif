<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Dialog from "openvue/dialog";
import Message from "openvue/message";
import Select from "openvue/select";

import PanelField from "@/arches_iiif/ServicePage/components/PanelField.vue";

import { fetchLanguages } from "@/arches_iiif/api.ts";
import { languageName } from "@/arches_iiif/utils/language-map.ts";

import type { ArchesLanguage } from "@/arches_iiif/types.ts";

const CHOSEN_EVENT = "chosen" as const;
const SELECT_ID = "add-language-select";

export interface LanguageChosenEvent {
    code: string;
}

interface Option {
    value: string;
    label: string;
}

// Picks another language to edit in, from the languages Arches has set up.
const props = defineProps<{
    // Languages the page already has tags for.
    shown: string[];
}>();

const emit = defineEmits<{
    (event: typeof CHOSEN_EVENT, payload: LanguageChosenEvent): void;
}>();

const visible = defineModel<boolean>("visible", { required: true });

const { $gettext, current } = useGettext();

const languages = ref<ArchesLanguage[]>([]);
const isLoading = ref(false);
const loadError = ref("");
const chosen = ref<string | null>(null);

const options = computed((): Option[] =>
    languages.value
        .filter((language) => !props.shown.includes(language.code))
        .map((language) => ({
            value: language.code,
            label: `${optionName(language)} (${language.code})`,
        }))
        .sort((first, second) => first.label.localeCompare(second.label)),
);

// Named as the tags name languages, which tells en-US from en; Arches'
// own name when the browser doesn't know the code.
function optionName(language: ArchesLanguage): string {
    const named = languageName(language.code, current);
    return named === language.code ? language.name : named;
}

// Each opening loads the list again, so a language just set up in Arches
// is there.
watch(visible, async (isVisible) => {
    if (!isVisible) {
        return;
    }
    chosen.value = null;
    loadError.value = "";
    isLoading.value = true;
    try {
        languages.value = await fetchLanguages();
    } catch {
        loadError.value = $gettext("Arches' languages couldn't be loaded.");
    } finally {
        isLoading.value = false;
    }
});

function choose(): void {
    emit(CHOSEN_EVENT, { code: chosen.value as string });
    visible.value = false;
}
</script>

<template>
    <Dialog
        v-model:visible="visible"
        class="add-language-dialog"
        :modal="true"
        :header="$gettext('Add a language')"
    >
        <form
            class="add-language-form"
            @submit.prevent="chosen && choose()"
        >
            <p class="muted">
                {{
                    $gettext(
                        "Every editor on this page then edits that language. Text in other languages is kept.",
                    )
                }}
            </p>
            <Message
                v-if="loadError"
                severity="error"
                :closable="false"
            >
                {{ loadError }}
            </Message>
            <PanelField
                v-else
                :label="$gettext('Language')"
                :control-id="SELECT_ID"
                :help="
                    $gettext(
                        'The languages set up in Arches. An administrator can add more.',
                    )
                "
            >
                <Select
                    v-model="chosen"
                    :label-id="SELECT_ID"
                    option-label="label"
                    option-value="value"
                    :options="options"
                    :filter="true"
                    :loading="isLoading"
                    :placeholder="$gettext('Choose a language')"
                    :empty-message="
                        $gettext('Every language Arches has is already here.')
                    "
                    :aria-labelledby="`${SELECT_ID}-label`"
                />
            </PanelField>
            <div class="actions">
                <Button
                    variant="outlined"
                    :label="$gettext('Cancel')"
                    @click="visible = false"
                />
                <Button
                    type="submit"
                    :label="$gettext('Edit in this language')"
                    :disabled="!chosen"
                />
            </div>
        </form>
    </Dialog>
</template>

<style scoped>
.add-language-form {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    inline-size: 40rem;
    max-inline-size: 100%;
    font-size: 1.3rem;
}

.add-language-form .muted {
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.add-language-form .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.8rem;
}
</style>
