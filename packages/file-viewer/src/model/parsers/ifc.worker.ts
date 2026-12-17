// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { openIfc } from './ifc.ts'
import { serveParser } from './worker.ts'

serveParser(openIfc)
