<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import PublishStatus from "@/arches_iiif/components/PublishStatus.vue";

const PUBLISH_REQUESTED_EVENT = "publish-requested" as const;

// Whether the service is published and up to date, whether the checks let
// it be published, and the Publish button.
const props = defineProps<{
    // The live version; null if the service has never been published.
    publishedVersion: number | null;
    // How many kinds of change wait to be published; null if not known.
    changeCount: number | null;
    problemCount: number;
    warningCount: number;
    isChecking: boolean;
    isPublishing: boolean;
}>();

const emit = defineEmits<{
    (event: typeof PUBLISH_REQUESTED_EVENT): void;
}>();

const { $gettext, $ngettext, interpolate } = useGettext();

const isPublished = computed((): boolean => props.publishedVersion !== null);
const hasChanges = computed(
    (): boolean => props.changeCount !== null && props.changeCount > 0,
);
const isUpToDate = computed(
    (): boolean => isPublished.value && props.changeCount === 0,
);

const title = computed((): string => {
    if (!isPublished.value) {
        return $gettext("Not published yet");
    }
    if (hasChanges.value) {
        return $gettext("Published, with changes waiting");
    }
    return isUpToDate.value
        ? $gettext("Published and up to date")
        : $gettext("Published");
});

const explanation = computed((): string => {
    const number = props.publishedVersion;
    if (number === null) {
        return $gettext(
            "Nobody outside this editor can see the manifest until you publish it.",
        );
    }
    if (hasChanges.value) {
        return interpolate(
            $ngettext(
                "%{count} change since version %{number}. Viewers and linked resources still see version %{number}.",
                "%{count} changes since version %{number}. Viewers and linked resources still see version %{number}.",
                props.changeCount as number,
            ),
            { count: props.changeCount as number, number },
        );
    }
    return isUpToDate.value
        ? $gettext("Viewers and linked resources see the latest version.")
        : interpolate(
              $gettext(
                  "Viewers and linked resources see version %{number}. Edits you save reach them when you publish again.",
              ),
              { number },
          );
});

const readiness = computed((): { text: string; level: string } => {
    if (props.isChecking) {
        return { text: $gettext("Checking…"), level: "checking" };
    }
    if (props.problemCount > 0) {
        return {
            text: interpolate(
                $ngettext(
                    "%{count} problem to fix first",
                    "%{count} problems to fix first",
                    props.problemCount,
                ),
                { count: props.problemCount },
            ),
            level: "problem",
        };
    }
    if (props.warningCount > 0) {
        return {
            text: interpolate(
                $ngettext(
                    "Ready, with %{count} warning",
                    "Ready, with %{count} warnings",
                    props.warningCount,
                ),
                { count: props.warningCount },
            ),
            level: "warning",
        };
    }
    return { text: $gettext("Ready, all checks passed"), level: "ready" };
});

// Why Publish is disabled, other than while publishing.
const blockedReason = computed((): string => {
    if (props.problemCount > 0) {
        return $gettext("Fix the problems in the checks before publishing.");
    }
    return isUpToDate.value
        ? interpolate(
              $gettext("Nothing has changed since version %{number}."),
              { number: props.publishedVersion as number },
          )
        : "";
});

const publishLabel = computed((): string =>
    props.publishedVersion === null
        ? $gettext("Publish")
        : interpolate($gettext("Publish version %{number}"), {
              number: props.publishedVersion + 1,
          }),
);
</script>

<template>
    <section
        class="publish-status-card"
        :class="{ published: isPublished, waiting: hasChanges }"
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
            class="readiness"
            :class="readiness.level"
        >
            {{ readiness.text }}
        </span>
        <span :title="blockedReason">
            <Button
                :label="publishLabel"
                :loading="props.isPublishing"
                :disabled="props.isPublishing || blockedReason !== ''"
                @click="emit(PUBLISH_REQUESTED_EVENT)"
            />
        </span>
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

.publish-status-card.waiting {
    border-inline-start-color: var(--iiif-tag-warn-color);
}

.publish-status-card .readiness {
    font-size: 1.2rem;
    font-weight: 600;
}

.publish-status-card .readiness.checking {
    color: var(--p-text-muted-color);
}

.publish-status-card .readiness.problem {
    color: var(--p-message-error-color);
}

.publish-status-card .readiness.warning {
    color: var(--iiif-tag-warn-color);
}

.publish-status-card .readiness.ready {
    color: var(--iiif-live-color);
}
</style>
