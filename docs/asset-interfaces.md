<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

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
your setup, the mappings can be exported as a Node-RED flow. Where an
administrator binds Eclipse BaSyx DataLink to the infrastructure, the app
browses OPC UA servers, reads a property once and runs a mapping with live
data through DataLink, which connects to the devices
([below](#live-data-through-datalink)). How the app is built is in
[ADR 0056](adr/0056-asset-interfaces-configurator.md),
[ADR 0062](adr/0062-datalink-for-the-asset-interfaces-app.md) and the
[plan](development/asset-interfaces-plan.md).

## Where to find it

- **In a shell's submodels**, an AID or AIMC shows as an overview: the
  interfaces with their properties and addresses, or the mappings with their
  sources, targets and transformation. A button with a count lists what the
  checks found; choose a finding to see where it is. Where the infrastructure
  allows changes, *Edit* opens the editor in full screen.
- **As a tab of the shell**: *Asset Interfaces* next to *Overview* on a
  shell with an AID or AIMC. On other shells, the *+* button next to the
  tabs adds it, e.g. to create the first description. The switch at the
  start of the editor's bar chooses *Interfaces* or *Mappings*; *Add
  interface* or *Add mapping* sits next to it. The button at the end of the
  bar switches between the shell's descriptions or configurations and
  creates a new one from the IDTA template. The title of the interface or
  mapping on the page opens the list of all of them, with a search field
  once it has more than six entries. Details open in a side sheet over the
  page; a click beside it closes it. When the app is narrower than 1000 px,
  e.g. next to the shell list in a small window, the bar's buttons show
  their icons only.

Changes go to a draft. A dot in that list marks the interfaces and mappings
you changed, and a chip marks new and changed properties. *Save* writes the
submodel; if someone changed it in the meantime, Studio asks whether to
reload. *Discard* drops the draft. On the shell's tab, *Save* and *Discard*
are in Studio's bar, which also counts the changes; in the full-screen
editor they are in the editor's bar.
Saving with findings is allowed: a draft may be incomplete.
Before you leave the shell's page with unsaved changes, Studio asks whether
to leave them; closing the window asks too.

## Describing interfaces

1. Choose *Add interface* and the protocol. A dialog asks in three steps for
   the protocol and title, the connection and the security; *Create* adds the
   interface to the draft. HTTP, MQTT, Modbus and OPC UA have
   forms of their own; the other protocols of AID 1.2 (BACnet, IO-Link, SNMP,
   CAN) get a form from their binding's terms.
2. On *Connection*, enter the endpoint (`http://device:8080/api/`,
   `mqtt://broker:1883`, `modbus+tcp://device:502/1/`, `opc.tcp://device:4840`)
   and the protocol's settings for the whole endpoint.
3. On *Security*, define the schemes the endpoint needs (basic, bearer, API
   key, …) and choose the ones it requires. Passwords and tokens never go into
   an AID; it only says which kind of credential a client needs.
   An OPC UA interface also offers the binding's two schemes: the *secure
   channel* (`uav_channelsec`) with its security mode (None, Sign,
   SignAndEncrypt) and security policy (None, Basic256Sha256,
   Aes128_Sha256_RsaOaep, Aes256_Sha256_RsaPss, or the policy's URI), and the
   *user authentication* (`uav_authentication`) with its user identity token
   (anonymous, username, certificate, issuedtoken). An endpoint usually
   requires both. DataLink logs in with a username only over SignAndEncrypt
   and supports no certificate or issued tokens yet.
   Later, the interface's page shows both as summaries; *Edit* opens them in
   a side sheet.
4. Under *Properties*, add the values the asset offers. Each has a name, a type,
   a unit (UN/CEFACT codes such as `V`, `Cel`, `kWh`) and *Where the value
   is*:
   - **HTTP**: the path below the endpoint and the method;
   - **MQTT**. Enter the topic, QoS and retain flag. For Sparkplug B,
     select `application/vnd.sparkplug.b` and enter the exact metric name,
     for example `Room/Temp`. Studio adds the string property
     `sparkplug_metric` to the form. Use a scalar property and subscribe to
     `spBv1.0/plant/DDATA/edge/boiler`. DataLink learns aliases from DBIRTH.
     A new subscription, including *Read once*, needs a birth before it
     can read alias-only data. For a target, publish to
     `spBv1.0/plant/DCMD/edge/boiler` with QoS 0 and retain off. Use a device
     that accepts commands by name. DataLink sends `number` as Double,
     `integer` as Int64, `boolean` as Boolean and `string` as String.
   - **Modbus**: the register address (`40001?quantity=2` for two registers),
     the function, the entity and the payload type with its byte and word
     order;
   - **OPC UA**: the node, as namespace (an index such as `2` or the
     namespace URI), identifier type (numeric, string, GUID, opaque) and
     identifier, which the form writes as `?id=ns=2;s=Device.Temperature`,
     and the browse path. An address that is no node ID stays text, with a
     warning;
   - **MTConnect** (BaSyx extension). Use AID 1.2 with a DataLink build
     that includes [MTConnect support](https://github.com/eclipse-basyx/basyx-datalink/issues/49).
     Enter the agent base, such as `https://agent.example.org/OKUMA`.
     Choose `nosec` or HTTP Basic with credentials configured in DataLink.
     From the agent's `/probe` response, copy the exact data item ID into
     **Data item ID** (`mtconnect_dataItemId`). For example, use `LS1speed`
     for a spindle speed of type `number`. DataLink polls the XML at
     `/OKUMA/current` and skips `UNAVAILABLE` observations. Use top-level
     scalar properties as sources only. Changes between polls can be lost.
   - **CAN** (AID 1.2). Use a build with
     [CAN support](https://github.com/eclipse-basyx/basyx-datalink/issues/45).
     Choose `nosec`. DataLink ignores the base URL. Its operator routes
     each ID in `devices.can` to a Linux SocketCAN bus or a socketcand
     gateway over TCP. Enter a frame ID such as `can://0x123`.
     Give each signal a byte offset from zero and a length of 1–8 bytes.
     For several signals, create an object and use **Add a nested property**
     for each signal. Studio maps them on the object's form.
     A number or integer adds the value offset to the unsigned wire value.
     For a string, map each code to a unique label. Booleans use 0 and 1.
     DataLink checks whether a signal fits the configured Classical CAN or
     CAN FD frame. Read once waits for the next matching frame.
   - **EtherNet/IP** (BaSyx extension). Use AID 1.2 with a DataLink build
     that includes [EtherNet/IP support](https://github.com/eclipse-basyx/basyx-datalink/issues/47).
     Set the base to `enip://plc` (TCP 44818) and use `nosec` on a trusted
     network. Leave the slot empty for a direct connection or enter the
     backplane slot (0–255). For each property select the CIP type, then
     enter either a Logix tag such as `Line[2].Speed` (`REAL`, number)
     or the decimal class, instance and attribute from the device manual.
     Leave the href empty. DataLink polls one scalar at a time using explicit
     messaging. The array name and its first element count as the same
     target. Individual bits of packed Logix BOOL arrays are unsupported.
     Device writes require a matching DataLink allow rule.
   - **Siemens S7** (BaSyx extension). Use AID 1.2 with a DataLink build
     that includes [S7 support](https://github.com/eclipse-basyx/basyx-datalink/issues/46).
     Choose `nosec`, enter `s7://plc.example.org` (TCP port 102) and set
     the rack (0–7) and slot (0–31) from the PLC configuration. S7-1200
     and S7-1500 require PUT/GET access. Use a standard, non-optimized
     data block on a trusted network. For a temperature at DB1.DBD40,
     choose property type `number`, area `DB`, data block 1, byte offset
     40 and S7 type `REAL`. For `I`, `Q` or `M`, omit the block number.
     Use `boolean` with `BOOL` and bit 0–7, or `string` with `STRING` and
     the declared ASCII capacity (1–254). Integer types use `integer`
     or `number`. The form needs no href. Use the same address for a
     polled source or a target permitted by `devices.writes.allow`.
   - **BACnet/IP**. Use AID 1.2 and declare the BACnet binding.
     Choose `nosec`. Set the base to `bacnet://1234` if
     the operator maps device 1234 in DataLink's `devices.bacnet`, or to
     a host such as `bacnet://heater.local`. For analog value 1, use
     `/2,1/85` and type `number`. Choose `ReadProperty` for polling,
     `SubscribeCOV` for changes to a present value or `WriteProperty`
     for a separate target. Set `bacv_hasDataType` to `Real` for this
     target. The field writes the collection's supplemental semantic ID.
     The editor checks existing enumeration maps and keeps them when
     editing other fields. DataLink resolves the peer and checks access.
   - **IO-Link**: the device or parameter in the REST API of the IO-Link
     master (`/iolink/v1/devices/master1port2`, or
     `…/parameters/{index or name}[/subindices/{subindex}]`, below an
     endpoint `iolink.http://master` or `iolink.https://master`, or an
     absolute href at such a master where the endpoint has none), the method
     (`GET`, `POST`), the access rights (`R`, `W`, `RW`, also `RO` and `WO`,
     without case) and where the value is in the payload: `iolv_type`, the
     byte and bit offsets and lengths, and enumerated values. A `complex`
     property places its nested properties with `iolv_payloadMapping`.
     Warnings name what keeps DataLink from reading or writing a property:
     a method or access rights that neither read nor write, a `complex`
     property without nested properties, a write-only datapoint inside a
     larger payload, an `iolv_type` it does not decode (it takes `BooleanT`, `UIntegerT`,
     `IntegerT`, `Float32T`, `StringT`, `uint8` to `uint64`, `int8` to
     `int64`, `UInteger8` to `UInteger64`, `Integer8` to `Integer64`,
     `float32`, `boolean` and `string`, without case), offsets and lengths
     that do not fit the type, enumerated values that are no numbers with a
     text or use one twice, a property type that does not fit what the
     datapoint decodes to, a nested property without an
     `iolv_payloadMapping` entry, `iolv_referenceToCondition`, an address
     that names no device or parameter, and an endpoint other than
     `iolink.http` or `iolink.https`, such as `iolink.profinet`.

   Objects can have nested properties. A property's row menu moves,
   duplicates or removes it; the details open on the right and change with
   *Apply*.

**Imports**:

- a W3C WoT **Thing Description** (JSON or JSON-LD): *Import a Thing
  Description* at the end of the *Add interface* menu adds one interface per
  protocol its forms use. The first form determines the protocol. For
  MTConnect, Studio takes the first supported read form with a
  `mtconnect:dataItemId`. Use a single Basic login per interface.
  Studio reports skipped properties that require another login, custom
  headers or write-only access. Check any conflicting addresses before
  using **Read once**.
- a **Modbus register list**: *Import* in the *Properties* of a Modbus
  interface reads a CSV with a header row naming at least `name` and
  `address` (also `register`, `offset`), and optionally `quantity`, `type`,
  `unit`, `title` and `function`, separated by `,`, `;` or tabs. Types such
  as `float32`, `uint16`, `int64` or `DINT` are written as XML Schema types
  (`xsd:float`, `xsd:unsignedShort`, `xsd:long`, `xsd:int`), and without a
  `quantity` column a property gets as many registers as its type needs;
- **MQTT topics**: *Import* in the *Properties* of an MQTT interface
  reads one topic per line.

Each import shows what it will add, and which lines it left out, before it
writes. **Export**: *Thing Description* in an interface's header saves it as
a Thing Description.

Elements the app does not know, such as terms of other bindings, are kept
as they are when you save.

## Mapping values to the shell

Under *Mappings*, each mapping has **sources** (properties of an AID, or
any element of any shell) and **targets** (elements of any shell that hold a
value), shown as a graph or as a table.

- *Add sources* and *Add targets*, at the top right of the graph or in its
  right-click menu, open a picker that lists the shell's AID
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
- **Polling**: protocols that do not push changes (HTTP, MTConnect, Modbus, EtherNet/IP, S7, OPC UA
  reads) are read at an interval: the mapping's default, or a source's own.
  MQTT delivers changes itself.
- AIMC 1.0 content opens read-only; *Convert to 2.0* converts it in the
  draft.
- **Current values**: AAS sources and targets show the value they hold,
  e.g. `Power.Total · OperationalData · 1830.5`. While Studio's
  *Auto-refresh* is on (*Settings*, or the button above the submodel tree),
  the graph, the table and the AIMC overview read these values again at its
  interval, so you see what a Data Mapping Processor writes. Your draft of
  the mappings stays as it is. With auto-refresh off, in a view of a past
  date, while the tab or the details drawer is not open, or when a read
  fails, the values stay as they were read.
  AID properties show no value: Studio never reads the device. With a
  bound DataLink, *Run with live data* shows them once
  ([below](#live-data-through-datalink)).

### Writing to assets

A target can also be a property of an AID interface: the mapping then
writes to the device
([ADR 0064](adr/0064-writing-to-assets-in-the-asset-interfaces-app.md)).
Studio itself never writes to a device; a Data Mapping Processor such as
BaSyx DataLink does, once its operator allows writes to the interface.

- For CAN, *Add targets* also offers nested signals. The operator must
  allow the bus and property and supply a complete frame template. Each
  write replaces the selected bytes in that template. Check the full
  hexadecimal payload in a dry run. Studio checks frame conflicts on the
  same interface. DataLink also knows the operator's physical routes.
- *Add targets* lists, after the AAS elements, the interface properties
  that can be written: top-level properties of type `boolean`, `integer`,
  `number` or `string`, without `const`, whose form writes (HTTP `PUT`,
  `POST` or `PATCH`, MQTT `publish`, a Modbus write function or a `Coil` or
  `HoldingRegister` entity, a valid EtherNet/IP or S7 address, any OPC UA property, BACnet with
  `WriteProperty` and a compatible scalar type, SNMP without
  `snmpv_pduType` or with `SetRequestPDU`, IO-Link with `iolv_accessRights`
  `W`, `WO` or `RW` and `POST` or no `iolv_method`). SNMP writes no
  `boolean` and only with SNMPv1 or SNMPv2c (`snmpv_version`, else
  `protocolVersion`). An IO-Link target must cover the whole payload, with
  no byte offset or bit length, since the other bits may belong to another
  writer, such as the other valves of a valve block.
  An IO-Link `boolean` target sets every bit of its bytes (`true` is `0xff`),
  so on a byte that drives eight valves it switches all eight; the mapping
  warns about it. To set one valve, write the whole byte from an `integer`
  property with `iolv_type` `uint8`, or `UIntegerT` and `iolv_byteLength` 1.
  Once a mapping has a
  target, it offers only targets of the same kind: a mapping writes to
  devices or to the AAS, not both.
- The mapping's findings name targets that cannot be written, and two
  targets of one property without *Write in order*. As in DataLink, two
  Modbus, EtherNet/IP, S7, OPC UA, BACnet, SNMP or IO-Link properties that write the same coil or
  register, node, OID or datapoint of a device count as one. A property
  written over OPC UA without channel security gets a warning: anyone on
  the network path can change the value. So does every property written
  over SNMP: SNMPv1 and SNMPv2c send the community in clear text.
- *Write in order* sets `orderRelevant` of the mapping's Sinks list: the
  targets are written in their order, which the details of a target change,
  and two targets may write the same property, such as for a pulse.
- Writing to assets is a BaSyx extension of AIMC 2.0 and AID 1.2. Other
  Data Mapping Processors may refuse such a mapping.

Drag the empty graph to move it. Scroll with Ctrl held, or pinch on a
trackpad, to zoom it.

The table is the graph's keyboard alternative: rows are reached with Tab and
selected with Enter or Space.

## Transformations

A mapping can compute its targets from all its sources, for example an
average of three phases, a unit conversion, a value read from a JSON
message, or a status text from a code. Add a block with *Add block* at the
top right of the graph or in its right-click menu, or put one on a line
between a source and its target with *Insert block*. The mapping then gets a
transformation: each source is wired to the target with its ID, and the
blocks go between them. *Remove transformation* in the mapping's menu goes
back to pairs by ID.

- **Blocks** are nodes in the graph, with a port per input on the left and
  their result on the right; ports are dots. Drag a wire from the dot on
  the right of a source or a block to the dot of an input or a target (it
  snaps to a dot nearby), or click one dot and then the other. Let a wire go
  on the empty graph to pick a block there, wired to where the wire
  started. Select a
  wire and choose *Insert block* to put a block on it, or add one with
  *Add block* and wire it. Selecting a block opens its settings on the
  right, with what each input reads; *Remove block* connects what it read
  to what it fed. Blocks can be moved; *Arrange* puts them in columns again.
- A right click on a block, a wire or the empty graph opens its actions:
  details, copy, cut, duplicate and remove for a block, insert block and
  disconnect for a wire, and add block, add sources, add targets, paste and
  arrange on the graph. A block added or pasted from there goes where you
  clicked.
  Where the mappings can be changed, a right click on a mapping in the
  list duplicates or removes it, or removes its transformation.
- Keys in the graph act on the selected block or wire: Delete or Backspace
  removes it, Ctrl+C, Ctrl+X, Ctrl+V and Ctrl+D (Cmd on macOS) copy, cut,
  paste and duplicate a block, the arrow keys move it (with Shift further),
  and Escape clears the selection. Ctrl+V pastes at the pointer.
- The blocks by family:
  - Values: fixed value, map values, change type.
  - Math: combine (sum, average, minimum, maximum, largest deviation from the average, all, any, number true),
    scale, calculate, convert unit, round, limit, absolute value.
  - Code: Lua function, your own Lua code for what the other blocks do
    not cover. The code is the body of a function: its inputs are `in1`, `in2`
    and so on, and what it returns is the block's value
    (`return math.max(in1, in2) - in3`). The checks of the *Transformation*
    view mark its lines too, a syntax error shows at its line as you type,
    and an error while the test runs shows on the block in the graph.
  - Logic: compare, invert, if then else, fallback.
  - Text: template (`{1} °C`), part of text, split, trim, upper or lower
    case, contains, starts or ends with, replace, length. Part of text and
    length count characters; upper and lower case change ASCII letters
    only.
  - JSON: read JSON, get a value by its path (`data.values[0]`), build an
    object, write JSON. A target that receives an object or array gets its
    JSON text.
  - Registers and bytes: one or two Modbus registers as int16, uint16,
    int32, uint32 or float32 in either word order, a bit of an integer, hex
    text as a number.
- A block computes only while its inputs have values; an input it needs that
  is not wired is marked on the block and listed as a warning. Calculate,
  compare, contains and fallback use the number or text in their settings
  where their second input is not wired.
- The table lists the blocks between the sources and the targets, with a
  field per input and per target for what it reads: the graph's keyboard
  alternative.
- **Lua**: the blocks write Lua, the language the AIMC standard uses, and a
  Data Mapping Processor runs only the Lua. The view switch's third view,
  *Transformation*, shows it, and you can edit it there. Lines that use
  something a transformation may not (files, the operating system, loading
  code) are errors; features of Lua 5.2 and later (`//`, bitwise operators,
  `goto`, `utf8`, `<const>`) are warnings, because a processor may run Lua
  5.1. Once you change the Lua by hand, the blocks no
  longer match it: *Back to blocks* writes the Lua again from them and drops
  your change, or you keep the Lua, which the graph then shows as one node.
- **Test**: *Test* opens it on the right. Enter a value per source (a
  number, `true` or `false`, text, or empty for a source without a value)
  or take the current values of AAS
  sources. The test runs again as you type and shows each target's value,
  targets the script did not write, values without a target, errors with
  their line, and global variables a script keeps between runs (a processor
  may start each run afresh). It runs in Lua 5.4 in your browser, without
  files, the operating system or loading code, and stops after one second.
  With blocks, the graph and the table also show each source's, block's and
  target's value for these inputs, after the test is closed too.

## Live data through DataLink

Where the infrastructure has a DataLink bound to the app
([deployment guide](deployment/README.md#basyx-datalink-for-the-asset-interfaces-app))
and you may change the shell, the editor offers three more actions. Each
one is a single call when you click; nothing repeats on its own, also not
with auto-refresh on. Without a bound DataLink the editor works as
described above.

- **Browse**, in the properties of an OPC UA interface whose endpoint is an
  `opc.tcp://` address and whose security is `nosec`, `uav_channelsec` or
  `uav_authentication`: DataLink lists the nodes
  below the Objects folder, one level per click on an object. Tick the
  variables you want and choose *Add*. Each becomes a property with its node
  as the href (`?id=ns=2;s=Device.Temperature`), its browse path
  (`uav_browsePath`) and the type DataLink suggests; variables DataLink
  cannot read get no type. An interface with `nosec` is browsed as the
  editor holds it, saved or not. Any other is browsed as saved, with its
  security and the credential bound to it, as a plan connects; with unsaved
  changes the editor asks to save first.
- **Browse**, in the properties of an MQTT interface whose endpoint is an
  `mqtt://`, `tcp://` or `mqtts://` address and whose security is `nosec` or `basic`:
  enter a topic
  filter (`#`, every topic, by default) and choose *List topics*. DataLink
  listens for 5 seconds and lists the topics that get a message meanwhile,
  retained messages included, at most 1000 and none longer than 1024 bytes;
  topics without a message in that time are missing. Tick the topics you
  want, from one listing or several, and choose *Add*. Each becomes a
  subscribed property named by the topic's last level, with the topic after
  a `/` as the href (`/pm200/power`), and the type and content type DataLink
  suggests from the payloads; JSON payloads get `application/json`, so the
  property does not take a different content type from the interface.
  As for OPC UA, an interface with `basic` is browsed as saved, with the
  credential bound to it. An `mqtts://` broker needs a DataLink version
  after 0.3.0; DataLink checks its certificate with the system's CAs, or
  with those its operator configured instead.
  Listing topics needs a DataLink with admin API 0.4.0 or later, and
  browsing an interface with security 0.5.0 or later.
- **Read once**, in the details of a property: DataLink reads the property
  of the saved description and the value shows below the button. With
  unsaved changes the editor asks to save first. Apply or discard the
  property's own changes before reading. DataLink reads HTTP, MQTT and
  Modbus properties, OPC UA properties of the interface itself, not
  nested ones, where the interface can be browsed, and SNMP properties of
  the interface itself that are not `boolean`, `object` or `array`, with
  SNMPv1 or SNMPv2c and without `snmpv_pduType` or with `GetRequestPDU`,
  CAN signals including nested ones, EtherNet/IP and S7 properties with a valid address, scalar MTConnect data items,
  BACnet properties with a read service (one-off reads use `ReadProperty`),
  and IO-Link properties, also nested ones, with `iolv_accessRights` `R`,
  `RO` or `RW` (or none) and `GET` or no `iolv_method`, whose datapoint
  DataLink decodes, without the warnings above.
  DataLink sends the SNMP community it has bound to the interface's `psk`
  scheme, and `public` with `nosec`. Other properties have no
  *Read once*.
- **Run with live data**, in the mapping's controls: DataLink reads each
  source once, runs the mapping as the editor holds it, saved or not, and
  answers what each target would get, without writing. The graph and the
  table show each value; a source DataLink could not read, or a value that
  does not fit its target, is marked with its error, and the errors are
  listed above the graph. A change to the
  mapping clears the values. DataLink reads the saved description of the
  interfaces; the page asks before it leaves unsaved interfaces, so the
  mapping always runs against the saved ones. The Lua test stays for runs
  with values you enter.
  For a mapping that writes to assets, a dialog first shows the values of
  its AAS sources, filled from what the app read; change them as in the Lua
  test. DataLink takes them, reads the device sources and answers with the
  request it would send to each device: method and URL, Modbus function and
  registers, OPC UA node and data type, MQTT topic, SNMP agent, OID and
  type, or the URL of the IO-Link master, with the payload.
  Nothing is sent to a device.

Where a DataLink is bound, the AIMC overview and the mapping editor also
show its **status** of each saved mapping, whether or not you may edit:
the plan's state since when, why it fails or is invalid, and for each
target on a device the last value and its result (written, sent, refused
with the device's answer, failed, unknown or loop), and a value waiting to
be written. It is read again at the pace of Studio's auto-refresh. The
status needs the role `datalink-viewer`. A mapping the answering DataLink
does not run shows as such; with several DataLink replicas, another one
may run it.

When DataLink cannot answer, the editor says why: DataLink is busy (it runs
four of these calls at a time), you lack the role `datalink-device`, the
device's address is not on DataLink's allowlist (browse and read), or the
mapping has findings that keep DataLink from running it. Other errors show
DataLink's message. An answer the editor cannot use, such as a proxy's
page, shows its HTTP status.

DataLink reads the descriptions and the mappings' references with its own
access to the AAS servers, not with yours. With the role `datalink-device`
you can read the device values behind any description DataLink can read,
also one the AAS server would not show you. The
[deployment guide](deployment/README.md#basyx-datalink-for-the-asset-interfaces-app)
says where to give the role.

## Reading data quality

A running MQTT subscription can outlive its publisher. Expand a saved
mapping to see what the answering DataLink replica reported. In the example
at `https://datalink.plant.example:8081/mappings`, `power_total` has been
silent for 12 seconds. Its five-second silence limit has passed. The last
value, 1830.5, stays visible. The meter also reports energy. An unchanged
energy reading arrived one second ago.

[Light theme](assets/data-quality/after-light.png) ·
[Dark theme](assets/data-quality/after-dark.png) ·
[Earlier status panel in light](assets/data-quality/before-light.png) and
[dark](assets/data-quality/before-dark.png) themes

- The plan state describes the mapping. A reply confirms that DataLink
  answered. The API does not establish a connection to the device.
- Each source has a last usable value. A failed read has separate times,
  error and native quality. OPC UA can report Good, Uncertain or Bad with
  the full status code. Plain MQTT text has no native quality. A device
  fault can itself be a valid reading.
- Source and server times come from the device protocol. Receipt is when
  DataLink received the observation. Runner is when the mapping got it.
  The age and limit for a breach come from DataLink at the last refresh.
  Otherwise Studio can only show elapsed time since receipt on its clock.
  Missing times, limits and quality stay unknown.
- Follow the input IDs for each output. DataLink reports direct pairs,
  verified dependencies or all possible contributors. A blocked output
  shows the reason, such as `stale`, `rejectedQuality` or `evaluationError`.
  Fresh at evaluation describes that decision. Delivery, retry and optional
  companion publication have separate outcomes. A send can lack a device
  acknowledgement. Older versions can omit some or all of these fields.

### Snapshots in the shell Overview

The optional [BaSyx DataQuality 1.0 proposal][profile] records an observation
and its own value. The [example instance][example] includes a reference to
`Channels[0].Reading` in `https://example.org/meter/β?slot=1#lab`.
Open a shell that references both submodels. Turn on auto-refresh for live
numeric values or pin the Property. The Overview reads each companion and
matching target submodel through Studio. It never follows a reference as
a network address. Without a companion, the ordinary cards work as before.

[Light theme](assets/data-quality/overview-light.png) ·
[Dark theme](assets/data-quality/overview-dark.png)

The reading and snapshot both show 22. They could come from different
observations. Only the snapshot carries a quality and deadline. At
12:00:05 UTC the local clock reaches that deadline, even with refresh off
or an offline AASX. Studio has no bound on clock error, so it leaves
validity unverified before expiry. A later equal observation can extend
the deadline only when the producer confirms it in the record.

The submodel identifier, case-sensitive path, list positions and concrete
types must match exactly. Duplicate bindings, a filtered record, a failed
read or a changed target invalidate the evidence. A lexical difference
is shown as inconsistent. A missing permission on the original withholds
the snapshot. The mapping API alone supplies no exact Property address.

### Policy authoring

The operator configures silence, source age, quality and input skew in
DataLink. The panels display reported settings read-only. Editing them
would require an authorized API that persists changes. An AIMC polling
interval controls how often a device is read. It sets no lifetime.

[profile]: https://github.com/eclipse-basyx/basyx-datalink/blob/b42b6b264a5254574a9cf9771a24df8c0c18eabd/docs/data-quality.md
[example]: https://github.com/eclipse-basyx/basyx-datalink/blob/b42b6b264a5254574a9cf9771a24df8c0c18eabd/examples/dataquality/instance.json

## Running mappings with Node-RED

*Node-RED* in the mapping editor's bar, or the export icon of the AIMC
overview, saves the mappings as a Node-RED flow, one tab per mapping:

- sources are read with HTTP requests, MQTT subscriptions, Modbus reads
  (`node-red-contrib-modbus`) or OPC UA reads (`node-red-contrib-opcua`); AAS
  sources with the repository's API;
- block transformations run as JavaScript that computes what their Lua
  computes; a transformation written in Lua, or with a Lua function block, is
  kept in a comment, and its node stops with an error until you write it in
  JavaScript;
- targets are written with the Submodel Repository API
  (`PATCH …/submodel-elements/{path}/$value`);
- mappings that write to assets are left out, and the export dialog lists
  them: a flow would write to every device without an operator allowing it.

The flow reads the repository's address and an optional bearer token from
the environment variables `AAS_REPOSITORY_URL` and `AAS_TOKEN` of the
Node-RED process, so the file holds no address or secret from Studio. Install
the named contrib packages (*Manage palette*) before you import the file
(*Import* in Node-RED's menu). The export dialog lists what the flow needs and
what it could not carry over. Treat the flow as a starting point: contrib
nodes change their options between versions.

## Permissions

The app asks to read and write AAS content, to navigate within Studio, to
show notifications, to save files and to call its connection `datalink`
(the operations `browse`, `read`, `dryRun` and `listMappings` of DataLink's
admin API). Its
sandbox allows workers and WebAssembly, for the code editor and the Lua
test. It has no access to the network beyond Studio: Studio's server calls
DataLink, and only where an administrator binds one.
