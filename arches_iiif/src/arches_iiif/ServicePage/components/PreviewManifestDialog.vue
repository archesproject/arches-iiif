<script setup lang="ts">
import { ref, watchEffect } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Dialog from "openvue/dialog";
import Message from "openvue/message";
import Skeleton from "openvue/skeleton";

import ManifestJson from "@/arches_iiif/ServicePage/components/ManifestJson.vue";

import { fetchManifestPreview } from "@/arches_iiif/api.ts";

import type { ManifestPreview } from "@/arches_iiif/types.ts";

// The manifests publishing now would make, from what is saved. Loaded each
// time it opens, so it follows the latest saves.
const props = defineProps<{
    serviceId: string;
    // The Details tab has changes not saved yet, which the preview leaves
    // out.
    hasUnsavedChanges: boolean;
}>();

const visible = defineModel<boolean>("visible", { required: true });

const { $gettext } = useGettext();

const preview = ref<ManifestPreview | null>(null);
const error = ref<string | null>(null);
// Counts loads, so each preview starts on version 3.
const loadCount = ref(0);

watchEffect(() => {
    if (visible.value) {
        void load(props.serviceId);
    }
});

async function load(serviceId: string): Promise<void> {
    loadCount.value += 1;
    preview.value = null;
    error.value = null;
    try {
        preview.value = await fetchManifestPreview(serviceId);
    } catch (caught) {
        error.value = (caught as Error).message;
    }
}
</script>

<template>
    <Dialog
        v-model:visible="visible"
        class="preview-manifest-dialog"
        :modal="true"
        :header="$gettext('Preview manifest')"
    >
        <div class="preview-view">
            <p class="muted">
                {{
                    $gettext(
                        "The manifest as publishing now would make it, from what is saved. It isn’t published, so viewers can’t open it yet.",
                    )
                }}
            </p>
            <Message
                v-if="props.hasUnsavedChanges"
                severity="warn"
            >
                {{
                    $gettext(
                        "Changes not saved yet aren’t in it. Save them to see them here.",
                    )
                }}
            </Message>
            <Message
                v-if="error"
                severity="error"
            >
                {{ error }}
            </Message>
            <ManifestJson
                v-else-if="preview"
                :key="loadCount"
                :manifest-v3="preview.manifest_v3"
                :manifest-v2="preview.manifest_v2"
            />
            <Skeleton
                v-else
                height="12rem"
            />
            <div class="actions">
                <Button
                    variant="outlined"
                    :label="$gettext('Close')"
                    @click="visible = false"
                />
            </div>
        </div>
    </Dialog>
</template>

<style scoped>
.preview-view {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
    inline-size: 64rem;
    max-inline-size: 100%;
    font-size: 1.3rem;
}

.preview-view .muted {
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.preview-view .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.8rem;
}
</style>
