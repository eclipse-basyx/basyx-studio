// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

// What changed in an editor's draft against the saved submodel, by item
// (interface, mapping, property): for the dots in the list, the New and
// Changed markers on rows, and the list Studio shows before the user leaves.

export type ChangeState = 'added' | 'changed' | 'removed'

export interface ChangedItem {
  key: string
  title: string
  state: ChangeState
}

/** Items added, changed or removed, matched by key and compared as JSON; in the draft's order, removed ones last. */
export function changedItems<T> (saved: T[], draft: T[], keyOf: (item: T) => string, titleOf: (item: T) => string): ChangedItem[] {
  const before = new Map(saved.map(item => [keyOf(item), JSON.stringify(item)]))
  const keys = new Set<string>()
  const changed: ChangedItem[] = []
  for (const item of draft) {
    const key = keyOf(item)
    keys.add(key)
    const old = before.get(key)
    if (old === undefined) {
      changed.push({ key, title: titleOf(item), state: 'added' })
    } else if (old !== JSON.stringify(item)) {
      changed.push({ key, title: titleOf(item), state: 'changed' })
    }
  }
  for (const item of saved) {
    if (!keys.has(keyOf(item))) {
      changed.push({ key: keyOf(item), title: titleOf(item), state: 'removed' })
    }
  }
  return changed
}

/** By key, for the markers. */
export function stateByKey (changed: ChangedItem[]): Map<string, ChangeState> {
  return new Map(changed.map(item => [item.key, item.state]))
}
