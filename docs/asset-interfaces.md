# Describing and mapping asset interfaces

The *Asset Interfaces* app, bundled with BaSyx Studio, works with two IDTA
submodels of a shell:

- the **Asset Interfaces Description** (AID, IDTA 02017, version 1.2): how the
  asset's data is reached, as interfaces for HTTP, MQTT, Modbus, OPC UA and the
  other protocols of AID 1.2, each with its endpoint, security and properties;
- the **Asset Interfaces Mapping Configuration** (AIMC, IDTA 02027, version
  2.0): which of those properties go to which elements of the shell, and how
  they are transformed on the way.

Studio describes and configures; it never connects to the asset, a broker or
a device named in an AID. A *Data Mapping Processor* runs the mappings: a
separate service that reads the AID and AIMC of a shell. Until one runs in
your setup, the mappings can be exported as a Node-RED flow. How the app is
built is in [ADR 0056](adr/0056-asset-interfaces-configurator.md) and the
[plan](development/asset-interfaces-plan.md).

## Where to find it

- **In a shell's submodels**, an AID or AIMC shows as an overview: the
  interfaces with their properties and addresses, or the mappings with their
  sources, targets and transformation. A button with a count lists what the
  checks found; choose a finding to see where it is. Where the infrastructure
  allows changes, *Edit* opens the editor in full screen.
- **As a tab of the shell**: *Asset Interfaces* next to *Overview* on a
  shell with an AID or AIMC. On other shells, the *+* button next to the
  tabs adds it, e.g. to create the first description. The editor has the
  tabs *Interfaces* and *Mappings*. The button beside
  the tabs switches between the shell's descriptions or configurations and
  creates a new one from the IDTA template. The button at the start of the
  editor's bar shows or hides the list of interfaces or mappings.

Changes go to a draft. *Save* writes the submodel; if someone changed it in
the meantime, Studio asks whether to reload. *Discard* drops the draft.
Saving with findings is allowed: a draft may be incomplete.
Before you leave the shell's page with unsaved changes, Studio asks whether
to leave them; closing the window asks too.

## Describing interfaces

1. Choose *Add interface* and the protocol. HTTP, MQTT, Modbus and OPC UA have
   forms of their own; the other protocols of AID 1.2 (BACnet, IO-Link, SNMP,
   CAN) get a form from their binding's terms.
2. On *Connection*, enter the endpoint (`http://device:8080/api/`,
   `mqtt://broker:1883`, `modbus+tcp://device:502/1/`, `opc.tcp://device:4840`)
   and the protocol's settings for the whole endpoint.
3. On *Security*, define the schemes the endpoint needs (basic, bearer, API
   key, …) and choose the ones it requires. Passwords and tokens never go into
   an AID; it only says which kind of credential a client needs.
4. On *Properties*, add the values the asset offers. Each has a name, a type,
   a unit (UN/CEFACT codes such as `V`, `Cel`, `kWh`) and *Where the value
   is*:
   - **HTTP**: the path below the endpoint and the method;
   - **MQTT**: the topic, QoS and retain flag;
   - **Modbus**: the register address (`40001?quantity=2` for two registers),
     the function, the entity and the payload type with its byte and word
     order;
   - **OPC UA**: the node, as namespace (an index such as `2` or the
     namespace URI), identifier type (numeric, string, GUID, opaque) and
     identifier, which the form writes as `?id=ns=2;s=Device.Temperature`,
     and the browse path. An address that is no node ID stays text, with a
     warning.

   Objects can have nested properties. A property's row menu moves,
   duplicates or removes it; the details open on the right and change with
   *Apply*.

**Imports**:

- a W3C WoT **Thing Description** (JSON or JSON-LD): *Import a Thing
  Description* at the end of the *Add interface* menu adds one interface per
  protocol its forms use;
- a **Modbus register list**: *Import* on the *Properties* tab of a Modbus
  interface reads a CSV with a header row naming at least `name` and
  `address` (also `register`, `offset`), and optionally `quantity`, `type`,
  `unit`, `title` and `function`, separated by `,`, `;` or tabs. Types such
  as `float32`, `uint16`, `int64` or `DINT` are written as XML Schema types
  (`xsd:float`, `xsd:unsignedShort`, `xsd:long`, `xsd:int`), and without a
  `quantity` column a property gets as many registers as its type needs;
