# 0001. Build the manager as a separate Arches application

Status: Accepted
Date: 2026-12-29

## Context

Core's Image Service Manager is a Knockout plugin with known limits: hard-coded Cantaloupe URLs ([arches#11721](https://github.com/archesproject/arches/issues/11721)), one language only ([arches#9450](https://github.com/archesproject/arches/issues/9450)), IIIF Presentation 2 only, and no way to include manifests in packages ([arches#7860](https://github.com/archesproject/arches/issues/7860)). [arches#12279](https://github.com/archesproject/arches/issues/12279) proposes rebuilding it. Fixing it inside core would tie every change to core's release schedule.

## Decision

Build it as an Arches application, `arches_iiif`, in its own repo, generated from core's application template so its layout, build and CI match other Arches applications (arches-search, arches-modular-reports). It is a plugin page inside the normal Arches chrome, built with Vue 3 and OpenVue.

## Consequences

- Releases independently of core; projects opt in by installing it.
- Engineers who know the other Arches applications already know the layout.
- Anything that has to change in core (for example, the annotation widget reading Presentation 3) is a separate core PR, linked from the PR here that needs it.
- Until core's manager is retired, a site has two image managers. See [0004](0004-coexist-with-core.md).
