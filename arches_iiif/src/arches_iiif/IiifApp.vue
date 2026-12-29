<script setup lang="ts">
import ConfirmDialog from "openvue/confirmdialog";
import Toast from "openvue/toast";

import AppBar from "@/arches_iiif/components/AppBar.vue";

import { provideServicesChanged } from "@/arches_iiif/composables/use-services-changed.ts";

provideServicesChanged();
</script>

<template>
    <div class="iiif-app">
        <AppBar />
        <router-view />
        <ConfirmDialog />
        <Toast />
    </div>
</template>

<style scoped>
.iiif-app {
    display: flex;
    flex-direction: column;
    min-block-size: 100%;
}
</style>
