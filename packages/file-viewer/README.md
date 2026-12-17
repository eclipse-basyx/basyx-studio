<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# @basyx/file-viewer

The file viewer of BaSyx Studio and its apps
([ADR 0052](../../docs/adr/0052-one-file-viewer-for-studio-and-apps.md)):

- images, an SVG also as its source;
- PDFs, with PDF.js;
- text in Monaco, Markdown rendered and sanitized, and CSV as a table;
- 3D models: STL, OBJ, glTF and GLB with three.js, IFC with web-ifc and
  STEP with occt-import-js (OpenCascade, LGPL-2.1), parsed in a worker
  ([ADR 0039](../../docs/adr/0039-3d-viewer-libraries.md));
- audio and video.

Studio shows every file this way, and apps use the same components.

```ts
// What a file is shown as, without Vue: before reading it, e.g. for an icon.
import { detectModelFormat, detectViewerKind, viewerKindIcon } from '@basyx/file-viewer'
// Once per app: the locale (and Monaco, where texts should be highlighted).
import { FileThumbnail, provideFileViewer, useFileViewerState, withCachedContent } from '@basyx/file-viewer/vue'
// The viewer itself; it brings PDF.js and the 3D viewer along.
import { FileViewer } from '@basyx/file-viewer/viewer'

provideFileViewer({ locale: () => client.context.locale })

const source = withCachedContent({
  key: path,
  name: 'manual.pdf',
  contentType: 'application/pdf',
  load: () => client.ui.readFile(submodelId, path),
})
const state = useFileViewerState(source)
```

```vue
<FileThumbnail :source="source" />
<FileViewer :state="state" />
```

In Studio, `client.ui.previewFile(submodelId, idShortPath)` shows a File or
Blob element in Studio's own full-screen viewer, so an app needs neither
component for that.

An app's frame can neither download a file nor open a window, so an app that
shows the viewer passes both to Studio: `download` on the source (e.g.
`() => client.ui.openFile(submodelId, path, true)`) and `openLink` to
`provideFileViewer` (e.g. `url => client.ui.openExternal(url)`) for external
files and Markdown links. Without them, the viewer saves the bytes it read
and opens links in a new tab, as Studio's page does.

| Entry | What |
| --- | --- |
| `.` | What a file is shown as (`detectViewerKind`, `detectModelFormat`), text and CSV, without Vue or three.js |
| `./vue` | `provideFileViewer`, the state of a file, `FileThumbnail`: light, without PDF.js or three.js |
| `./viewer` | `FileViewer`, for every kind of file |
| `./model` | The 3D view in parts for an app's own frame: `useModelView`, `ModelCanvas`, `ModelElementPanel` |
| `./model/vue`, `./model/viewer` | The 3D viewer with every format: `useModelViewer` (Vue, no UI) or `ModelViewer` (no Vue) |
| `./model/vue/core`, `./model/viewer/core` | The same with STL, OBJ, glTF and GLB, and the parsers passed as `parsers` |
| `./model/ifc`, `./model/step` | `ifcParser` (web-ifc, MPL-2.0) and `stepParser` (occt-import-js, LGPL-2.1), each with its worker and WebAssembly |
| `./markdown`, `./monaco`, `./pdf` | Markdown rendering, Monaco's languages, PDF.js |

`./vue` stays light: thumbnails and the state only. `./viewer` loads PDF.js
and the 3D viewer when a file needs them, so a build that imports it holds
them. The components import the Vuetify components they use, so an app need
not register them; the published package holds them built, with Vue,
Vuetify and the libraries as imports. Vue and Vuetify are needed only for
the Vue entries.

## The 3D view in an app's own frame

An app that draws its own frame around the 3D view, as the 3D Models app
does, takes its parts from `./model`:

```ts
import { ModelCanvas, ModelElementPanel, useModelView } from '@basyx/file-viewer/model'

const view = useModelView(() => theme)
await view.load(async () => (await client.ui.readFile(submodelId, path)).bytes, 'ifc')
```

```vue
<v-responsive :aspect-ratio="4 / 3"><ModelCanvas :view="view" /></v-responsive>
<ModelElementPanel :view="view" />
```

