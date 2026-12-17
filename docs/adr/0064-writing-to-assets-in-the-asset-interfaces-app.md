<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# 0064: Writing to assets in the Asset Interfaces app

- Status: Proposed
- Date: 2026-12-16
- Deciders: BaSyx Studio maintainers
- Amends: [ADR 0062](0062-datalink-for-the-asset-interfaces-app.md), whose
  dry runs only read devices and which shows no status of DataLink's plans
- Builds on: the AIMC editor and the Node-RED export of
  [ADR 0056](0056-asset-interfaces-configurator.md), the auto-refresh of
  [ADR 0061](0061-auto-refresh-for-app-frames.md)
- Requirements: APP-028 (new), APP-027, SEC-008

## Context

The Asset Interfaces app configures mappings in one direction: from a device
or an AAS element to an AAS element. Its element picker offers AID
properties as sources and AAS elements as targets (ADR 0056).

Eclipse BaSyx DataLink plans to write to assets as well. Its design,
[Writing to Assets](https://github.com/eclipse-basyx/basyx-datalink/pull/39),
has the details. What matters for Studio:

- A sink that points to an AID property definition is a device sink. The
  sinks of a mapping are all device sinks or all AAS sinks; a mapping that
  writes to both is two mappings. Sources may be AAS elements or AID
  properties, so a mapping can read one device and write another.
- A device sink must be a top-level property of type `boolean`, `integer`,
  `number` or `string` without `const`, outside `actions`, with a form that
  writes: HTTP with `htv_methodName` PUT, POST or PATCH, Modbus with a write
  function or a Coil or HoldingRegister entity, OPC UA always, MQTT with
  `mqv_controlPacket` `publish`.
- `orderRelevant` set to true on a mapping's Sinks list asks for the writes
  in the order of the list. Two sinks may then point to the same property,
  such as for a pulse. Without it, they give an invalid mapping.
- OPC UA writes over a channel without security are allowed, and DataLink
  logs a warning. Its design asks Studio to warn in the mapping editor.
- Writes are off until the operator allows them per AID interface in
  DataLink's configuration (`devices.writes.allow` with `origin`,
  `properties` and `from`). Without a matching entry, the mapping is invalid
  with a finding. The compiler also refuses cycles that contain a write
  plan and AAS sources without an event source.
- `POST /dry-run` of a write plan takes the values of its AAS sources in the
  request, reads its device sources once and answers with the request each
  device sink would send, without sending it. `GET /mappings` gets, for each
  device sink, the target, the last value, the last result (`written`,
  `sent`, `refused` with the device's answer, `failed`, `unknown` or
  `loop`) and a pending value. It needs the role `datalink-viewer` and lists
  the plans of the replica that answers.
- Writing to assets is a BaSyx extension of AIMC 2.0 and AID 1.2. It adds no
  element to either template, and other Data Mapping Processors may refuse
  such an AIMC. One question is open: ordered writes use `orderRelevant`,
  which IDTA 02027 sets to false and a checker may flag, or a qualifier on
  the Sinks list, which leaves the attributes alone but adds an element.

Nothing of this is implemented in DataLink yet. Studio's Node-RED export
writes only to the AAS.

## Decision

Studio still writes to no device. The app configures mappings that write
to devices, checks them, and shows through the DataLink connection of ADR
0062 what a write would send and what the device answered.

### Device sinks in the mapping editor

- The element picker offers AID properties as targets, grouped by interface
  as for sources, after the AAS elements. It lists only properties whose
  form writes by the rules above. Once a mapping has a sink, the picker
  offers only targets of the same kind, AAS elements or AID properties.
- The app checks device sinks with the rules of DataLink's design that
  depend only on the AID and the AIMC: mixed sinks, the type, `const`,
  nested properties, `actions`, a form that does not write, and two sinks
  of one property without order. They are errors, as for other findings
  of ADR 0056. The sinks of such a mapping carry a note that writing to
  assets is a BaSyx extension, which other Data Mapping Processors may
  refuse.
- Rules that depend on DataLink's configuration or on all mappings of an
  AIMC (`devices.writes.allow`, the event source, cycles) are not repeated
  in the app. They come back as findings of a dry run or of an invalid plan
  in the status below.
- Sources stay as they are. A mapping with a device source and a device
  sink is drawn in the graph like any other, with the binding's icon on
  both ends.
- The editor offers device sinks without a bound DataLink, since the AIMC
  is the contract between Studio and any processor (ADR 0056).

### Ordered sinks

- A mapping with device sinks has a switch, write in order, that sets
  `orderRelevant` of its Sinks list. With the switch on, the sinks can be
  reordered, and the picker also offers a property that is already a sink
  of the mapping.
