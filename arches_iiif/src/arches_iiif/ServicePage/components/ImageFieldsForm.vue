<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import InputText from "openvue/inputtext";
import Select from "openvue/select";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";
import PanelField from "@/arches_iiif/ServicePage/components/PanelField.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { useRightsOptions } from "@/arches_iiif/composables/use-rights-options.ts";
import { languageName } from "@/arches_iiif/utils/language-map.ts";
import {
    isValidDate,
    navDateFromText,
} from "@/arches_iiif/ServicePage/image-drafts.ts";

import type { PageMode } from "@/arches_iiif/ServicePage/page-modes.ts";
import type {
    ImageDraft,
    OtherField,
} from "@/arches_iiif/ServicePage/types.ts";

const TEXT_FIELDS = ["label", "summary", "date"] as const;
// IIIF's key for text in no particular language.
const NO_LANGUAGE = "none";
// The Select's value for an ordinary page, which has no page mode: the
// Select treats an empty value as none chosen.
const NORMAL_PAGE = "page";

type TextField = (typeof TEXT_FIELDS)[number];

interface PageModeOption {
    value: PageMode | typeof NORMAL_PAGE;
    label: string;
}

const PROPERTIES: Record<TextField, string> = {
    label: "label",
    summary: "summary",
    date: "navDate",
};

// The fields of an image: for one image with help, the manifest property
// each fills and a "missing" tag; for bulk edit with each placeholder
// saying what the selected images hold now.
const props = withDefaults(
    defineProps<{
        idPrefix: string;
        otherFields: OtherField[];
        // Bulk edit: what each field holds now. Blank fields are left alone.
        placeholders?: ImageDraft | null;
        // For one image: the language each text field edits, by field key
        // ("label", "summary" or an Other field's id).
        languages?: Record<string, string> | null;
        // For one image in a paged service: how it shows in a two-page
        // view.
        showsPageMode?: boolean;
        // The fields come from a partner's manifest and can't be changed.
        readOnly?: boolean;
    }>(),
    {
        placeholders: null,
        languages: null,
        showsPageMode: false,
        readOnly: false,
    },
);

const draft = defineModel<ImageDraft>("draft", { required: true });

const { $gettext, interpolate, current } = useGettext();
const laterFeatures = useLaterFeatures();
const rightsOptions = useRightsOptions();

const isBulk = computed((): boolean => props.placeholders !== null);

const textLabels = computed((): Record<TextField, string> => ({
    label: $gettext("Label"),
    summary: $gettext("Summary"),
    date: $gettext("Date"),
}));

const helpTexts = computed((): Record<TextField, string> => ({
    label: $gettext(
        "The name viewers show wherever this image is listed. Short, plain text.",
    ),
    summary: $gettext("A sentence or two for the viewer's information panel."),
    date: "",
}));

const pageModeOptions = computed((): PageModeOption[] => [
    { value: NORMAL_PAGE, label: $gettext("Normal page") },
    { value: "non-paged", label: $gettext("Show on its own (non-paged)") },
    {
        value: "facing-pages",
        label: $gettext("Already a two-page image (facing-pages)"),
    },
]);

const dateError = computed((): string =>
    isValidDate(draft.value.date)
        ? ""
        : $gettext(
              "Use a year, a year and month, or a full date, such as 1921, 1921-03 or 1921-03-15.",
          ),
);

const dateHint = computed((): string => {
    const navDate = isBulk.value ? null : navDateFromText(draft.value.date);
    return navDate
        ? interpolate($gettext("navDate %{date}"), { date: navDate })
        : "";
});

const shownRightsOptions = computed(() =>
    rightsOptions(draft.value.rights).filter(
        (option) => !isBulk.value || option.value !== "",
    ),
);

// Bulk edit names the rights statement the images share, if it can.
const rightsPlaceholder = computed((): string => {
    if (!props.placeholders) {
        return "";
    }
    const shared = props.placeholders.rights;
    const labels = new Map(
        rightsOptions("").map((option) => [option.value, option.label]),
    );
    return labels.get(shared) ?? shared;
});

function languageCode(key: string): string {
    const language = props.languages?.[key];
    if (!language) {
        return "";
    }
    return language === NO_LANGUAGE ? "—" : language.toUpperCase();
}

function languageTitle(key: string): string {
    const language = props.languages?.[key];
    if (!language) {
        return "";
    }
    if (language === NO_LANGUAGE) {
        return $gettext(
            "Editing the value that has no language, such as a number or code.",
        );
    }
    return interpolate(
        $gettext(
            "Editing the %{language} value. Switch languages with the language menu at the top of Arches.",
        ),
        { language: languageName(language, current) },
    );
}

function controlId(name: string): string {
    return `${props.idPrefix}-${name}`;
}

function setText(field: TextField, text: string | undefined): void {
    draft.value = { ...draft.value, [field]: text ?? "" };
}

function setRights(rights: string | null): void {
    draft.value = { ...draft.value, rights: rights ?? "" };
}

function setOther(fieldId: string, text: string | undefined): void {
    draft.value = {
        ...draft.value,
        fields: { ...draft.value.fields, [fieldId]: text ?? "" },
    };
}

function setPageMode(mode: PageModeOption["value"]): void {
    draft.value = {
        ...draft.value,
        pageMode: mode === NORMAL_PAGE ? "" : mode,
    };
}