The IFC panel searches group titles, names and values. It includes the
element's type object, spatial containment and decomposition, one step in
either direction for the spatial relationships. Length attributes such as
storey elevation keep the project unit and show its name when available.
To offer **Copy TSV**, pass
`copyText: text => client.ui.copyText(text)` to `provideFileViewer` and
declare `studio.ui.clipboard` in the app manifest. Copy includes the element
identity and the rows matching the search, even in collapsed groups.
For a custom panel, `ifcPropertiesTsv(element)` from `@basyx/file-viewer`
returns all rows.

### Optional controls and linked files

`useModelView`, `useModelViewer` and `ModelViewer` accept the same display
options. Defaults are clickable axes, no grid, opaque STL and OBJ meshes
and automatic framing. For a fixed STL or OBJ view looking from +Z at the
origin, set the scale, camera distance and vertical field of view in degrees.

```ts
const view = useModelView(() => theme, {
  grid: true,
  navigation: 'cube',
  meshOpacity: 0.5,
  meshView: { scale: 0.03, distance: 5, fov: 75 },
})
await view.load(download, 'stl')
view.viewer.setView('top')
view.viewer.resetView()
```

`setView` accepts `front`, `back`, `left`, `right`, `top` and `bottom`.
It preserves the orbit target and distance. Reset restores the initial view.

For glTF and GLB, `externalResources(bytes)` from `@basyx/file-viewer`
lists the buffer and image URIs. Treat them as untrusted input. Match
them against files the host has approved and supply blobs by exact URI
for this load. Never fetch arbitrary model URIs.

```ts
const resources = new Map([['part.bin', geometryBlob], ['color.png', imageBlob]])
await view.load(download, 'gltf', resources)
// With the non-Vue ModelViewer, the third argument is the progress callback.
await viewer.load(bytes, 'gltf', undefined, resources)
```

Missing buffers still cause `missing-buffers`. Missing images appear in
`missingImages` and the model renders without those textures.

## Only the formats an app needs

IFC and STEP are parsed with WebAssembly in a worker: web-ifc's module is
about 1.6 MB, occt-import-js's 7.6 MB of the 20 MiB an app package may
hold. `./viewer`, `./model`, `./model/vue` and `./model/viewer` register
both parsers, so every build that uses them holds both. An app that needs
fewer uses the viewer without parsers and registers its own:

```ts
import { ifcParser } from '@basyx/file-viewer/model/ifc'
import { useModelViewer } from '@basyx/file-viewer/model/vue/core'

const viewer = useModelViewer(container, () => theme, { parsers: [ifcParser] })
// Without Vue:
import { ModelViewer } from '@basyx/file-viewer/model/viewer/core'
new ModelViewer(container, { theme, parsers: [ifcParser] })
```

Only the registered parsers' workers and WebAssembly are part of the build.
A file in a format whose parser is not registered fails with the code
`format` (`ModelViewerError`, or `problem.code` of `useModelViewer`).
[`examples/apps/inventory`](../../examples/apps/inventory) registers only
`ifcParser`.

## Building with it

The 3D viewer imports its WebAssembly files and its worker as Vite assets
(`?url`, `?worker&url`), so an app that uses it is built with Vite. In a
Studio app, the `studioApp()` preset of `@basyx/studio-app-kit/vite` does
the rest:

- the app's manifest declares `sandbox: { webAssembly: true, workers: true }`
  ([ADR 0038](../../docs/adr/0038-webassembly-workers-and-file-reads-for-apps.md));
- occt-import-js is built without `new Function`, which an app frame's
  Content Security Policy forbids, also in the STEP worker;
- workers are classic scripts (`iife`): an app frame without an origin of
  its own starts no module worker, so the viewer starts its parser worker
  from the script's text;
- in the dev server, the package is not pre-bundled, and its CommonJS
  dependency occt-import-js is.

The app reads a file's bytes with `client.ui.readFile(submodelId,
idShortPath)` and hands them to the viewer.

Versions follow `@basyx/studio-sdk` ([version table](../studio-sdk/README.md#versions)).
