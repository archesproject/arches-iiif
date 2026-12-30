<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import { routeNames } from "@/arches_iiif/route-names.ts";

const HOST_PLACEHOLDER = "%{host}";

// Says, above each tab of a service linked to a partner's manifest, who
// hosts it and that changes are made there.
const props = defineProps<{
    serviceId: string;
    // Who hosts its images, and their image server; null if not known.
    hostName: string | null;
    hostServerId: string | null;
    checkedText: string;
    // Off on the Source tab itself.
    showSourceLink: boolean;
}>();

const { $gettext } = useGettext();

// The sentence around the host's name, which is a link.
const hostedParts = computed((): string[] =>
    $gettext("Hosted by %{host}.").split(HOST_PLACEHOLDER),
);
</script>

<template>
    <div
        class="partner-note"
        role="note"
    >
        <span class="partner-note-text">
            <span v-if="props.hostName">
                <span>{{ hostedParts[0] }}</span>
                <router-link
                    :to="{
                        name: routeNames.imageServers,
                        params: { serverId: props.hostServerId },
                    }"
                >
                    {{ props.hostName }}
                </router-link>
                <span>{{ hostedParts[1] }}</span>
            </span>
            <span v-else>{{ $gettext("Hosted by a partner.") }}</span>
            <span>
                {{
                    $gettext(
                        "You can view, search and link these images, but changes are made by the partner.",
                    )
                }}
            </span>
            <span>{{ props.checkedText }}</span>
        </span>
        <Button
            v-if="props.showSourceLink"
            as="router-link"
            size="small"
            variant="outlined"
            :label="$gettext('About this source')"
            :to="{
                name: routeNames.serviceSource,
                params: { serviceId: props.serviceId },
            }"
        />
    </div>
</template>

<style scoped>
.partner-note {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
    margin: 1.8rem 2.4rem 0;
    padding: 1rem 1.4rem;
    border-radius: 0.4rem;
    background: var(--p-highlight-background);
    font-size: 1.3rem;
}

.partner-note .partner-note-text {
    display: flex;
    flex: 1 1 42rem;
    flex-wrap: wrap;
    column-gap: 0.4rem;
}

.partner-note :deep(a.p-button) {
    min-block-size: 2.8rem;
    font-size: 1.2rem;
    text-decoration: none;
}
</style>
