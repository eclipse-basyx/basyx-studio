<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# Asset interfaces plan: describe asset interfaces and map them to the AAS

- Status: Phases A to F implemented 2026-11-30, phase G 2026-12-04 (see [implementation status](#implementation-status))
- Date: 2026-11-30
- Depends on: bundled first-party apps
  ([ADR 0023](../adr/0023-bundled-first-party-apps.md)), structural writes for
  apps ([ADR 0049](../adr/0049-structural-writes-and-attachments-for-apps.md)),
  full-page modules ([ADR 0045](../adr/0045-app-origins-embeds-and-full-page-modules.md)),
  WebAssembly and workers in app frames
  ([ADR 0038](../adr/0038-webassembly-workers-and-file-reads-for-apps.md)),
  Vue Flow ([ADR 0034](../adr/0034-bom-viewer-graph-library.md)), the shared
  file viewer and its Monaco setup
  ([ADR 0052](../adr/0052-one-file-viewer-for-studio-and-apps.md)) and the
  decision of this plan
  ([ADR 0056](../adr/0056-asset-interfaces-configurator.md))
- Scope decision gate: one bundled app; a configurator that writes the two
  IDTA submodels and exports them, not a runtime; IDTA 02017 *Asset Interfaces
  Description* (AID) 1.2.1 for new submodels, 1.0 and 1.1 opened and edited;
  IDTA 02027 *Asset Interfaces Mapping Configuration* (AIMC) 2.0.1, 1.0
  converted; Lua transformations tested in the browser only; no connection to
  a device from Studio
- Requirements: APP-006, APP-007, APP-009, APP-017, APP-021, APP-024, UX-005,
  UX-006 ([requirements](../requirements.md))

## Goal

An integrator describes the interfaces of an asset and maps its data to AAS
elements without writing AAS JSON by hand, and in most cases without writing
code. The result is two standard submodels in the shell. Any runtime that reads
them can move the data; the specification calls such a runtime a *Data Mapping
Processor* (DMP).

> user opens a shell → *Asset Interfaces* → *Add interface* → MQTT → imports a
> WoT Thing Description or enters broker, topics and payload properties →
> *Mappings* → *New mapping* → drags `temperature` and `humidity` from the
> interface onto the canvas and two properties of an *Operational Data*
> submodel next to them → adds a block *Fahrenheit → Celsius* between
> `temperature` and its sink → *Test* with sample values → saves → exports the
> mapping as a Node-RED flow, or leaves it to a DMP that reads the shell

Later, a separate DMP service in Go (the successor to the archived BaSyx
DataBridge) reads the same submodels from the registries and runs them. This
plan does not build that service. Its only contract with Studio is the two
standard submodels.

## The standards in short

**AID 1.2.1** (submodel semanticId
`https://admin-shell.io/idta/AssetInterfacesDescription/1/2/Submodel`) maps the
W3C WoT Thing Description to AAS. It has one SMC per interface (semanticId
`.../AssetInterfacesDescription/1/0/Interface`, with a supplemental semanticId
for the protocol binding and `https://www.w3.org/2019/wot/td`):

- `title`, `created`, `modified`, `support`, `protocolVersion`;
- `EndpointMetadata`: `base` (optional since 1.2), `contentType`, `security`,
  `securityDefinitions` (`nosec_sc`, `basic_sc`, `bearer_sc`, `apikey_sc`,
  `oauth2_sc`, and others);
- `InteractionMetadata` → `properties` → property definitions (semanticId
  `.../1/0/PropertyDefinition`) with `key`, `type`, `title`, `observable`,
  `const`, `default`, `unit`, `min_max`, `lengthRange`, `items`, nested
  `properties`, `valueSemantics` and `forms` (`href`, `contentType`,
  `subprotocol`, `security`, and binding terms such as `htv_methodName`,
  `htv_headers`, `mqv_*`, `modv_*`).

1.2 covers Modbus, HTTP, MQTT, OPC UA, BACnet, IO-Link, SNMP and CAN. Actions
and events are outside its scope.

**AIMC 2.0.1** (submodel semanticId
`https://admin-shell.io/idta/AssetInterfacesMappingConfiguration/2/0/Submodel`):

```text
MappingConfigurations          SML, 1
  MappingConfiguration         SMC, 0..*
    DefaultPollingInterval     Property xs:double (s), 0..1
    Transformation             Blob text/plain (Lua), 0..1
    Sources                    SML, 1
      Source                   SMC, 1..*: Source (ReferenceElement), PollingInterval 0..1, SourceId
    Sinks                      SML, 1
      Sink                     SMC, 1..*: Sink (ReferenceElement), SinkId
```

- A source is any submodel element, usually an AID property definition. A sink
  is any submodel element that receives the value. Sources and sinks may be in
  other shells (a product AAS fed from a machine's AID, a line AAS aggregating
  device states).
- Without a transformation, sources and sinks pair by equal `SourceId` and
  `SinkId`, and their counts must be equal.
- With a transformation, the Lua function `aimc_main(sources)` receives a table
  keyed by `SourceId` and returns a table keyed by `SinkId`. It must be
  stateless. The specification does not fix a Lua version.
- Synchronous sources (HTTP, Modbus) need a polling interval, either per source
  or as the default. Asynchronous sources (MQTT) push updates. Any change
  re-evaluates the whole mapping configuration.
- AIMC 2.0 removed 1.0's `InterfaceReference` and its `MappingSourceSinkRelations`
  list of RelationshipElements.

## Decisions

The cross-cutting choices are in [ADR 0056](../adr/0056-asset-interfaces-configurator.md).
In short:

- **One app, three contributions.** `apps/asset-interfaces`
  (`org.eclipse.basyx.studio.asset-interfaces`), bundled with Studio:
  - a submodel view for AID (all three versions' semanticIds);
  - a submodel view for AIMC (1.0 and 2.0);
  - a full-page module *Asset Interfaces* (context `shell`) with the tabs
    *Interfaces* and *Mappings*, where all editing happens.

  The views show content and link into the module at the right place. There
  are no separate viewer apps.
- **Configurator, not runtime.** The app reads and writes AAS content only.
  It never connects to a device, broker or endpoint named in an AID.
- **Round trip without loss.** The model library keeps every element it does
  not understand (other protocol bindings, extensions, qualifiers, unknown
  versions) and writes it back unchanged.
- **No-code transformations compile to Lua.** Blocks generate Lua that uses a
  subset portable across Lua 5.1 to 5.4. The block graph is kept in a leading
  Lua comment, so the Blob stays plain, standard Lua. Hand-written Lua is
  edited in Monaco.
- **Tests run in the app frame.** Lua runs in Lua 5.4 (wasmoon) in a worker
  with a time limit, against sample values the user enters or current values
  of AAS sources.
- **Exports.** WoT Thing Description (AID ⇄ TD, both directions) and a
  Node-RED flow per AIMC.

## Design

### Model library

`apps/asset-interfaces/ui/model/` is pure TypeScript without Vue, unit-tested
with Vitest against the IDTA templates and examples:

- `aid.ts`: submodel ⇄ `AidModel` (interfaces, endpoint, security schemes,
  property tree with forms). Protocol bindings are recognised by the interface's
  supplemental semanticId. Each binding has a descriptor in `bindings/`
  (`http.ts`, `mqtt.ts`, `modbus.ts`, `opcua.ts`, plus a generic one) that lists
  its form terms, their types and their AAS semanticIds.
- `aimc.ts`: submodel ⇄ `AimcModel` (configurations, sources, sinks,
  transformation). `aimc-v1.ts` converts 1.0 to 2.0: each RelationshipElement
  becomes a source and sink pair with a generated common ID.
- `references.ts`: ModelReferences to submodel elements and back, including
  paths through nested SMCs; resolving them across shells through
  `studio.aas.getElement`.
- `templates/`: the AID 1.2.1 and AIMC 2.0.1 templates and the instantiation
  of one interface, one property or one configuration (cardinality and
  `TemplateQualifier` removal as in ADR 0029). The app carries its own template
  versions, so a new IDTA version is an app update.
- `validate.ts`: findings with a severity and a path (see
  [Validation](#validation)).
- `td.ts`: AID interface ⇄ WoT Thing Description JSON.

### Views

- **AID view.** One card per interface: protocol chip, title, endpoint,
  security scheme and a table of properties (name, type, unit, observable,
  address such as topic, register or node). Nested properties expand. Actions:
  *Open in editor* (`studio.ui.navigate` to the module), *Export as Thing
  Description*.
- **AIMC view.** One row per mapping configuration:
  `n sources → (transformation) → m sinks`, with polling, a read-only mini
  graph on expand, and findings such as unresolved references. AIMC 1.0
  content shows a *Convert to 2.0* action in edit mode. Actions: *Open in
  editor*, *Export as Node-RED flow*.

### Module: Interfaces tab

- A list of AID submodels in the shell, and their interfaces. *New AID*
  creates the submodel from the template and adds it to the shell.
- *Add interface*: choose a protocol. HTTP, MQTT, Modbus and OPC UA get forms
  of their own. The other 1.2 bindings get a generic form built from the
  binding descriptor.
- Endpoint and security: base, content type, security schemes with their
  fields. A credential value itself never goes into the AID; the form says so.
- A property tree: add, nest, reorder, duplicate; type, unit (with a picker
  from common UNECE codes), range, observable; forms per property with the
  binding's terms (for example method and path for HTTP, topic, QoS and
  retain for MQTT, function, address, quantity and type for Modbus).
- Imports: WoT Thing Description (JSON), a Modbus register list (CSV with
  name, address, type, unit, scale), a list of MQTT topics. Each shows a
  preview before it writes.
- Export: the interface as a Thing Description (`studio.ui.saveFile`).

### Module: Mappings tab

- Left: a list of AIMC submodels and their mapping configurations. *New AIMC*
  creates the submodel. *New mapping* creates a configuration.
- Middle: the canvas of the selected configuration (Vue Flow, nodes are
  Vuetify cards):
  - **source nodes** on the left, added from a picker that offers the
    properties of the shell's AID submodels first, then any element of any
    shell (`studio.aas.listShells`, `listSubmodels`, `getSubmodel`);
  - **sink nodes** on the right, from the same picker, limited to elements
    that can hold a value;
  - **block nodes** in between, if the mapping transforms (see below).

  Without blocks, the user draws a line from a source to a sink. The editor
  gives both the same ID (from the source's name, made unique), so the
  configuration stays valid without a transformation.
- Right: the details of the selected node: SourceId or SinkId, polling
  interval (per source, with the default above), value type and unit of the
  referenced element, and its findings.
- **Suggestions**: for a source without a sink, propose existing elements with
  the same idShort, semanticId or unit. *Create sinks* adds the missing target
  properties to a chosen submodel (for example a new *Operational Data*
  submodel), with type and unit taken from the AID property.
- Saving writes the whole AIMC submodel with a conditional write
  (`studio.aas.putSubmodel`, ADR 0013). In view mode the canvas is read-only
  (UX-006). *Edit* asks for edit mode through Studio (APP-021).

### Transformations

Two ways to write one, per mapping configuration:

1. **Blocks** (no code). One block chain per sink:
   - inputs: sources, constants;
   - arithmetic: scale and offset, add, subtract, multiply, divide, round,
     clamp, absolute value;
   - units: conversion between units of one quantity (temperature, pressure,
     length, mass, energy, time) from a fixed table;
   - logic: compare, threshold → boolean, and, or, not, if-then-else;
   - aggregates over several sources: sum, mean, minimum, maximum, count true;
   - type: to number, to string, to boolean, map a value (enumeration lookup).

   The chain compiles to Lua (`model/lua-blocks.ts`). The generated script
   starts with a comment that holds the block graph and a hash of the code:

   ```lua
   --[=[ basyx-studio-blocks/1 hash=…
   {"version":1,"outputs":[…]}
   ]=]
   function aimc_main(sources)
     local t = sources["temperature"]
     return { temperature_c = (t - 32) * 5 / 9 }
   end
   ```

   Other tools see plain Lua. When the hash no longer matches, someone edited
   the code by hand: the editor opens it as code and offers to discard the
   edits and go back to blocks.
2. **Lua** (code). Monaco with Lua highlighting, a template with
   `aimc_main`, the SourceIds and SinkIds as completions, and a check that
   flags syntax outside the portable subset (`//`, bitwise operators, `goto`,
   `utf8`, integer-only behaviour) and access to `os`, `io`, `require`, `load`
   and `debug`.

**Test**: a panel with one input per source. Values come from the user, or
from the current value for AAS sources (`studio.aas.getElement`). *Run*
executes `aimc_main` in wasmoon in a dedicated worker, with `io`, `os`,
`package`, `require`, `load`, `dofile`, `debug` and `collectgarbage` removed.
An instruction hook stops the script after one second; a worker that does not
answer within two more seconds (a call outside Lua's instructions) is ended.
Where no worker starts, the test does not run: on the page, nothing could
end a call outside Lua's instructions. The panel shows each sink's value, or the error with its line, and flags missing
or extra SinkIds.

### Transformations as a flow (phase G)

Phase D gave each target a chain: a start and steps. Payloads such as JSON
need one parsed value to feed several targets, and users expect to wire
blocks as in Node-RED. Phase G makes the transformation a dataflow graph
that is edited in the mapping graph itself.

- **Model** (`basyx-studio-blocks/2`): nodes, each a block with one output
  and a list of inputs, and the targets. An input or a target reads a source
  or a node. A block's input that is not wired falls back to the block's
  own value where it has one (calculate with a number). Version 1 headers
  are still read and become a chain of nodes. Cycles are refused.
- **Code**: nodes in dependency order, each computed only while its inputs
  have values, so a target is written only while what it reads has a value,
  as in phase D. Default and If-then-else take missing inputs. The Lua stays
  in the subset of Lua 5.1 to 5.4, and the JavaScript for Node-RED computes
  the same; the tests run both on every block.
- **Blocks**: the phase D steps and starts, and
  - JSON: parse text, get a field by path (`a.b[0].c`), build an object from
    inputs, write JSON. A small JSON codec is written into the Lua only when
    a JSON block is used. Keys are written sorted, so Lua and JavaScript
    write the same text. `null` becomes a missing value.
  - Text: format with placeholders, part of a text, split and take a part,
    trim, upper and lower case (ASCII), contains, starts or ends with,
    replace (plain text, no patterns: Lua patterns and JavaScript regular
    expressions differ), length.
  - Registers and bytes: 16-bit words to int16, uint16, int32, uint32 or
    float32 in either word order, from one array input or one input per
    word; a bit of a number; hex text to a number.
  - Logic: If-then-else, Default when missing.
- **Graph**: a mapping with blocks draws sources, block nodes and targets
  with ports, and its wires. Dragging from a port to a port wires them;
  selecting a wire offers *Insert block*; *Add block* lists the blocks by
  family. The selected node's settings are in the details drawer. Nodes can
  be moved; *Arrange* lays them out by depth. Positions are kept in the
  header. Adding or inserting a block into a mapping without a
  transformation creates one from its pairs, so there is no separate *Add
  transformation*. Add sources, Add block and Add targets are a floating
  panel at the graph's top right, as in Node-RED, and in the graph's
  right-click menu. The graph fills the pane's height and pans; right-click
  menus and keys (delete, copy, cut, paste at the pointer, duplicate, move)
  act on blocks and wires. A wire let go on the empty graph opens the
  blocks there and wires the chosen one to the wire's start.
- **Table**: the keyboard alternative lists the blocks with a select per
  input and the targets with a select for what they read.
- **Lua view**: the code and the state banner. Hand-written Lua is still a
  single Lua node in the graph.
- **Test**: every node shows the value it computed for the test's inputs,
  also after the test is closed.

### Validation

Findings are errors (the content is invalid or a DMP cannot run it) or
warnings, each linked to its element:

- template conformance: cardinality, semanticIds, value types;
- AID: duplicate property keys, forms without `href`, a security scheme
  referred to but not defined, a binding term with a wrong type;
- AIMC: unresolved references, duplicate SourceIds or SinkIds;
  - without a transformation: unequal counts, or IDs that do not pair;
  - with a transformation: no `aimc_main`, a syntax error, a sink missing
    from the test result;
  - a synchronous source without a polling interval;
  - a sink that cannot hold a value (an SMC, an Operation);
  - a type or unit mismatch between source and sink without a transformation.

Saving with errors is allowed (drafts are normal): the editor's bar shows the
findings next to *Save*, and the views show their count.

### Exports

- **Thing Description**: one TD per AID interface, or one per AID with
  several forms. The import is the reverse.
- **Node-RED flow** per AIMC, one tab per mapping configuration:
  - sources: `inject` (polling interval) + `http request`, `mqtt in`, or the
    Modbus and OPC UA contrib nodes, which the export names as requirements;
  - `join` by SourceId;
  - a `function` node: block transformations are also compiled to JavaScript
    (`model/flow-js.ts`), 1:1 mappings rename keys, and hand-written Lua is
    added as a comment with a node that fails until it is replaced (the export
    dialog says so);
  - one `http request` per sink: `PATCH .../submodels/{id}/submodel-elements/{path}/$value`.
  
  The repository URL and credentials are environment variables of the flow
  (`AAS_REPOSITORY_URL`, `AAS_TOKEN`), never values from Studio.

### Code structure

```text
apps/asset-interfaces/
  studio-app.json        views, module, permissions, sandbox: { webAssembly, workers }
  ui/src/
    AidView.vue          AID submodel view
    AimcView.vue         AIMC submodel view
    editor/              the module and the views' dialog: interfaces, mappings, transformations
    model/               pure TypeScript, Vitest
    lua.worker.ts        wasmoon test runner (lua-runner.ts starts it)
    locales/             seven locales
```

Permissions: `studio.aas.read`, `studio.aas.write`, `studio.ui.navigation`,
`studio.ui.notifications`, `studio.ui.saveFiles`.
Imports read a file the user picks.

## Definition of done

- A user creates an AID 1.2.1 with an HTTP, an MQTT and a Modbus interface,
  saves it, and the submodel passes the template check.
- AID 1.0 and 1.1 examples, and AID content with bindings the forms do not
  cover, open, edit and save without losing an element (round-trip tests on
  the IDTA examples).
- A user creates an AIMC 2.0.1 mapping with three sources and two sinks across
  two shells, with a block transformation, tests it and saves it. The Lua runs
  unchanged in Lua 5.1 (gopher-lua, as a future Go DMP would use) and in
  Lua 5.4. A test in CI runs the generated Lua of all block types in both.
- An AIMC 1.0 submodel converts to 2.0.
- TD import and export round-trip the W3C TD examples for HTTP and MQTT.
- A Node-RED flow exported from an HTTP and an MQTT mapping imports into
  Node-RED and writes values into a BaSyx Go repository of the test
  environment.
- Views and module work on live targets and AASX workspaces, in view and edit
  mode, in all seven locales, keyboard-accessible, with screen-reader labels.

## Phases

| Phase | Content |
| --- | --- |
| A | Model library (AID, AIMC, references, templates, validation) with round-trip tests; app skeleton; AID and AIMC views (read-only) |
| B | Interfaces tab: HTTP, MQTT and Modbus forms, generic form, property tree, TD import and export, CSV and topic imports |
| C | Mappings tab: canvas, pickers across shells, 1:1 pairing, details, suggestions, *Create sinks*, validation, AIMC 1.0 conversion |
| D | Transformations: blocks and Lua generation, Monaco editor, wasmoon test runner, portability check and CI test against Lua 5.1 and 5.4 |
| E | Node-RED export, with JavaScript generation for blocks |
| F | OPC UA form; translations, accessibility, user guide; end-to-end tests |
| G | Transformations as a flow in the mapping graph: block nodes wired from sources to targets, JSON, text, register and logic blocks, test values on the nodes |

## Known risks

- **Lua portability.** A DMP may use any Lua version. Generated code keeps to
  the portable subset, and the editor flags hand-written code outside it. A
  future AIMC version may fix a version.
- **Value types at the boundary.** The specification does not say how an AID
  value (a JSON number, a Modbus register pair) becomes a Lua value, or how a
  returned Lua value becomes the sink's `valueType`. The editor assumes number,
  string and boolean by the AID `type` and the sink's `valueType`. Raise this
  with the IDTA working group, and align with the Go DMP when it is planned.
- **Large AIDs.** Devices with thousands of registers or nodes need a
  virtualised property tree and a canvas that adds sources from a search, not
  a palette.
- **Concurrent edits.** Whole-submodel writes are conditional. A conflict
  reloads and keeps the draft so the user can apply it again.
- **Node-RED fidelity.** Contrib node names and options for Modbus and OPC UA
  change between versions. The export is a starting point, not a guaranteed
  deployment.

## Out of scope

- Moving data: the DMP is a separate Go service with its own plan.
  Starting it from the desktop container catalogue (ADR 0033) is a later
  decision.
- Any connection from Studio to an asset: browsing an endpoint, reading a
  live value, discovering MQTT topics or OPC UA nodes. Addresses in an AID are
  content, and ADR 0040 does not let content choose where Studio connects. A
  later ADR may allow it per host with consent or through a connection.
- Running Node-RED nodes or the Node-RED editor in Studio.
- AID actions and events, and AIMC write-back from the AAS to the asset.
- Bundling AID and AIMC in Studio's template wizard (ADR 0029); the app
  creates them.

## Implementation status

**Phase A (2026-11-30).** `apps/asset-interfaces` ships as a bundled app with
the AID and AIMC views (read-only). The model library is in
`ui/src/model/` (`aid.ts`, `aimc.ts`, `bindings.ts`, `references.ts`,
`resolve.ts`, `templates.ts`, `validate.ts`), tested in
`test/apps/asset-interfaces.test.ts` against the IDTA templates of AID 1.0.1,
1.1.2 and 1.2.1, AIMC 1.0.2 and 2.0.1 and the AID 1.2.1 example (CC BY 4.0,
kept in `test/apps/fixtures/asset-interfaces/`). New submodels created from
the templates pass AAS Core 3.1's verification.

- The test environment's open target has a demo shell, *Power meter PM-200*
  (`test-setup/fixtures/generate-asset-interfaces.mjs`), with an AID over
  HTTP, MQTT, Modbus and OPC UA, an AIMC 2.0 with pairs, per-source polling
  and two Lua transformations, the same MQTT mapping as AIMC 1.0, and the
  operational data the mappings write to.
- `pnpm --filter @basyx/studio-app-asset-interfaces dev` runs the views
  outside Studio on an in-memory Studio with that demo or the IDTA example
  (`?view=aid|aimc|aimc1|idta-aid|idta-aimc`, `&locale=de`, `&dark`).
- A binding is recognised first by its terms (`htv_`, `mqv_`, `modv_`,
  `uav_`, …), then by the supplemental semantic ID. The AID 1.1 template
  names OPC UA and BACnet with MQTT's ID, so the semantic ID alone is not
  reliable. The app reports a mismatch as a warning.
- The validator finds four errors in the IDTA AID 1.2.1 example: a security
  reference to `nosed_sc`, two interfaces without a title, and a security
  reference to the submodel instead of a scheme. The unit tests pin them.
- The template interface's security reference points to the example
  submodel. New interfaces get a reference to their own `nosec_sc`.

**Phase B (2026-11-30).** The editor of AID submodels, as a full-page module
*Asset Interfaces* (context `shell`, in the navigation rail while a shell is
open) and as the AID view's full-screen dialog (*Edit* in Studio's edit
mode). App version 1.1.0 asks for `studio.aas.write` and
`studio.ui.saveFiles`.

- The module lists the shell's AID submodels and creates one (*New
  description*, ID `urn:uuid:…`). A view cannot open a module, so the view
  opens its own full-screen dialog, which shows the same editor.
- Changes go to a draft; *Save* writes the whole submodel with the revision
  it was read at (`putSubmodel`); a conflict offers *Reload*. In view mode
  the editor is read-only and says how to switch.
- `model/aid-edit.ts` changes drafts in place: interfaces, endpoint and
  binding terms, security schemes and the endpoint's schemes, properties
  (add, nest, rename, move, duplicate, remove), and forms with binding
  terms. New elements come from the 1.2.1 template at the template's
  position; empty values remove their element; unknown elements stay.
- `model/td.ts` exports an interface as a Thing Description and imports one
  as one interface per binding its forms use, with security schemes, the
  binding's endpoint terms and nested properties; names that are no
  idShorts are kept as `key`. `model/imports.ts` reads Modbus register lists
  (CSV) and MQTT topic lists.
- The form for a property is generic per binding: its terms come from the
  binding descriptor (choices for booleans and vocabularies), so OPC UA,
  BACnet, IO-Link and CAN work without forms of their own. Tailored OPC UA
  input stays in phase F.
- The layout follows Studio's pages: interfaces in a navigation drawer,
  the selected one on the page background with its protocol, endpoint and
  tabs *Properties*, *Connection* and *Security*, and the selected property
  in a details drawer with Studio's form sections and Apply. Row actions
  sit in a row menu. Opened from the AID view, the editor runs in a
  full-screen dialog without Studio's header (`openFullscreen('editor',
  { header: false })`): its bar is the dialog's header, with a close button,
  Escape and a prompt for unsaved changes. Studio's own full-screen button
  opens the read-only view with Studio's header.
- Not yet: HTTP headers, BACnet data types and IO-Link/CAN payload mappings
  (nested collections of terms) are kept but not edited; combo security
  schemes are left to the AAS editor.

**Phase C (2026-11-30).** The mapping editor, app version 1.2.0: the
module's page has the tabs *Interfaces* and *Mappings* (its sub-path, so
links and history keep the tab), and the AIMC view opens the same editor in
its full-screen dialog.

- Laid out as the interfaces editor: the mappings in a drawer, the selected
  one as a graph (Vue Flow, ADR 0034's pattern: Vuetify cards as nodes) or
  as a table, the selection in a details drawer. The graph is a form, not a
  drawing: fixed layout, no zoom or pan, fitted to its width. A line from a
  source to a target pairs them (the target takes the source's ID); the
  details drawer and the table do the same for the keyboard. A mapping
  with a Lua transformation draws every source into a Lua node and every
  target out of it; the script is shown and can be removed, editing it is
  phase D.
- `model/aimc-edit.ts` changes AIMC 2.0 drafts: mappings, sources and
  sinks, references, IDs (a renamed source renames its paired sink),
  pairing and unpairing, polling intervals, transformations, and the
  conversion of 1.0 in place. 1.0 content is read-only until converted.
- Sources and targets come from an element picker over any shell of the
  target (the shell's interface properties first), from suggestions by
  name (`model/targets.ts`: `power_total` fits `Power.Total`), or from
  *Create targets*, which writes new properties to a submodel of the shell
  (or a new one) right away and pairs them; the mapping itself is written
  with Save.
- Findings are checked with the resolved sources and targets
  (`validateAimcResolved`, shared with the view) and marked on the nodes.
- The views load without the editors: the editors, Vue Flow and the
  templates load when an editor opens.
- Blob values: the AAS API leaves them out of submodel reads unless asked
  (`extent=withBlobValue`), and Studio reads submodels without them, so a
  mapping's Lua script came without its text. The app reads each Blob that
  came without a value as an element (`fillBlobValues`; Studio's element
  read asks for Blob values). Studio's writes keep a Blob's value when one
  comes back without it, so saving never erased a script.
- Findings are a button with a menu in the bars and headers, never a
  banner, so nothing moves when they change; save conflicts ask in a dialog,
  import notes and created targets are Studio notifications. Polling is a
  button with a menu, as the time series view's auto refresh.
- Lua scripts show in Monaco, read-only for now (`LuaCode.vue`), set up as
  Studio's code views with Monaco's own Lua tokenizer. Its editor worker
  starts from a `blob:` URL (`?worker&inline`), so the manifest declares
  `sandbox.workers` (ADR 0038) from app version 1.2.0. Monaco loads only
  when a script is shown; without it, the script shows as plain text.

**Phase D (2026-11-30).** Transformations, with blocks or in Lua. App
version 1.3.0 declares `sandbox.webAssembly` for the test.

- A mapping gets a transformation from its menu (*Add transformation*): blocks
  that pass each source to the target with its ID. *Remove transformation*
  pairs by ID again. The mapping's toggle has a third view, *Transformation*,
  which the Lua node of the graph also opens; its test opens in the details
  drawer.
- Blocks (`model/lua-blocks.ts`): per target, a start (a source, sources
  combined by sum, average, minimum, maximum, all, any or number true, or a
  fixed value) and steps (scale, calculate with a number or source, convert
  units of one quantity, round, limit, absolute value, compare, invert, map
  values, change type). They compile to Lua that writes a target only while
  the sources it reads have values. The blocks are kept as JSON in a long
  comment at the top with a 32-bit FNV-1a hash of the code below it (it
  detects edits, it protects nothing, so no SHA-256 is needed). Code changed
  by hand no longer matches: the editor then offers *Back to blocks*, which
  writes the code again, or keeps the Lua.
- Lua: Monaco, editable, with the checks of `model/lua-check.ts` underlined
  and listed: what the sandbox forbids (`os`, `io`, `debug`, `package`,
  `require`, `load` and the like) is an error; what Lua 5.1 lacks (`//`,
  bitwise operators, `goto`, `utf8`, `math.type`, `<const>`) a warning. The
  same checks are mapping findings, along with blocks that read a missing
  source or targets the blocks do not write.
- Test: one input per source (a number, `true`/`false`, text, empty for
  nil), *Current values* for AAS sources, and the result per target, run
  again a moment after a change. `model/lua-run.ts` runs `aimc_main` in
  wasmoon 1.16 (Lua 5.4, MIT, 0.3 MB WebAssembly) without `io`, `os`,
  `package`, `require`, `load`, `dofile`, `debug` and `collectgarbage`, on a
  thread with a one-second instruction-hook limit (`pcall` and coroutines
  cannot catch it); it reports errors with
  their line, targets not written, values without a target, and global
  variables a script added (state a stateless DMP would not keep). In the
  app it runs in a worker from a `blob:` URL (`?worker&inline`) that is
  ended two seconds after the limit when a call outside Lua's instructions
  takes longer; where no worker starts, the test reports that and does not
  run.
- (Replaced in phase G, see its review fixes.) The module's page has the list drawer at full height and the bar to its
  right. The module declares `list` (ADR 0057), so Studio's bar shows the
  list's toggle, as for the AAS list; in the full-screen dialog and when the
  app runs on its own, the editor's bar starts with its own toggle. The bar
  holds the title, the tabs on the bar's lower edge, and a switcher (a button with a menu, as a project switcher) for the shell's
  descriptions or configurations, with *New* at the end of its menu.
- `test/apps/asset-interfaces-lua.test.ts` runs the Lua of every block in
  wasmoon and checks the portability rules, the sandbox, the time limit and
  the demo's hand-written scripts. CI runs Lua 5.4 only: no Lua 5.1 runtime
  fits the unit tests, so 5.1 is covered by the static check and by
  generated code that uses only 5.1 syntax and library functions.

**Phase E (2026-11-30).** The Node-RED export (`model/node-red.ts`), from the
mapping editor (*Node-RED* in its bar opens a dialog with what the flow
needs) and from the AIMC view (saved right away, with the notes as a
notification).

- One tab per mapping configuration. Sources by protocol: HTTP as `inject`
  and `http request` (the property's field taken from an object payload),
  MQTT as `mqtt in` with a shared broker config node, Modbus as
  `modbus-read` (`node-red-contrib-modbus`) with the registers decoded by the
  AID's payload type and word order, OPC UA as `OpcUa-Item` and
  `OpcUa-Client` (`node-red-contrib-opcua`), AAS elements read with the
  repository's API. Each source ends in a function node that names its
  value by SourceId. Other bindings get a placeholder node and a note.
- Pairs go straight from source to sink. With a transformation, a `join`
  builds the object of sources by SourceId (it sends on every update once all
  arrived) and a function node with one output per sink computes them.
  Blocks run as their JavaScript (`model/flow-js.ts`), which the tests run
  against the Lua of every block case. Hand-written or hand-edited Lua is
  kept in a comment node; its function node stops with an error until it is
  written in JavaScript.
- Sinks are written with `PATCH /submodels/{id}/submodel-elements/{path}/$value`
  as value-only JSON by the sink's value type. The repository's URL and token
  are the tab's environment variables, taken from the Node-RED process
  (`AAS_REPOSITORY_URL`, `AAS_TOKEN`); nothing from Studio is in the file.
  Node IDs are hashes of the mapping and role, so an export again gives the
  same flow.
- Sources without a polling interval are read every 10 s, with a note.
- Checked in Node-RED 4 (`nodered/node-red`), with Mosquitto and a mock of
  the PM-200's HTTP API under the demo AID's host names: the flow of the
  MQTT mapping and of the HTTP mapping (with blocks in place of its Lua)
  imports through the admin API without warnings and writes into the test
  environment's BaSyx repository: a plain MQTT number, a field of a JSON
  payload, and the rounded mean of three polled HTTP values through the
  join and the blocks' JavaScript; later messages update the targets. The
  Modbus and OPC UA nodes were not run (their contrib packages were not
  installed).

**Phase F (2026-11-30).** The OPC UA form, the translation and
accessibility pass, the user guide and the end-to-end tests.

- OPC UA properties are edited by node ID (`model/opcua.ts`,
  `OpcUaNodeField.vue`): namespace (index or URI, `ns=` or `nsu=`),
  identifier type and identifier, with the identifier checked for its type
  and the resulting href shown; what surrounds `id=` in the href is kept. An
  href that is no node ID stays text, and the validator warns about it
  (`opcuaNodeId`). The browse path stays the binding's term.
- `test/apps/asset-interfaces-ui.test.ts` keeps the seven locales complete:
  the same keys and placeholders in each, and every text the code asks for
  in English. It also checks that every icon-only button has a name and
  every clickable table row is reachable with Tab and chosen with Enter or
  Space. The property and mapping tables got that; severity icons got a
  name, decorative ones `aria-hidden`.
- The user guide is [docs/asset-interfaces.md](../asset-interfaces.md).
- `test/e2e/web/asset-interfaces.spec.ts` runs against the demo in the test
  environment: the AID and AIMC views, the Node-RED download and its
  notification, and on the shell's page in edit mode the OPC UA node ID
  form, a transformation added from the pairs with a unit step tested in
  Lua inside the app's sandboxed frame, and Discard. The demo shell of
  phase A made the open environment's shells 71; `apps.spec.ts` counts
  them and now expects 71.

**Phase G (2026-12-04).** Transformations as a flow in the mapping graph.

- `model/flow.ts` holds the graph (`basyx-studio-blocks/2`): block nodes with
  inputs that read a source or another node, and the targets with what they
  read. Editing returns new graphs (add, insert on a wire, remove, wire,
  move, arrange); a wire that would close a cycle is refused. `readFlow`
  (`model/flow-lua.ts`) shows the blocks only while the code below the
  header is what the graph compiles to, as a hash is no proof; a graph of
  more than 1,000 blocks, or a block with more than 100 inputs, is read as
  Lua. Version 1 (a chain per target, Studio 0.3.0) is still read and
  becomes a chain of nodes (`model/flow-v1.ts`, see the review fixes).
- `model/flow-lua.ts` writes the Lua, in the subset that Lua 5.1 to 5.4 run
  alike, with helpers only for the blocks used: JSON decoding and encoding
  (sorted keys, `null` as nil), plain split and replace, Modbus registers
  (float32 decoded arithmetically), hex. With `trace` it also returns each
  node's value for the test. `model/flow-js.ts` writes the same as
  JavaScript for Node-RED; `test/apps/asset-interfaces-flow.test.ts` runs
  both on the same inputs for every block.
- The graph draws blocks between sources and targets with a port per input;
  wires are drawn by dragging, a selected wire gets *Insert block*, blocks
  can be moved and *Arrange* lays them out by depth. The details drawer
  shows a block's inputs and settings (`FlowPanel.vue`, `BlockFields.vue`).
  The table lists the blocks with a field per input and per target. A pair
  without a transformation also offers *Insert block*, and *Add block* is
  there before the mapping has a transformation. Right-click menus on
  blocks, wires, the graph and the mappings list, and keys for delete, copy,
  cut, paste, duplicate and move (`MappingGraph.vue`, `blockClipboard` in
  `blocks.ts`); the graph fills the pane's height.
- With the test's inputs, the pane runs the traced Lua a moment after a
  change and shows each source's, block's and target's value on the graph
  and in the table.
- The Transformation view is the Lua code with its state; the per-target
  block editor of phase D (`BlockOutput.vue`) is gone.
- Known limits (before the review fixes below): text blocks count bytes, so substring, length and case are
  exact for ASCII only; JSON keys are sorted by byte (Lua) or UTF-16 unit
  (JavaScript), which agree within the Basic Multilingual Plane; hex reads
  at most 13 digits.

**Phase G review fixes (2026-12-06).** The page, the stored format and the
equivalence of Lua and JavaScript after two reviews.

- The page fits the shell's tab: the rail and the list drawer are gone, and
  the module no longer declares `list`. The title of the interface or
  mapping opens the list as a menu (`ListBar.vue`, a plain list with a
  search from seven entries); details, connection and security open in a
  side sheet over the page; *Add interface* opens a dialog in three steps
  (protocol and name, connection, security). The editors report their
  unsaved changes by interface or mapping, for Studio's leave dialog.
- The header of version 2 names the generator's revision
  (`basyx-studio-blocks/2 rev=1`, `generatorRevision` in `model/flow.ts`)
  instead of a hash. A change to the generated code raises it, and the old
  generator stays in `readFlow`'s table, so stored graphs still open as
  blocks. Version 1 is read again: `model/flow-v1.ts` is a frozen copy of
  0.3.0's generator, and `test/apps/fixtures/asset-interfaces/blocks-v1-studio-0.3.0.lua`
  is a script 0.3.0 wrote.
- Lua and JavaScript agree where they did not: an object or array where
  text is wanted is its JSON; part of text and length count characters (UTF-8
  sequences in Lua, code points in JavaScript); numbers are written as Lua
  5.1 writes them (`%.14g`, whole numbers below 10^15 as integers); a
  template's inputs are a table, so more than 60 load in Lua 5.1. A lone
  UTF-16 surrogate in a string literal is written as U+FFFD.
- What a key does in the graph and where a dropped wire's block is wired
  are pure functions in `editor/blocks.ts` (`keyAction`, `dropEnd`), with
  tests; the end-to-end test copies a block from its menu, pastes it with
  Ctrl+V and removes it from its menu.
- The unsaved dot is the shared alias `<v-badge-unsaved>` of the app kit,
  also on Studio's tabs. App version 1.1.0.
- Known limits: case is exact for ASCII only; JSON keys are sorted by byte
  (Lua) or UTF-16 unit (JavaScript), which agree within the Basic
  Multilingual Plane; hex reads at most 13 digits; in Lua 5.3 and later,
  scale and calculate on whole numbers near 2^63 wrap, and change type to
  number reads text such as `0xFFFFFFFFFFFFFFFF` as -1.
