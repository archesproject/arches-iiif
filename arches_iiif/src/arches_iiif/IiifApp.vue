<script setup lang="ts">
import ConfirmDialog from "openvue/confirmdialog";
import Toast from "openvue/toast";

import AppBar from "@/arches_iiif/components/AppBar.vue";

import { providePendingUploads } from "@/arches_iiif/composables/use-pending-uploads.ts";
import { provideServicesChanged } from "@/arches_iiif/composables/use-services-changed.ts";

provideServicesChanged();
providePendingUploads();
</script>

<template>
    <div class="iiif-app">
        <AppBar />
        <div class="app-body">
            <router-view />
        </div>
        <ConfirmDialog />
        <Toast />
    </div>
</template>

<style scoped>
/* Arches gives a plugin a fixed area and clips what overflows it, so the app
   fills that area and scrolls inside it: the app bar stays, and the page
   below it scrolls. The service page scrolls its tabs instead. */
.iiif-app {
    display: flex;
    flex-direction: column;
    block-size: 100%;
}

.iiif-app .app-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-block-size: 0;
    overflow-y: auto;
}
</style>
