<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import InputText from "openvue/inputtext";

import { routeNames } from "@/arches_iiif/route-names.ts";

const SERVER_PLACEHOLDER = "%{server}";

// Where a linked service comes from: the partner's manifest and who hosts
// its images.
const props = defineProps<{
    sourceUrl: string;
    hostName: string | null;
    hostServerId: string | null;
    // "2" or "3"; "" if not known.
    version: string;
    // The rights statement's label; "" if the manifest gives none.
    rightsLabel: string;
}>();

const { $gettext } = useGettext();

const formatText = computed((): string => {
    if (props.version === "2") {
        return $gettext("IIIF Presentation 2.1");
    }
    return props.version === "3"
        ? $gettext("IIIF Presentation 3")
        : $gettext("IIIF Presentation");
});

// "Partner museum · their image server", the second part a link.
const providedParts = computed((): string[] =>
    $gettext("%{host} · %{server}")
        .replace("%{host}", props.hostName ?? $gettext("A partner"))
        .split(SERVER_PLACEHOLDER),
);
</script>

<template>
    <section
        class="partner-manifest-card"
        :aria-label="$gettext('Partner’s manifest')"
    >
        <h2>{{ $gettext("Partner’s manifest") }}</h2>
        <div class="address-row">
            <InputText
                :model-value="props.sourceUrl"
                :readonly="true"
                :aria-label="$gettext('Partner manifest URL')"
            />
            <Button
                as="a"
                variant="outlined"
                target="_blank"
                rel="noopener"
                :href="props.sourceUrl"
                :label="$gettext('Open')"
            />
        </div>
        <dl class="facts">
            <dt>{{ $gettext("Provided by") }}</dt>
            <dd>
                <span>{{ providedParts[0] }}</span>
                <router-link
                    v-if="props.hostServerId"
                    :to="{
                        name: routeNames.imageServers,
                        params: { serverId: props.hostServerId },
                    }"
                >
                    {{ $gettext("their image server") }}
                </router-link>
                <span v-else>{{ $gettext("their image server") }}</span>
                <span>{{ providedParts[1] }}</span>
            </dd>
            <dt>{{ $gettext("Format") }}</dt>
            <dd>{{ formatText }}</dd>
            <dt>{{ $gettext("Their rights") }}</dt>
            <dd>{{ props.rightsLabel || $gettext("Not stated") }}</dd>
            <dt>{{ $gettext("Copy kept here") }}</dt>
            <dd>
                {{
                    $gettext(
                        "Arches keeps the manifest, so these pages load even when the partner is offline. The images still come from their server.",
                    )
                }}
            </dd>
        </dl>
    </section>
</template>

<style scoped>
.partner-manifest-card {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 1.4rem 2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: 0.4rem;
    background: var(--p-content-background);
}

.partner-manifest-card h2 {
    font-size: 1.5rem;
}

.partner-manifest-card .address-row {
    display: flex;
    gap: 0.6rem;
}

.partner-manifest-card .address-row .p-inputtext {
    flex: 1;
    min-inline-size: 0;
    font-size: 1.2rem;
}

.partner-manifest-card .address-row a.p-button {
    text-decoration: none;
}

.partner-manifest-card .facts {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 0.6rem 1.4rem;
    margin: 0;
    font-size: 1.3rem;
}

.partner-manifest-card .facts dt {
    color: var(--p-text-muted-color);
    font-weight: 400;
}

.partner-manifest-card .facts dd {
    margin: 0;
}
</style>
