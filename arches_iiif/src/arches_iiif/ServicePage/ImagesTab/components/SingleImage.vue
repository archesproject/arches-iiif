<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";

// The Images tab of a service with one image (or none): the image, and a
// place to add more. There is nothing to search, select or reorder.
const props = defineProps<{
    // Null when the service has no images yet.
    name: string | null;
    details: string;
    thumbnailUrl: string | null;
}>();

const { $gettext } = useGettext();
const laterFeatures = useLaterFeatures();
</script>

<template>
    <div class="single-image">
        <figure
            v-if="props.name !== null"
            class="card"
        >
            <span class="picture">
                <img
                    v-if="props.thumbnailUrl"
                    :src="props.thumbnailUrl"
                    alt=""
                />
            </span>
            <figcaption>
                <strong>{{ props.name }}</strong>
                <span class="details">{{ props.details }}</span>
            </figcaption>
        </figure>
        <div class="add-area">
            <strong>
                {{
                    props.name === null
                        ? $gettext("Add images")
                        : $gettext("Add more images")
                }}
            </strong>
            <span class="hint">
                {{
                    $gettext(
                        "Drop files here or browse. With two or more images you can reorder them.",
                    )
                }}
            </span>
            <LaterFeature :message="laterFeatures.upload">
                <Button
                    size="small"
                    variant="outlined"
                    :label="$gettext('Browse files')"
                    :disabled="true"
                />
            </LaterFeature>
        </div>
    </div>
</template>

<style scoped>
.single-image {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 2rem;
}

.single-image .card {
    inline-size: 30rem;
    margin: 0;
    overflow: hidden;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.single-image .picture {
    position: relative;
    display: block;
    aspect-ratio: 4 / 3;
    background: var(--p-content-hover-background);
}

.single-image .picture img {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    object-fit: contain;
}

.single-image figcaption {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    padding: 1rem 1.2rem;
}

.single-image .details,
.single-image .hint {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.single-image .add-area {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.8rem;
    inline-size: 30rem;
    aspect-ratio: 4 / 3;
    padding: 1.6rem;
    border: 0.2rem dashed var(--p-form-field-border-color);
    border-radius: 0.4rem;
    text-align: center;
}

.single-image .add-area .p-button {
    min-block-size: 3rem;
}
</style>
