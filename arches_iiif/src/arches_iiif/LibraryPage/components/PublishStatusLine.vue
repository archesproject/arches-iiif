<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import PublishChangesButton from "@/arches_iiif/components/PublishChangesButton.vue";

import { formatShortDate } from "@/arches_iiif/utils/dates.ts";

const SEPARATOR = " · ";

// A service's publishing state in the library, as one line: a draft, its
// live version, or the partner's manifest it follows. When edits wait to be
// published, a button under it (or beside it, in a row) opens the Publish tab.
const props = defineProps<{
    serviceId: string;
    // The live version; null for a draft.
    publishedVersion: number | null;
    publishedAt: string | null;
    hasChanges: boolean;
    isLinked: boolean;
    // On a card, the button takes its own line at full width.
    stacked: boolean;
}>();

const { $gettext, interpolate, current } = useGettext();

type LineState = "linked" | "draft" | "waiting" | "current";

const state = computed((): LineState => {
    if (props.isLinked) {
        return "linked";
    }
    if (props.publishedVersion === null) {
        return "draft";
    }
    return props.hasChanges ? "waiting" : "current";
});

const versionText = computed((): string =>
    props.publishedVersion === null
        ? $gettext("Draft")
        : interpolate($gettext("Version %{number}"), {
              number: props.publishedVersion,
          }),
);

const detailText = computed((): string => {
    if (state.value === "draft") {
        return $gettext("not published yet");
    }
    if (state.value === "waiting") {
        return $gettext("edits waiting");
    }
    if (props.publishedAt === null) {
        return $gettext("published");
    }
    return interpolate($gettext("published %{date}"), {
        date: formatShortDate(props.publishedAt, current, {
            today: $gettext("today"),
            yesterday: $gettext("yesterday"),
        }),
    });
});
</script>

<template>
    <div
        class="publish-status-line"
        :class="[state, { stacked: props.stacked }]"
    >
        <span
            v-if="state === 'linked'"
            class="state"
        >
            <i
                class="pi pi-link marker"
                aria-hidden="true"
            />
            <span>{{ $gettext("Follows the partner’s manifest") }}</span>
        </span>
        <span
            v-else
            class="state"
        >
            <i
                v-if="state === 'current'"
                class="pi pi-check marker"
                aria-hidden="true"
            />
            <span
                v-else
                class="marker dot"
                aria-hidden="true"
            />
            <span class="words">
                <strong class="version">{{ versionText }}</strong>
                <span class="separator">{{ SEPARATOR }}</span>
                <span class="detail">{{ detailText }}</span>
            </span>
        </span>
        <PublishChangesButton
            v-if="state === 'waiting'"
            :service-id="props.serviceId"
            :published-version="props.publishedVersion as number"
        />
    </div>
</template>

<style scoped>
.publish-status-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.8rem;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.publish-status-line.stacked {
    flex-direction: column;
    align-items: stretch;
}

.publish-status-line .state {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
    min-inline-size: 0;
}

.publish-status-line .state .marker {
    flex: none;
    font-size: 1.2rem;
}

.publish-status-line .state .dot {
    inline-size: 0.8rem;
    block-size: 0.8rem;
    border-radius: 50%;
}

.publish-status-line .state .separator {
    white-space: pre;
}

.publish-status-line .state .version {
    font-weight: 600;
}

.publish-status-line.waiting .state .version {
    color: var(--p-text-color);
}

.publish-status-line.waiting .state .dot {
    background: var(--iiif-tag-warn-color);
}

.publish-status-line.waiting .state .detail {
    color: var(--iiif-tag-warn-color);
}

.publish-status-line.current .state .marker,
.publish-status-line.current .state .version {
    color: var(--iiif-live-color);
}

.publish-status-line.current .state .marker {
    font-weight: 700;
}

.publish-status-line.draft .state .dot {
    border: 0.15rem solid var(--p-text-muted-color);
}

.publish-status-line.draft .state .version {
    color: var(--p-text-color);
}
</style>
