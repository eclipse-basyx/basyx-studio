<!--
SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors

SPDX-License-Identifier: MIT
-->

# Third-party content in the Asset Interfaces app

## IDTA submodel templates

`ui/src/model/templates/aid-1.2.1.json` and `ui/src/model/templates/aimc-2.0.1.json`
are derived from the IDTA submodel templates IDTA 02017 Asset Interfaces
Description 1.2.1 and IDTA 02027 Asset Interfaces Mapping Configuration 2.0.1
of the Industrial Digital Twin Association, from
[admin-shell-io/submodel-templates](https://github.com/admin-shell-io/submodel-templates),
licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

They were modified: `scripts/trim-templates.mjs` keeps only the submodel,
without the template's shell and concept descriptions, as compact JSON. The
unmodified templates are in `test/apps/fixtures/asset-interfaces/`.

## Lua

The transformation test runs Lua 5.4 through
[wasmoon](https://github.com/ceifa/wasmoon) (MIT License, Copyright (c) 2023
Gabriel Francisco), which compiles Lua to WebAssembly.

Lua is free software distributed under the MIT License:

Copyright (C) 1994–2024 Lua.org, PUC-Rio.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
