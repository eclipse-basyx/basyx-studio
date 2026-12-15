// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// electron-builder's beforeBuild hook. The packaged app runs only
// dist-electron and .output, a self-contained Nitro build with its own
// server/node_modules, so it needs nothing from the root node_modules.
// Resolving to false tells electron-builder not to rebuild, collect or copy
// them.
export const beforeBuild = () => false
