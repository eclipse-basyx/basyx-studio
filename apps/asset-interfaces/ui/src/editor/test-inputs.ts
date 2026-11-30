// The test's inputs by mapping, kept while the editor's page is open, so
// closing and opening the test does not lose them. Mappings are keyed by
// path, which another configuration repeats: the inputs belong to one.

export const testInputs = new Map<string, Record<string, string>>()

let owner: string | undefined

/** Keeps the inputs of this configuration, and drops those of another one. */
export function keepTestInputsOf (submodelId: string) {
  if (owner !== submodelId) {
    testInputs.clear()
    owner = submodelId
  }
}
