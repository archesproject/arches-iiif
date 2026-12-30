<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import PublishStatus from "@/arches_iiif/components/PublishStatus.vue";

const PUBLISH_REQUESTED_EVENT = "publish-requested" as const;

// Whether the service is published, and the Publish button.
const props = defineProps<{
    // The live version; null if the service has never been published.
    publishedVersion: number | null;
    imageCount: number;
    isPublishing: boolean;
}>();

const emit = defineEmits<{
    (event: typeof PUBLISH_REQUESTED_EVENT): void;
}>();

const { $gettext, interpolate } = useGettext();

const isPublished = computed((): boolean => props.publishedVersion !== null);

const title = computed((): string =>
    isPublished.value ? $gettext("Published") : $gettext("Not published yet"),
);

const explanation = computed((): string =>
    props.publishedVersion === null
        ? $gettext(
              "Nobody outside this editor can see the manifest until you publish it.",
          )
        : interpolate(
              $gettext(
                  "Viewers and linked resources see version %{number}. Edits you save reach them when you publish again.",
              ),
              { number: props.publishedVersion },
          ),
);

const publishLabel = computed((): string =>
    props.publishedVersion === null
        ? $gettext("Publish")
        : interpolate($gettext("Publish version %{number}"), {
              number: props.publishedVersion + 1,
          }),
);

const hasImages = computed((): boolean => props.imageCount > 0);
</script>

<template>
    <section
        class="publish-status-card"
        :class="{ published: isPublished }"
        :aria-label="$gettext('Publishing status')"
    >
        <div class="text">
            <div class="title-row">
                <h2>{{ title }}</h2>
                <PublishStatus :published-version="props.publishedVersion" />
            </div>
            <span class="muted">{{ explanation }}</span>
        </div>
        <span
            v-if="!hasImages"
            class="needs-images"
        >
            {{ $gettext("Add images before publishing.") }}
        </span>
        <Button
            :label="publishLabel"
            :loading="props.isPublishing"
            :disabled="!hasImages || props.isPublishing"
            @click="emit(PUBLISH_REQUESTED_EVENT)"
        />
    </section>
</template>

<style scoped>
.publish-status-card {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.6rem;
    padding: 1.6rem 2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-inline-start: 0.4rem solid var(--p-form-field-border-color);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.publish-status-card.published {
    border-inline-start-color: var(--iiif-live-color);
}

.publish-status-card .text {
    display: flex;
    flex: 1 1 32rem;
    flex-direction: column;
    gap: 0.4rem;
}

.publish-status-card .title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem;
}

.publish-status-card h2 {
    font-size: 1.6rem;
}

.publish-status-card .muted {
    color: var(--p-text-muted-color);
}

.publish-status-card .needs-images {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    font-weight: 600;
}
</style>