- The app sets `orderRelevant` only on the Sinks list of a mapping with
  device sinks. A value it finds on other lists is kept as it is.
- If DataLink settles the open question for a qualifier, the app reads and
  writes that qualifier instead. The rest of this decision stays.

### OPC UA without channel security

A device sink whose interface uses the OPC UA binding without a
`uav_channelsec` scheme, or with security mode None, gets a warning in the
mapping editor and in the view's findings: anyone on the network path can
change the value. It is a warning and not an error, since DataLink allows
such writes and many devices offer nothing else.

### Write status in the AIMC view

- The app's connection declares a fourth operation, `listMappings`.
- Where the connection is bound, the AIMC view and the mapping editor show
  the status of each mapping of the AIMC: the plan's state, since when, its
  error or findings, and for each device sink the target, the last value
  and result with its time, the device's answer for a refused write, and a
  pending value. The view reads it again at the pace of Studio's
  auto-refresh (ADR 0061), since that is one call that changes nothing.
- The status shows whether or not the user may edit the AIMC, since it is
  read only. DataLink checks the role `datalink-viewer`; without it, the
  view shows that the user may not see the status, and nothing else.
- A mapping missing from DataLink's answer shows as not run by this
  DataLink. With several replicas, that may also mean that another replica
  runs it.

### Dry runs of write plans

- Run with live data (ADR 0062) of a mapping with device sinks fills the
  values of its AAS sources from the elements the app has read, and the
  user can change them before the run, as in the Lua test. DataLink reads
  the device sources.
- The result shows, for each device sink, the request DataLink would send:
  method and URL, Modbus function, address and registers, OPC UA node and
  data type, or MQTT topic, QoS and retain, with the payload. The dialog
  says that nothing was sent.
- The app offers no button that writes to a device. DataLink's design has
  no such endpoint, and one would need a role of its own.

### Node-RED export

Mappings with device sinks are left out of the Node-RED flow, and the export
dialog lists them with the reason. A flow has nothing like DataLink's
`devices.writes.allow`, so whoever imports it would write to every device
the AID names, without an operator allowing it.

### Waiting for DataLink

The implementation waits for DataLink's admin API: the device sink status
in `GET /mappings` and the dry run of write plans, in a released OpenAPI
description. The app takes that document as ADR 0062 describes, and the
editor parts ship in the same app version, so no Studio release offers a
mapping that no BaSyx processor runs. DataLink's order of work puts
Studio's part in its fifth step, with the dry runs of write plans.

## Consequences

- Studio needs no new server code. The app gains an operation, which its
  update shows as *New* (ADR 0062), and the status needs the role
  `datalink-viewer` in addition to `datalink-device`.
- The person who changes a setpoint sees whether the device took it in the
  AIMC view, not in the submodel editor where the value was changed.
  Writing a status to the AAS stays open in DataLink.
- With a service identity on the connection, everyone who can open the
  infrastructure sees the status, values written to devices included. The
  deployment guide says so.
- The app repeats some of DataLink's rules. DataLink stays the authority:
  a rule that changes there needs an app update, and until then the dry run
  and the status show DataLink's findings.
- An AIMC with device sinks may be refused by other processors and loses
  them in the Node-RED export. Users who need writes in Node-RED add write
  nodes themselves.
- The status is read again at the pace of Studio's auto-refresh, and every
  read is audited like any connection call. After a refusal the view stops
  reading until it is opened again.
- With several DataLink replicas, the connection reaches one, and the view
  shows only the plans that replica runs.
- An operator still has to allow each written interface in DataLink. The
  app can show that a mapping is invalid for lack of an entry, but can not
  add one.

## Alternatives considered

- AAS and device sinks in one mapping. DataLink refuses such a mapping so
  that the two directions do not share a status or a retry. Studio would
  have to split it on save, and the user would no longer find the mapping
  they drew.
- Checking `devices.writes.allow` in the app. It is DataLink's
  configuration, which Studio does not read, and it may differ per
  deployment. DataLink's findings carry the answer.
- Write nodes in the Node-RED export, for the four bindings the export
  already reads. The flow would write without an operator's allowance and
  would need its own order and retries. Worth revisiting if users ask for
  it, with a warning in the export dialog.
- One `getMapping` call per mapping of the AIMC. An AIMC with many
  mappings would use the four calls in flight of ADR 0047, while
  `listMappings` is one call. The app filters the answer to the AIMC it
  shows.
- A write button through DataLink, for testing a device sink. DataLink has
  no endpoint for it, and holders of `datalink-device` may today reach
  devices only to read.
- Writing from the Studio Service. It contradicts ADR 0056 and ADR 0062, and
  would bypass DataLink's allowlist and operator allowance.
