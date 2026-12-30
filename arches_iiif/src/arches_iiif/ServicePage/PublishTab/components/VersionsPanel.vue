<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Checkbox from "openvue/checkbox";
import Skeleton from "openvue/skeleton";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { formatShortDate, formatTime } from "@/arches_iiif/utils/dates.ts";

import type { PublishedVersion } from "@/arches_iiif/types.ts";

interface VersionRow {
    id: string;
    title: string;
    isLive: boolean;
    // When, and who published it.
    detail: string;
    note: string;
}

const FEED_CHECKBOX_ID = "publish-change-feed";

// The service's published versions, newest (live) first, and the change
// feed.
const props = defineProps<{
    versions: PublishedVersion[];
    isLoading: boolean;
}>();

const { $gettext, interpolate, current } = useGettext();
const laterFeatures = useLaterFeatures();

const rows = computed((): VersionRow[] =>
    props.versions.map((version, index) => {
        const when = interpolate($gettext("%{date}, %{time}"), {
            date: formatShortDate(version.published_at, current, {
                today: $gettext("Today"),
                yesterday: $gettext("Yesterday"),
            }),
            time: formatTime(version.published_at, current),
        });
        return {
            id: version.id,
            title: interpolate($gettext("Version %{number}"), {
                number: version.number,
            }),
            isLive: index === 0,
            detail: version.published_by
                ? interpolate($gettext("%{when} · %{name}"), {
                      when,
                      name: version.published_by,
                  })
                : when,
            note: version.note,
        };
    }),
);
</script>

<template>
    <div class="versions-panel">
        <h2 class="divided">{{ $gettext("Versions") }}</h2>
        <Skeleton
            v-if="props.isLoading"
            height="4rem"
        />
        <span
            v-else-if="rows.length === 0"
            class="muted"
        >
            {{ $gettext("Each publish keeps a version you can go back to.") }}
        </span>
        <ol
            v-else
            class="version-list"
        >
            <li
                v-for="row in rows"
                :key="row.id"
                class="version"
            >
                <span class="version-text">
                    <strong>
                        <span>{{ row.title }}</span>
                        <span
                            v-if="row.isLive"
                            class="live"
                        >
                            {{ $gettext("· live") }}
                        </span>
                    </strong>
                    <span class="muted">{{ row.detail }}</span>
                    <span
                        v-if="row.note"
                        class="version-note"
                    >
                        {{ row.note }}
                    </span>
                </span>
                <LaterFeature :message="laterFeatures.versionHistory">
                    <Button
                        size="small"
                        variant="link"
                        :label="$gettext('View')"
                        :disabled="true"
                    />
                    <Button
                        v-if="!row.isLive"
                        size="small"
                        variant="link"
                        :label="$gettext('Restore')"
                        :disabled="true"
                    />
                </LaterFeature>
            </li>
        </ol>

        <h2 class="divided">{{ $gettext("Change feed") }}</h2>
        <LaterFeature :message="laterFeatures.changeFeed">
            <span class="feed-option">
                <Checkbox
                    :input-id="FEED_CHECKBOX_ID"
                    :model-value="false"
                    :binary="true"
                    :disabled="true"
                />
                <label :for="FEED_CHECKBOX_ID">
                    {{
                        $gettext(
                            "List this service in the site’s IIIF Change Discovery feed",
                        )
                    }}
                </label>
            </span>
        </LaterFeature>
        <span class="muted">
            {{
                $gettext(
                    "IIIF aggregators read the feed to pick up new and changed manifests.",
                )
            }}
        </span>
    </div>
</template>

<style scoped>
.versions-panel {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    min-inline-size: 0;
}

.versions-panel h2 {
    font-size: 1.5rem;
}

.versions-panel h2.divided {
    padding-block-start: 1.4rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
}

.versions-panel .muted {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.versions-panel .version-list {
    display: flex;
    flex-direction: column;
    padding: 0;
    list-style: none;
}

.versions-panel .version {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    padding: 0.6rem 0;
    border-block-end: 0.1rem solid var(--p-content-border-color);
}

.versions-panel .version-text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.1rem;
    min-inline-size: 0;
}

.versions-panel .version-text strong {
    display: flex;
    gap: 0.4rem;
    font-weight: 600;
}

.versions-panel .live {
    color: var(--iiif-live-color);
    font-size: 1.2rem;
    font-weight: 400;
}

.versions-panel .version-note {
    font-size: 1.2rem;
    overflow-wrap: anywhere;
}

.versions-panel .feed-option {
    display: flex;
    align-items: flex-start;
    gap: 0.8rem;
}

.versions-panel .feed-option label {
    font-weight: 400;
}
</style>
