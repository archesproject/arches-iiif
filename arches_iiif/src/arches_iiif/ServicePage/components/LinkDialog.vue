<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Dialog from "openvue/dialog";
import InputText from "openvue/inputtext";

import PanelField from "@/arches_iiif/ServicePage/components/PanelField.vue";

import { isLinkAddress } from "@/arches_iiif/utils/summary-html.ts";

const APPLIED_EVENT = "applied" as const;
const TEXT_ID = "summary-link-text";
const ADDRESS_ID = "summary-link-address";

export interface LinkAppliedEvent {
    address: string;
    text: string;
}

// Asks for a link's address and text, for the summary's link tool.
const props = defineProps<{
    // The text selected in the summary, which the link will show.
    selectedText: string;
}>();

const emit = defineEmits<{
    (event: typeof APPLIED_EVENT, payload: LinkAppliedEvent): void;
}>();

const visible = defineModel<boolean>("visible", { required: true });

const { $gettext } = useGettext();

const linkText = ref("");
const address = ref("");

const addressError = computed((): string =>
    address.value.trim() && !isLinkAddress(address.value.trim())
        ? $gettext("Use an address starting with http://, https:// or mailto:.")
        : "",
);

const canApply = computed(
    (): boolean => address.value.trim() !== "" && addressError.value === "",
);

// Each opening starts from the selected text and no address.
watch(visible, (isVisible) => {
    if (isVisible) {
        linkText.value = props.selectedText;
        address.value = "";
    }
});

function apply(): void {
    emit(APPLIED_EVENT, {
        address: address.value.trim(),
        text: linkText.value,
    });
    visible.value = false;
}
</script>

<template>
    <Dialog
        v-model:visible="visible"
        class="link-dialog"
        :modal="true"
        :header="$gettext('Link')"
    >
        <form
            class="link-form"
            @submit.prevent="canApply && apply()"
        >
            <PanelField
                :label="$gettext('Text')"
                :control-id="TEXT_ID"
                :help="
                    $gettext('What the link shows. Blank shows the address.')
                "
            >
                <InputText
                    :id="TEXT_ID"
                    v-model="linkText"
                />
            </PanelField>
            <PanelField
                property="href"
                :label="$gettext('Address')"
                :control-id="ADDRESS_ID"
                :error="addressError"
            >
                <InputText
                    :id="ADDRESS_ID"
                    v-model="address"
                    type="url"
                    :placeholder="$gettext('https://museum.example.org')"
                    :invalid="addressError !== ''"
                    :aria-describedby="
                        addressError ? `${ADDRESS_ID}-error` : undefined
                    "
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
                    :label="$gettext('Add link')"
                    :disabled="!canApply"
                />
            </div>
        </form>
    </Dialog>
</template>

<style scoped>
.link-form {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    inline-size: 44rem;
    max-inline-size: 100%;
    font-size: 1.3rem;
}

.link-form .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.8rem;
}
</style>
