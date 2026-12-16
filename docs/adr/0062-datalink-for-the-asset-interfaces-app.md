<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# 0062: Device access for the Asset Interfaces app through DataLink

- Status: Proposed
- Date: 2026-12-13
- Deciders: BaSyx Studio maintainers
- Amends: "No connections to assets" of
  [ADR 0056](0056-asset-interfaces-configurator.md), which left browsing and
  live values to an ADR of their own
- Builds on: `http` connections and `studio.connections.call` of
  [ADR 0047](0047-http-connections-for-apps.md), the connection status of
  [ADR 0048](0048-app-settings-and-connection-status.md)
- Requirements: APP-027 (new), CON-002, CON-003, CON-006, CON-007, SEC-008
- Amended by: [ADR 0064](0064-writing-to-assets-in-the-asset-interfaces-app.md)
  (dry runs and status of mappings that write to devices)

## Context

The Asset Interfaces app edits AID and AIMC submodels, but users type OPC UA
node IDs, topics and register addresses by hand, and they see what a
mapping writes only after a data mapping processor runs it. The app's Lua
test (ADR 0056) runs `aimc_main` on values the user enters, in Lua 5.4,
while the processor may run Lua 5.1.

ADR 0056 keeps Studio away from assets: AID addresses are content, and ADR
0040 does not let content choose where Studio connects. It left browsing
endpoints and reading live values to a decision of their own
([#301](https://github.com/eclipse-basyx/basyx-studio/issues/301)).

The processor that ADR 0056 planned exists now: Eclipse BaSyx DataLink, a Go
service that runs AIMC mappings from the registries. It reaches devices only
through its own allowlist and with the credentials that its configuration
binds to AID interfaces. Its admin API has three calls for an editor, each
behind the role `datalink-device`:

- `POST /browse` lists one level of an OPC UA server's address space below a
  node, for an interface's `base`, with security policy None and an
  anonymous session;
- `POST /read` reads a property of a stored AID once;
- `POST /dry-run` takes a MappingConfiguration in the AAS JSON format, reads
  each source once, runs the transformation and answers with each source's
  value and the value each sink would get, without writing. Its references
  must point to stored submodels, so device addresses and credentials come
  from stored AIDs.

The admin API accepts access tokens of an OIDC issuer, with the roles in a
claim, or a static token. DataLink runs at most four of these calls at once
and answers `429` beyond that. Its design gives the role only to those who
may write AIMC submodels, since a dry run runs the caller's Lua. Its OpenAPI
description (0.3.0) names the operations `browse`, `read` and `dryRun`.

Three additions to DataLink are planned and shape this decision: browsing
MQTT topics through the same `POST /browse`, which lists the topics
published under a filter while DataLink listens for a few seconds; OPC UA
security (security policies, certificates and user credentials from the
AID's security definitions); and client certificates toward the event
brokers DataLink follows. Browsing with security needs credentials, which
DataLink binds only to interfaces of stored AIDs.

ADR 0047 already lets an app call declared operations of a service that an
administrator binds to an infrastructure, with the credential kept by the
Studio Service and every call audited.

## Decision

### DataLink is an `http` connection of the app

Studio still connects to no asset. DataLink does, and the app reaches
DataLink through an `http` connection of ADR 0047. Studio gets no new
capability and no DataLink adapter.

- The app's manifest adds the permission `studio.connections` and one
  connection:

  ```json
  "connections": [{
    "id": "datalink",
    "title": { "en": "BaSyx DataLink" },
    "api": "api/datalink.openapi.json",
    "operations": ["browse", "read", "dryRun"]
  }]
  ```

  `api/datalink.openapi.json` is DataLink's OpenAPI description of the
  version the app supports, converted from YAML to JSON when it is added to
  the repository. The install dialog lists the three operations.
- An administrator binds a DataLink to an infrastructure:

  ```yaml
  connections:
    - key: datalink
      type: http
      url: https://datalink.plant.example:8081
      auth: { scheme: delegatedUser, audience: datalink-admin }
      apps:
        - { app: org.eclipse.basyx.studio.asset-interfaces, connection: datalink }
  ```

  The DataLink must read the same AAS servers as the infrastructure, since
  reads and dry runs resolve references against the submodels DataLink
  reads. Studio can not check that; the deployment guide says so.

### Whose identity DataLink sees

- `delegatedUser` is the recommended scheme. Studio exchanges the user's
  token for one with the audience of DataLink's admin API (RFC 8693), and
  DataLink checks the user's `datalink-device` role itself. Those who may
  write AIMC submodels get the role at the identity provider.
- `oauth2ClientCredentials` or `bearer` with DataLink's static token make
  every user who can open the infrastructure act with the role, since
  Studio checks access to the infrastructure and not write rights (ADR
  0047). They fit only where everyone who may open the infrastructure may
  also write its AIMC submodels.
- A deployment without login (ADR 0036) has no user token. A service
  identity there would give every visitor the role, so the deployment guide
  says not to bind DataLink in such a deployment.

### Browsing with security

An interface with `nosec` is browsed by its `base` as the editor holds it,
saved or not. Every other interface is browsed through a reference to the
interface of the stored AID, as reads and dry runs refer to stored
properties: DataLink then takes the base, the security scheme and the
credential binding from the AID it reads, so a credential goes only to the
origin its binding names, and Studio never sends one. The app asks to save
the AID first when the interface has unsaved changes. This needs DataLink's
`browse` to accept the reference next to `base`, which comes with DataLink's
OPC UA security and authenticated MQTT browsing.

### What the app offers

The controls appear only where `context.connections.datalink.bound` is true
(ADR 0048) and the user may write the target (`context.mode: edit`, ADR
0059). Without a bound DataLink the app works as before.

- **Browse**, in the AID editor, for the protocols DataLink can browse:
  - OPC UA: a dialog lists the nodes from the Objects folder down, one level
    per call. Picking a variable adds a property with its href (`?id=…`),
    `uav_browsePath` and the type DataLink suggests.
  - MQTT, once DataLink lists topics: the user gives a topic filter (`#` by
    default), the dialog shows that DataLink listens for some seconds and
    then lists the topics it saw. Picking a topic adds a property with the
    topic as its href and the type DataLink suggests from the payloads.
    Topics that publish nothing while DataLink listens are not listed; the
    dialog says so.
- **Read once**, for a property of a stored AID: the value, or why there is
  none.
- **Run with live data**, in the mapping editor: the app sends the mapping as
  the editor holds it, saved or not, to `dryRun`, and shows each source's
  value or error and each sink's value or error in the graph and the table.
  DataLink reads the stored AID, so the app asks to save the AID first when
  it has unsaved changes. The Lua test of ADR 0056 stays for runs without a
  DataLink or with values the user enters.
- Each call is a click; the app does not repeat dry runs on auto-refresh
  (ADR 0061). A `429` shows that DataLink is busy. A `403` means that the
  user lacks the role or, for a browse or a read, that the address is
  outside DataLink's allowlist; in a dry run such a source shows that as
  its own error. A `422` of a dry run shows the mapping's findings. Other
  answers show DataLink's message, which never contains the address a name
  resolved to.

## Consequences

- Studio needs no new server code: the connection core, token exchange,
  audit and the four calls in flight per session of ADR 0047 apply as they
  are. The bundled app gains a permission and an OpenAPI file.
- An AAS author can not make Studio or DataLink reach a device that
  DataLink's allowlist does not list, and no device credential or DataLink
  token reaches the browser.
- The user's Lua runs in DataLink's sandbox, the runtime that will run the
  mapping, which catches Lua 5.4 features before the mapping is saved.
  DataLink's sandbox does not bound memory, which is why the role and the
  recommended scheme matter.
- Every browse level, read and dry run writes an audit row.
- The app pins DataLink's API: a change to the three operations needs an
  app update, and an update that adds operations shows them as *New*. MQTT
  browsing and browsing by reference extend the request and answer of
  `browse`, so the app takes DataLink's newer document, and the deployment
  guide names the DataLink version each app version needs.
- Changes inside DataLink that leave the three operations as they are, such
  as client certificates toward its event brokers or the certificates
  DataLink presents to OPC UA servers, need nothing in Studio.
- Desktop infrastructures can bind a DataLink; AASX workspaces have no
  infrastructure and so no DataLink.
- A DataLink that reads other AAS servers than the infrastructure answers
  `422` for references it can not resolve; Studio can not tell the two
  apart.

## Alternatives considered

- **A `datalink` connection type with purpose-specific capabilities**, such
  as `studio.devices.browse`, as `studio.timeseries.read` serves time series
  (ADR 0040). There, AAS content names the service and a query, so Studio
  must check both. Here the app names only an operation, and ADR 0047
  already checks it against a declared document. An adapter would be Studio
  code for one service. Worth revisiting if a second device service needs
  the same purposes.
- **Calls from the app frame** (`connectOrigins`, ADR 0045): DataLink's token
  or the user's token would reach the browser, and DataLink would need CORS.
- **An OPC UA client in the Studio Service**: it contradicts ADR 0056, lets
  content choose where Studio connects, and duplicates the allowlist and
  credential bindings DataLink has.
- **DataLink's address in the app's settings (ADR 0048)**: settings carry no
  secrets, and a DataLink belongs to the AAS servers of one infrastructure,
  which a connection expresses.
