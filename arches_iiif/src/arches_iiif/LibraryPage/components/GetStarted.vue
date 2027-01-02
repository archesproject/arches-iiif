<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Tag from "openvue/tag";

import LaterFeature from "@/arches_iiif/components/LaterFeature.vue";

import { useLaterFeatures } from "@/arches_iiif/composables/use-later-features.ts";
import { useServerSetup } from "@/arches_iiif/composables/use-server-setup.ts";
import {
    IMPORT_MANIFEST_QUERY,
    routeNames,
} from "@/arches_iiif/route-names.ts";

import type { ImageServer } from "@/arches_iiif/types.ts";

const { $gettext, interpolate } = useGettext();
const laterFeatures = useLaterFeatures();
const { localServers, isLoaded, canAdd } = useServerSetup();

// The server uploads go to: the default. A list that couldn't be loaded
// shows as none set up; creating a service still asks.
const readyServer = computed(
    (): ImageServer | undefined => localServers.value[0],
);

const readyText = computed((): string =>
    interpolate($gettext("%{name} ready"), {
        name: readyServer.value?.name,
    }),
);
</script>

<template>
    <section
        class="get-started"
        :aria-label="$gettext('Get started')"
    >
        <h2 class="title">{{ $gettext("No image services yet") }}</h2>
        <p class="intro">
            {{
                $gettext(
                    "An image service is a IIIF manifest: a set of images, their order and their descriptions, which viewers and Arches resources can use. There are two ways to start.",
                )
            }}
        </p>

        <div class="options">
            <div class="option">
                <div class="option-heading">
                    <span
                        class="icon"
                        aria-hidden="true"
                    >
                        <i class="pi pi-upload" />
                    </span>
                    <h3 class="option-title">
                        {{ $gettext("Use your own images") }}
                    </h3>
                </div>
                <p class="option-text">
                    {{
                        $gettext(
                            "Upload images, then arrange and describe them. The images are served by an image server that Arches manages, such as Cantaloupe.",
                        )
                    }}
                </p>
                <template v-if="isLoaded && readyServer">
                    <div class="status">
                        <span class="live">
                            <i
                                class="pi pi-circle-fill"
                                aria-hidden="true"
                            />
                            <span>{{ readyText }}</span>
                        </span>
                    </div>
                    <div class="actions">
                        <Button
                            as="router-link"
                            class="create"
                            :label="$gettext('Create an image service')"
                            :to="{ name: routeNames.newService }"
                        />
                    </div>
                </template>
                <template v-else-if="isLoaded">
                    <div class="status">
                        <Tag
                            severity="warn"
                            :value="$gettext('Needs an image server')"
                        />
                        <span class="muted">{{
                            $gettext("None is set up yet.")
                        }}</span>
                    </div>
                    <div
                        v-if="canAdd"
                        class="actions"
                    >
                        <Button
                            as="router-link"
                            class="set-up"
                            :label="$gettext('Set up an image server')"
                            :to="{ name: routeNames.imageServers }"
                        />
                        <span class="muted step">{{
                            $gettext("Step 1 of 2. Then create the service.")
                        }}</span>
                    </div>
                    <div
                        v-else
                        class="admin-needed"
                        role="note"
                    >
                        <span>{{
                            $gettext(
                                "An administrator needs to set up an image server before anyone can upload images.",
                            )
                        }}</span>
                        <LaterFeature :message="laterFeatures.askAdministrator">
                            <Button
                                size="small"
                                variant="outlined"
                                :label="$gettext('Ask an administrator')"
                                :disabled="true"
                            />
                        </LaterFeature>
                    </div>
                </template>
            </div>

            <div class="option">
                <div class="option-heading">
                    <span
                        class="icon"
                        aria-hidden="true"
                    >
                        <i class="pi pi-link" />
                    </span>
                    <h3 class="option-title">
                        {{ $gettext("Link a partner's IIIF manifest") }}
                    </h3>
                </div>
                <p class="option-text">
                    {{
                        $gettext(
                            "Show another institution's images in Arches without copying them. Paste the address of their manifest, or a IIIF link copied from a viewer.",
                        )
                    }}
                </p>
                <div class="status">
                    <span class="live">{{ $gettext("Works now") }}</span>
                    <span class="muted">{{
                        $gettext("No image server needed.")
                    }}</span>
                </div>
                <div class="actions">
                    <Button
                        as="router-link"
                        variant="outlined"
                        :label="$gettext('Add a partner\'s service')"
                        :to="{
                            name: routeNames.newService,
                            query: { [IMPORT_MANIFEST_QUERY]: null },
                        }"
                    />
                </div>
            </div>
        </div>

        <p class="footnote">
            <strong>{{ $gettext("What is an image server?") }}</strong>
            <span>
                {{
                    $gettext(
                        "Software such as Cantaloupe or IIPImage that cuts large images into tiles so viewers can zoom smoothly (the IIIF Image API). Arches keeps the files; the server delivers them.",
                    )
                }}
            </span>
        </p>
    </section>
</template>

<style scoped>
.get-started {
    display: flex;
    flex-direction: column;
    gap: 1.8rem;
    padding: 2.8rem 3.2rem;
    border: 0.1rem solid var(--iiif-card-border);
    border-radius: var(--p-content-border-radius);
    background: var(--p-content-background);
}

.get-started .title {
    font-size: 1.8rem;
}

.get-started .intro {
    max-inline-size: 76rem;
    color: var(--p-text-muted-color);
}

.get-started .options {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(32rem, 1fr));
    gap: 1.6rem;
}

.get-started .option {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 1rem;
    padding: 1.8rem 2rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: var(--p-content-border-radius);
}

.get-started .option .option-heading {
    display: flex;
    align-items: center;
    gap: 1rem;
}

.get-started .option .option-heading .icon {
    display: grid;
    flex: none;
    place-items: center;
    inline-size: 3.6rem;
    block-size: 3.6rem;
    border-radius: 50%;
    background: var(--p-highlight-background);
    color: var(--p-highlight-color);
}

.get-started .option .option-heading .option-title {
    font-size: 1.5rem;
}

.get-started .option .option-text,
.get-started .muted {
    color: var(--p-text-muted-color);
}

.get-started .option .status,
.get-started .option .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
}

.get-started .option .actions {
    margin-block-start: auto;
}

.get-started .option .status .live {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.3rem 0.8rem;
    border-radius: 10rem;
    background: var(--iiif-live-background);
    color: var(--iiif-live-color);
    font-size: 1.2rem;
    font-weight: 600;
}

.get-started .option .status .live .pi {
    font-size: 0.8rem;
}

.get-started .option .actions .step {
    font-size: 1.2rem;
}

.get-started .option .admin-needed {
    display: flex;
    align-self: stretch;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.8rem;
    padding: 1rem 1.2rem;
    border-radius: var(--p-content-border-radius);
    background: var(--iiif-tag-warn-background);
    color: var(--iiif-tag-warn-color);
}

.get-started .option .actions :deep(a.p-button) {
    text-decoration: none;
}

.get-started .footnote {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    padding-block-start: 1.4rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}
</style>
