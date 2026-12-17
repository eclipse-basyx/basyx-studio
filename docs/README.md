<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# BaSyx Studio Documentation

This directory is the central source of product, architecture, decision, and development documentation for BaSyx Studio.

## Recommended reading order

1. [Product requirements](requirements.md)
2. [Architecture overview](architecture/overview.md)
3. [Deployment variants](architecture/deployment-variants.md)
4. [Important mechanism sequences](architecture/mechanisms.md)
5. Relevant architecture topic
6. [Architecture decision records](adr/README.md)

## Product

- [Requirements](requirements.md): traceable product capabilities, priorities, and non-goals
- [App Builder](app-builder.md): build, preview and install apps by chatting with a coding agent in the desktop app
- [Asset interfaces](asset-interfaces.md): describe how an asset's data is reached (AID), map it to the shell (AIMC) with blocks or Lua, and export the mappings as a Node-RED flow

## Architecture

- [Overview](architecture/overview.md): system context, boundaries, shared abstractions, and current gaps
- [Technology stack](architecture/technology-stack.md): pragmatic implementation defaults and qualification gates
- [Deployment variants](architecture/deployment-variants.md): the three primary runtime/data-location combinations
- [Deploying BaSyx Studio](deployment/README.md): container image, configuration reference, base path, declared infrastructures, Compose and Kubernetes
- [Branding and legal pages](deployment/branding.md): a company's name, logos, colours and font, locked appearance settings, imprint and privacy policy, on the web and the desktop
- [Mechanisms](architecture/mechanisms.md): canonical sequence diagrams for authentication, AAS access/copy, packages, views, apps, target switching, and updates
- [Data sources and workspaces](architecture/data-and-workspaces.md): live servers, multiple authenticated targets, and desktop-local AASX behavior
- [Graphical views and dashboards](architecture/views-and-dashboards.md): declarative UI building, AAS bindings, and app widgets
- [Runtime-installable app platform](architecture/app-platform.md): app store, manifests, semantic matching, permissions, and isolation
- [Security](architecture/security.md): BFF, OAuth/OIDC, app capabilities, Electron, and network boundaries
- [Observability](architecture/observability.md): reuse of the BaSyx Go OpenTelemetry/Grafana stack
- [Studio frontend API](api/README.md): OpenAPI 3.1 draft for the versioned UI-to-BFF HTTP/SSE contract
  - [Endpoint overview](api/endpoints.md): focused explanation of the API surface

## Decisions

- [ADR index](adr/README.md): accepted architectural decisions and their consequences

ADRs are normative for architecture. If a later decision changes an accepted ADR, add a superseding ADR instead of rewriting history.

## Development and design

- [Contributing](../CONTRIBUTING.md): issues, the Eclipse Contributor
  Agreement, project rules and pull requests
- [Setup guide](../setup.md): PNPM-only bootstrap, dependencies, web, Docker,
  Electron, app-platform, and supply-chain setup
- [Design guidelines](development/design-guidelines.md): interaction and visual conventions established by the current prototypes
- [MVP-1 plan](development/mvp-1-plan.md): first vertical slice for live AAS access through the BFF
- [MVP-2 plan](development/mvp-2-plan.md): one edit on a live target and in a local AASX package
- [MVP-3 plan](development/mvp-3-plan.md): runtime-installable apps (submodel views, modules, backend apps)
- [MVP-4 plan](development/mvp-4-plan.md): AAS viewer, registries, discovery and query search
- [MVP-5 plan](development/mvp-5-plan.md): AAS and submodel editor
- [MVP-6 plan](development/mvp-6-plan.md): concept descriptions and IEC 61360 data specifications
- [MVP-7 plan](development/mvp-7-plan.md): standalone app products (single-app mode, app capabilities, HTTP connections)
- [BaSyx Docker plan](development/basyx-docker-plan.md): local BaSyx Go instances on Docker or Podman from the desktop app
- [Time series plan](development/time-series-plan.md): the Time Series Data view and connections on infrastructures
- [External apps plan](development/external-apps-plan.md): published SDK and app kit, signed packages and updates, and a pilot app from another repository
- [External apps follow-up plan](development/external-apps-follow-up-plan.md): what a multi-page app still misses after the pilot: shell summaries, settings per installation, history, localization, viewer size, views of other apps
- [Package editing plan](development/package-editing-plan.md): details pane and headers, several open AASX packages, a typed clipboard with copies between targets, import and export formats
- [App Builder plan](development/app-builder-plan.md): build, preview, install and improve apps by chatting with Claude, Codex or opencode on the desktop
- [Asset interfaces plan](development/asset-interfaces-plan.md): describe asset interfaces (AID) and map them graphically to AAS elements (AIMC), with Lua transformations and exports
- [Test environment](../test-setup/README.md): local IdP and BaSyx targets for dev, build, and Electron testing
- [Continuous integration](development/ci.md): the CI jobs, when a pull request skips one, and the end-to-end shards

## Document authority

The documents have different roles:

- **Requirements** say what the product must achieve.
- **ADRs** say which cross-cutting choices are accepted and why.
- **Architecture documents** explain how the accepted decisions fit together.
- **Development documents** explain how to work with the current repository.
- **Source code** shows current implementation progress, which may lag behind the target architecture.

When documents disagree, use the order above and open a documentation correction with the implementation change.
