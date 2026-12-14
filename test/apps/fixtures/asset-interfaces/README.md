<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# IDTA Asset Interfaces templates

Unmodified copies of submodel templates of the Industrial Digital Twin
Association (IDTA), from
[admin-shell-io/submodel-templates](https://github.com/admin-shell-io/submodel-templates),
licensed under
[Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/):

| File | Template |
| --- | --- |
| `aid-1.0.1-template.json` | IDTA 02017 Asset Interfaces Description 1.0.1 |
| `aid-1.1.2-template.json` | IDTA 02017 Asset Interfaces Description 1.1.2 |
| `aid-1.2.1-template.json` | IDTA 02017 Asset Interfaces Description 1.2.1 |
| `aid-1.2.1-example.json` | IDTA 02017 Asset Interfaces Description 1.2.1, example |
| `aimc-1.0.2-template.json` | IDTA 02027 Asset Interfaces Mapping Configuration 1.0.2 |
| `aimc-2.0.1-template.json` | IDTA 02027 Asset Interfaces Mapping Configuration 2.0.1 |

The unit tests read the app's model against them (`test/apps/asset-interfaces*.test.ts`).
The app carries trimmed versions of the 1.2.1 and 2.0.1 templates, written by
`apps/asset-interfaces/scripts/trim-templates.mjs` (see `apps/asset-interfaces/NOTICE.md`).

`blocks-v1-studio-0.3.0.lua` is not from the IDTA: a transformation as
Studio 0.3.0 saved it, with the blocks in version 1
(`basyx-studio-blocks/1`), written by 0.3.0's `compileBlocks`. The tests
read it to check that such content still opens as blocks.
`blocks-v1-studio-0.3.0-every-kind.lua` is the same, with every start and
step of version 1 once.