- **MQTT topics**: *Import* on the *Properties* tab of an MQTT interface
  reads one topic per line.

Each import shows what it will add, and which lines it left out, before it
writes. **Export**: *Thing Description* in an interface's header saves it as
a Thing Description.

Elements the app does not know, such as terms of other bindings, are kept
as they are when you save.

## Mapping values to the shell

On the *Mappings* tab, each mapping has **sources** (properties of an AID, or
any element of any shell) and **targets** (elements of any shell that hold a
value), shown as a graph or as a table.

- *Add sources* and *Add targets* open a picker that lists the shell's AID
  properties first and lets you browse other shells and their submodels.
- Targets are a Property, Range, MultiLanguageProperty, Blob, File or
  ReferenceElement.
- **Pairs by ID**: without a transformation, a source writes to the target
  with the same ID. Draw a line from a source to a target, choose the
  partner in the details on the right, or use *Add pair*. Selecting a source
  suggests targets whose names fit it (`power_total` fits `Power.Total`).
- *Create targets* adds a property to a submodel of the shell (or a new
  one) for every source without a target, with a fitting value type, and
  pairs them.
- **Polling**: protocols that do not push changes (HTTP, Modbus, OPC UA
  reads) are read at an interval: the mapping's default, or a source's own.
  MQTT delivers changes itself.
- AIMC 1.0 content opens read-only; *Convert to 2.0* converts it in the
  draft.

The table is the graph's keyboard alternative: rows are reached with Tab and
selected with Enter or Space.

## Transformations

A mapping can compute its targets from all its sources, for example an
average of three phases, a unit conversion or a status text from a code.
Choose *Add transformation* in the graph, between the sources and the
targets, or in the mapping's menu; the view switch gets a third view,
*Transformation*, and its test opens on the right.

- **Blocks**: per target, where its value starts (a source, sources
  combined by sum, average, minimum, maximum, all, any or number true, or a
  fixed value), then steps from top to bottom: scale, calculate, convert
  unit, round, limit, absolute value, compare, invert, map values, change
  type. A target is written only while the sources it reads have values.
- **Lua**: the blocks write Lua, the language the AIMC standard uses, and a
  Data Mapping Processor runs only the Lua. Under *Lua* you see and can edit
  it. Lines that use something a transformation may not (files, the
  operating system, loading code) are errors; features of Lua 5.2 and later
  (`//`, bitwise operators, `goto`, `utf8`, `<const>`) are warnings, because a
  processor may run Lua 5.1. Once you change the Lua by hand, the blocks no
  longer match it: *Back to blocks* writes the Lua again from them and drops
  your change, or you keep the Lua.
- **Test**: enter a value per source (a number, `true` or `false`, text, or
  empty for a source without a value) or take the current values of AAS
  sources. The test runs again as you type and shows each target's value,
  targets the script did not write, values without a target, errors with
  their line, and global variables a script keeps between runs (a processor
  may start each run afresh). It runs in Lua 5.4 in your browser, without
  files, the operating system or loading code, and stops after one second.

## Running mappings with Node-RED

*Node-RED* in the mapping editor's bar, or the export icon of the AIMC
overview, saves the mappings as a Node-RED flow, one tab per mapping:

- sources are read with HTTP requests, MQTT subscriptions, Modbus reads
  (`node-red-contrib-modbus`) or OPC UA reads (`node-red-contrib-opcua`); AAS
  sources with the repository's API;
- block transformations run as JavaScript that computes what their Lua
  computes; a transformation written in Lua is kept in a comment, and its node
  stops with an error until you write it in JavaScript;
- targets are written with the Submodel Repository API
  (`PATCH …/submodel-elements/{path}/$value`).

The flow reads the repository's address and an optional bearer token from
the environment variables `AAS_REPOSITORY_URL` and `AAS_TOKEN` of the
Node-RED process, so the file holds no address or secret from Studio. Install
the named contrib packages (*Manage palette*) before you import the file
(*Import* in Node-RED's menu). The export dialog lists what the flow needs and
what it could not carry over. Treat the flow as a starting point: contrib
nodes change their options between versions.

## Permissions

The app asks to read and write AAS content, to navigate within Studio, to
show notifications and to save files. Its sandbox allows workers and
WebAssembly, for the code editor and the Lua test. It has no access to the
network beyond Studio.
