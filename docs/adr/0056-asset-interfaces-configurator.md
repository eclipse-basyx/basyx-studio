<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# 0056: Asset interfaces app: a configurator for AID and AIMC, Lua tested in the browser

- Status: Accepted
- Date: 2026-11-30
- Deciders: BaSyx Studio maintainers
- Extends: Vue Flow of [ADR 0034](0034-bom-viewer-graph-library.md) to a
  second bundled app
- Relates to: connections ([ADR 0040](0040-connections-on-infrastructures.md)),
  the backend runner ([ADR 0019](0019-backend-app-runner.md)), WebAssembly and
  workers in app frames ([ADR 0038](0038-webassembly-workers-and-file-reads-for-apps.md)),
  the shared Monaco setup ([ADR 0052](0052-one-file-viewer-for-studio-and-apps.md))
- Requirements: APP-006, APP-009, APP-017, APP-021, APP-024, SEC-008, UX-006
- Amended by: [ADR 0062](0062-datalink-for-the-asset-interfaces-app.md)
  (browsing, single reads and dry runs through BaSyx DataLink)

## Context

IDTA 02017 *Asset Interfaces Description* (AID) describes how to reach an
asset's data: MQTT, HTTP, Modbus, OPC UA and other protocols, based on the
W3C WoT Thing Description. IDTA 02027 *Asset Interfaces Mapping Configuration*
(AIMC) 2.0 says which sources feed which AAS elements. Each mapping
configuration has N sources, an optional stateless Lua transformation
`aimc_main(sources)` and M sinks. A *Data Mapping Processor* (DMP) runs them.
Writing either submodel by hand is error-prone: deep collections, WoT
vocabulary, references, and Lua.

Users want to create and edit both submodels graphically, in a way that feels
like Node-RED, and to run the result. The Eclipse BaSyx DataBridge, the
previous runtime, is archived.

The [plan](../development/asset-interfaces-plan.md) has the details. This
record settles the choices that bind Studio beyond that app.

## Decision

- **A configurator, not a runtime.** A bundled app (`apps/asset-interfaces`)
  creates, edits, validates and exports AID and AIMC submodels through the
  AAS capabilities. Studio does not move data. A DMP, planned as a separate Go
  service, reads the same submodels from the registries. The two standard
  submodels are the whole contract between Studio and any DMP.
- **No connections to assets.** The app does not connect to an endpoint named
  in an AID, and Studio gets no capability for it in this decision. AID
  addresses are content, and ADR 0040 does not let content choose where Studio
  connects. Browsing endpoints or reading live values needs an ADR of its own.
- **One app with three contributions**: an AID view, an AIMC view and a
  full-page module (context `shell`) for editing. Separate viewer apps would
  duplicate the model code for no gain.
- **Versions.** The app creates AID 1.2.1 and AIMC 2.0.1 from templates it
  carries. It opens and edits AID 1.0 and 1.1 and converts AIMC 1.0 to 2.0.
  Elements it does not understand are kept and written back unchanged.
- **Transformations.**
  - No-code blocks compile to Lua that uses a subset portable across Lua 5.1
    to 5.4, so that a Go DMP on gopher-lua (5.1) and other processors (5.4)
    run it alike.
  - The block graph is stored in a leading Lua comment. The Blob stays plain
    Lua, and the standard gets no Studio-specific element. The editor shows
    the blocks only while the code below the comment is what the graph
    compiles to; other code is a hand edit. The comment first held a hash of
    the code, which anyone can write. Since the dataflow graph
    (`basyx-studio-blocks/2`) it names the revision of the generator
    (`rev=1`), and Studio keeps each revision's generator, so a later
    generator does not turn stored graphs into Lua. Version 1, which Studio
    0.3.0 wrote, is compared with a frozen copy of 0.3.0's generator.
  - Hand-written Lua is edited in Monaco, as Studio's other code views are.
  - A Lua function block holds the user's own Lua, the body of a function of
    its inputs, for what the other blocks do not cover. The checks mark its
    lines as they mark hand-written Lua, and the Node-RED export keeps a
    transformation with such a block as Lua, as it keeps hand-written Lua.
- **Test runs in the app frame.** wasmoon (Lua 5.4 compiled to WebAssembly,
  MIT) runs `aimc_main` in a dedicated worker. `io`, `os`, `package`,
  `require`, `load`, `dofile`, `debug` and `collectgarbage` are removed. An
  instruction hook stops the script after one second, and a worker that has
  not answered two seconds later is terminated. The manifest declares
  `sandbox: { webAssembly: true, workers: true }` (ADR 0038). Neither the
  Studio Service nor a backend app runs content-supplied code.
- **Graph.** The mapping canvas uses Vue Flow with Vuetify cards as nodes, as
  the BOM viewer does.
- **Exports.** AID ⇄ WoT Thing Description, and AIMC → Node-RED flow. Block
  transformations are also compiled to JavaScript for Node-RED's function
  node. Exports never contain credentials or URLs of the Studio Service.

## Consequences

- Studio stays an editor. Running mappings at scale, with buffering, retries
  and monitoring, is the DMP's job and can scale on its own.
- Users without a DMP get value from validated submodels, TD interop and the
  Node-RED export.
- The app pins template versions, so new IDTA versions are app updates, not
  Studio releases.
- Hand-written Lua that uses 5.3+ features may run in the test but not in a
  5.1 DMP. The editor warns, and it cannot prevent it.
- The Lua comment header is a Studio convention. Other editors may drop it,
  and Studio then opens the script as code.
- The app bundle grows by wasmoon's WebAssembly module and Monaco, both
  loaded only in the editor.

## Alternatives considered

- **Use the Deno backend runner as the DMP.** It would need long-running
  processes without a user, a service identity, raw sockets to devices and
  protocol libraries, which ADR 0019 rules out on purpose. Studio would also
  become a data plane whose availability depends on the editor. Rejected.
- **Embed Node-RED or its nodes.** Node-RED nodes are server-side code for
  its runtime, and its editor installs packages at runtime. Neither fits the
  app sandbox. Interoperating through an exported flow is enough.
- **Separate apps for viewing AID, viewing AIMC and mapping.** Three
  packages would share one model library and one release cadence. Rejected in
  favour of one app with several contributions.
- **Store the block graph in an extra element or qualifier.** That changes the
  submodel against the template, and other tools may reject or strip it.
- **fengari (Lua 5.3 in JavaScript) for tests.** It needs no WebAssembly, but
  it is barely maintained and is neither 5.1 nor 5.4. wasmoon tracks the
  reference implementation.
- **CodeMirror for Lua.** It is lighter, but Studio already reviews and
  configures Monaco (ADR 0052), and the code views should look alike.
