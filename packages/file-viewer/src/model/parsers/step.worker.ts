// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import { openStep } from './step.ts'
import { serveParser } from './worker.ts'

serveParser(openStep)
