<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Dialog from "openvue/dialog";

import PartnerServiceForm from "@/arches_iiif/components/PartnerServiceForm.vue";

// The partner form in a dialog, for pages without room for it. The dialog
// renders its content only while open, so each opening starts afresh.
const visible = defineModel<boolean>("visible", { required: true });

const { $gettext } = useGettext();
</script>

<template>
    <Dialog
        v-model:visible="visible"
        class="partner-service-dialog"
        :modal="true"
        :header="$gettext('Add a partner’s IIIF service')"
    >
        <PartnerServiceForm
            class="dialog-form"
            @cancelled="visible = false"
            @added="visible = false"
        />
    </Dialog>
</template>

<style scoped>
.dialog-form {
    inline-size: 65.3rem;
    max-inline-size: 100%;
}
</style>
