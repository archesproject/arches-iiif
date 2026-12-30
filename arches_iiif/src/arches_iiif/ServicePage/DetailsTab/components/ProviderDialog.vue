<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Dialog from "openvue/dialog";
import InputText from "openvue/inputtext";

import PanelField from "@/arches_iiif/ServicePage/components/PanelField.vue";

import { isWebAddress } from "@/arches_iiif/ServicePage/DetailsTab/provider.ts";

import type { ProviderText } from "@/arches_iiif/ServicePage/DetailsTab/provider.ts";

const APPLIED_EVENT = "applied" as const;
const CLEARED_EVENT = "cleared" as const;
const NAME_ID = "provider-name";
const HOMEPAGE_ID = "provider-homepage";

// Sets who provides the service's images, by name and homepage. The change
// joins the Details draft, which the header's Save saves.
const props = defineProps<{
    // What the card shows now: the service's own provider or the site's.
    name: string;
    homepage: string;
    // The service has its own provider, which can be cleared.
    hasOwn: boolean;
    // There is a site default to fall back on.
    hasSiteDefault: boolean;
}>();

const emit = defineEmits<{
    (event: typeof APPLIED_EVENT, payload: ProviderText): void;
    (event: typeof CLEARED_EVENT): void;
}>();

const visible = defineModel<boolean>("visible", { required: true });

const { $gettext } = useGettext();

const nameText = ref("");
const homepageText = ref("");

const homepageError = computed((): string =>
    homepageText.value.trim() && !isWebAddress(homepageText.value.trim())
        ? $gettext(
              "Use a web address starting with http:// or https://, or leave it blank.",
          )
        : "",
);

const canApply = computed(
    (): boolean => nameText.value.trim() !== "" && homepageError.value === "",
);

const clearLabel = computed((): string =>
    props.hasSiteDefault
        ? $gettext("Use the site default")
        : $gettext("Remove the provider"),
);

// Each opening starts from what the card shows.
watch(visible, (isVisible) => {
    if (isVisible) {
        nameText.value = props.name;
        homepageText.value = props.homepage;
    }
});

function apply(): void {
    emit(APPLIED_EVENT, {
        name: nameText.value.trim(),
        homepage: homepageText.value.trim(),
    });
    visible.value = false;
}

function clear(): void {
    emit(CLEARED_EVENT);
    visible.value = false;
}
</script>

<template>
    <Dialog
        v-model:visible="visible"
        class="provider-dialog"
        :modal="true"
        :header="$gettext('Provider')"
    >
        <form
            class="provider-form"
            @submit.prevent="canApply && apply()"
        >
            <p class="muted">
                {{
                    $gettext(
                        "Viewers show who provides the images, with a link to their homepage. The change is saved with Save.",
                    )
                }}
            </p>
            <PanelField
                property="label"
                :label="$gettext('Name')"
                :control-id="NAME_ID"
            >
                <InputText
                    :id="NAME_ID"
                    v-model="nameText"
                    :placeholder="$gettext('Example Museum')"
                />
            </PanelField>
            <PanelField
                property="homepage"
                :label="$gettext('Homepage')"
                :control-id="HOMEPAGE_ID"
                :error="homepageError"
            >
                <InputText
                    :id="HOMEPAGE_ID"
                    v-model="homepageText"
                    type="url"
                    :placeholder="$gettext('https://museum.example.org')"
                    :invalid="homepageError !== ''"
                    :aria-describedby="
                        homepageError ? `${HOMEPAGE_ID}-error` : undefined
                    "
                />
            </PanelField>
            <div class="actions">
                <Button
                    v-if="props.hasOwn"
                    class="clear"
                    variant="text"
                    :label="clearLabel"
                    @click="clear"
                />
                <span class="spacer" />
                <Button
                    variant="outlined"
                    :label="$gettext('Cancel')"
                    @click="visible = false"
                />
                <Button
                    type="submit"
                    :label="$gettext('Apply')"
                    :disabled="!canApply"
                />
            </div>
        </form>
    </Dialog>
</template>

<style scoped>
.provider-form {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    inline-size: 48rem;
    max-inline-size: 100%;
    font-size: 1.3rem;
}

.provider-form .muted {
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.provider-form .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem;
}

.provider-form .actions .spacer {
    flex: 1;
}
</style>
