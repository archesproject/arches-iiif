<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Tag from "openvue/tag";

// A service's publishing status: a draft, or the version viewers see, and
// whether edits saved since then wait to be published.
const props = withDefaults(
    defineProps<{
        // The live version; null if the service has never been published.
        publishedVersion: number | null;
        // Whether edits have been saved since the live version.
        hasChanges?: boolean;
    }>(),
    { hasChanges: false },
);

const { $gettext, interpolate } = useGettext();

const label = computed((): string =>
    props.publishedVersion === null
        ? $gettext("Draft")
        : interpolate($gettext("Version %{number} live"), {
              number: props.publishedVersion,
          }),
);

// A draft is all unpublished, so only a published service says so.
const showsChanges = computed(
    (): boolean => props.publishedVersion !== null && props.hasChanges,
);

const changesTitle = computed((): string =>
    interpolate(
        $gettext(
            "Edits saved since version %{number} reach viewers when you publish again.",
        ),
        { number: props.publishedVersion as number },
    ),
);
</script>

<template>
    <span class="publish-status">
        <Tag
            class="status"
            :class="{ live: props.publishedVersion !== null }"
            severity="secondary"
            :value="label"
        />
        <Tag
            v-if="showsChanges"
            class="changes"
            severity="warn"
            icon="pi pi-pencil"
            :title="changesTitle"
            :value="$gettext('Unpublished changes')"
        />
    </span>
</template>

<style scoped>
.publish-status {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
}

.publish-status .status.live {
    background: var(--iiif-live-background);
    color: var(--iiif-live-color);
}

.publish-status .changes {
    background: var(--iiif-tag-warn-background);
    color: var(--iiif-tag-warn-color);
}
</style>