function isMissing(text: string): boolean {
    return !isBulk.value && text.trim() === "";
}
</script>

<template>
    <div class="image-fields-form">
        <PanelField
            v-for="field in TEXT_FIELDS"
            :key="field"
            :label="textLabels[field]"
            :control-id="controlId(field)"
            :property="isBulk ? '' : PROPERTIES[field]"
            :help="isBulk ? '' : helpTexts[field]"
            :hint="field === 'date' ? dateHint : ''"
            :error="field === 'date' ? dateError : ''"
            :missing="isMissing(draft[field])"
            :language="languageCode(field)"
            :language-title="languageTitle(field)"
        >
            <template
                v-if="field === 'summary' && !isBulk"
                #tools
            >
                <LaterFeature :message="laterFeatures.summaryFormatting">
                    <span
                        class="formatting"
                        role="group"
                        :aria-label="$gettext('Formatting')"
                    >
                        <button
                            class="bold"
                            type="button"
                            :disabled="true"
                            :aria-label="$gettext('Bold')"
                        >
                            <span aria-hidden="true">B</span>
                        </button>
                        <button
                            class="italic"
                            type="button"
                            :disabled="true"
                            :aria-label="$gettext('Italic')"
                        >
                            <span aria-hidden="true">I</span>
                        </button>
                        <button
                            class="link-format"
                            type="button"
                            :disabled="true"
                            :aria-label="$gettext('Link')"
                        >
                            <span aria-hidden="true">a</span>
                        </button>
                    </span>
                </LaterFeature>
            </template>
            <InputText
                :id="controlId(field)"
                :class="{ empty: isMissing(draft[field]) }"
                :model-value="draft[field]"
                :placeholder="
                    placeholders ? placeholders[field] : $gettext('Not set')
                "
                :invalid="field === 'date' && dateError !== ''"
                :readonly="props.readOnly"
                :aria-describedby="
                    field === 'date' && dateError
                        ? `${controlId(field)}-error`
                        : undefined
                "
                @update:model-value="setText(field, $event)"
            />
        </PanelField>

        <PanelField
            :label="$gettext('Rights')"
            :control-id="controlId('rights')"
            :property="isBulk ? '' : 'rights'"
            :hint="isBulk ? '' : draft.rights"
            :missing="isMissing(draft.rights)"
        >
            <Select
                :class="{ empty: isMissing(draft.rights) }"
                :label-id="controlId('rights')"
                :aria-labelledby="`${controlId('rights')}-label`"
                option-label="label"
                option-value="value"
                :options="shownRightsOptions"
                :model-value="isBulk && !draft.rights ? null : draft.rights"
                :placeholder="rightsPlaceholder"
                :disabled="props.readOnly"
                @update:model-value="setRights($event)"
            />
        </PanelField>

        <div
            v-if="otherFields.length > 0 && !isBulk"
            class="other-heading"
        >
            <strong>{{ $gettext("Other fields") }}</strong>
            <span>{{
                $gettext("IIIF metadata · set up on the Details tab")
            }}</span>
        </div>
        <PanelField
            v-for="field in otherFields"
            :key="field.id"
            :label="field.label"
            :control-id="controlId(field.id)"
            :property="isBulk ? '' : 'metadata'"
            :missing="isMissing(draft.fields[field.id] ?? '')"
            :language="languageCode(field.id)"
            :language-title="languageTitle(field.id)"
        >
            <InputText
                :id="controlId(field.id)"
                :class="{ empty: isMissing(draft.fields[field.id] ?? '') }"
                :model-value="draft.fields[field.id] ?? ''"
                :placeholder="
                    placeholders
                        ? placeholders.fields[field.id]
                        : $gettext('Not set')
                "
                :readonly="props.readOnly"
                @update:model-value="setOther(field.id, $event)"
            />
        </PanelField>

        <PanelField
            v-if="props.showsPageMode"
            class="page-mode"
            :label="$gettext('In the two-page view')"
            :control-id="controlId('page-mode')"
            property="behavior"
        >
            <Select
                :label-id="controlId('page-mode')"
                :aria-labelledby="`${controlId('page-mode')}-label`"
                option-label="label"
                option-value="value"
                :options="pageModeOptions"
                :model-value="draft.pageMode || NORMAL_PAGE"
                :disabled="props.readOnly"
                @update:model-value="setPageMode($event)"
            />
        </PanelField>
    </div>
</template>

<style scoped>
.image-fields-form {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
}

.image-fields-form .empty {
    border-color: var(--iiif-tag-warn-color);
}

.image-fields-form .formatting {
    display: inline-flex;
    gap: 0.2rem;
    margin-inline-start: 0.4rem;
}

.image-fields-form .formatting button {
    inline-size: 2.2rem;
    block-size: 2rem;
    padding: 0;
    border: 0;
    border-radius: 0.2rem;
    background: transparent;
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
}

.image-fields-form .formatting .bold {
    font-weight: 700;
}

.image-fields-form .formatting .italic {
    font-style: italic;
}

.image-fields-form .formatting .link-format {
    text-decoration: underline;
}

.image-fields-form .other-heading {
    display: flex;
    align-items: baseline;
    gap: 0.8rem;
    padding-block-start: 1rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
}

.image-fields-form .other-heading strong {
    flex: 1;
    white-space: nowrap;
}

.image-fields-form .other-heading span {
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
}
</style>
