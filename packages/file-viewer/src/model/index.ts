// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// What the viewer reads, without the viewer: decide whether to offer the
// 3D view before loading three.js. The viewer is `@basyx/file-viewer/model/viewer`
// (every format) or `/viewer/core` with the parsers of `/ifc` and `/step`.

export * from './formats.ts'
export { emptyImage, externalResources, gltfJson, withoutExternalImages } from './gltf.ts'
export type { ExternalResources } from './gltf.ts'
export { ifcPropertiesTsv } from './properties.ts'
export * from './theme.ts'
export type * from './types.ts'
export type { LoadResult, ModelViewerErrorCode, ViewDirection, ViewerTheme } from './viewer-core.ts'
