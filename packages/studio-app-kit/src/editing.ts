// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { EditableField, FileRef, LangString } from './aas.ts'
import type { Translate } from './i18n.ts'
import type { JsonObject, StudioClient } from '@basyx/studio-sdk'
import type { InjectionKey, Ref } from 'vue'
import { StudioError } from '@basyx/studio-sdk'
import { computed, inject, provide, reactive, ref, shallowRef, toRaw } from 'vue'

// Changing values in place where `context.mode` is `edit`, as the Digital Nameplate,
// Contacts and Technical Data apps do (app API 0.1.15): the element is read
// again for its revision when editing starts, and the write is based on it,
// so a change made in the meantime is a conflict, not overwritten. A
// MultiLanguageProperty is changed in the language the view shows; its other
// languages stay. A Range's bounds are written with the element
// (`aas.putElement`), as `aas.setElementValue` takes values only.
//
// The app's catalog has the texts `edit.conflict` and `edit.forbidden`.

export interface Draft {
  field: EditableField
  label: string
  /** The text; a Range's lower bound. */
  value: string
  /** A Range's upper bound; empty for other fields. */
  max: string
  /** The language a MultiLanguageProperty's text is changed in; empty for others. */
  language: string
  revision: string
  /** The value as read now, a MultiLanguageProperty's texts in every language. */
  values: LangString[]
  /** A Range as read now, to write back with its new bounds. */
  element: JsonObject | null
  error: string | null
}

/** The language of the text the view shows: the locale's, else English, else the first; the locale's for none. */
export function editLanguage (values: LangString[], locale: string): string {
  const language = locale.split('-', 1)[0]!
  return (values.find(entry => entry.language.startsWith(language)) ?? values.find(entry => entry.language.startsWith('en')) ?? values[0])?.language || language
}

/** The value to write: a Property's text (`null` when empty), or the texts with this language's changed (dropped when empty). */
export function draftValue (draft: Pick<Draft, 'field' | 'value' | 'language' | 'values'>): string | null | LangString[] {
  const value = draft.value.trim()
  if (draft.field.modelType === 'Property') {
    return value === '' ? null : value
  }
  // Plain objects: the draft's are Vue proxies, which postMessage cannot clone.
  const values = draft.values.map(entry => ({ language: entry.language, text: entry.text }))
  const others = values.filter(entry => entry.language !== draft.language)
  const index = values.findIndex(entry => entry.language === draft.language)
  if (value === '') {
    return others
  }
  const changed = [...values]
  if (index === -1) {
    changed.push({ language: draft.language, text: value })
  } else {
    changed[index] = { language: draft.language, text: value }
  }
  return changed
}

/** A Range as read, with the draft's bounds; an empty bound is left out (open). */
export function draftRange (draft: Pick<Draft, 'value' | 'max'> & { element: JsonObject }): JsonObject {
  // A plain copy: the draft's is a Vue proxy, which postMessage cannot clone.
  const { min: _min, max: _max, ...element } = structuredClone(toRaw(draft.element))
  const [min, max] = [draft.value.trim(), draft.max.trim()]
  return { ...element, ...(min === '' ? {} : { min }), ...(max === '' ? {} : { max }) }
}

export function describeWriteError (t: Translate, cause: unknown): string {
  if (!(cause instanceof StudioError)) {
    return String(cause)
  }
  switch (cause.code) {
    case 'revision_conflict': {
      return t('edit.conflict')
    }
    case 'target_forbidden': {
      return t('edit.forbidden')
    }
    default: {
      return cause.message
    }
  }
}

export interface FieldEditorOptions {
  client: StudioClient
  t: Translate
  /** The locale the view shows texts in, for the language a MultiLanguageProperty changes in. */
  locale: () => string
  submodelId: () => string
  onSaved: (label: string) => Promise<void>
}

/** Reads a field's element for editing: its value in the view's language, and its revision. */
async function readDraft (options: FieldEditorOptions, field: EditableField, label: string): Promise<Draft> {
  const snapshot = await options.client.aas.getElement(options.submodelId(), field.path)
  const element = snapshot.value
  const raw = element.value
  const values = Array.isArray(raw)
    ? (raw as LangString[]).filter(entry => typeof entry?.text === 'string').map(entry => ({ language: String(entry.language ?? ''), text: entry.text }))
    : []
  const language = field.modelType === 'MultiLanguageProperty' ? editLanguage(values, options.locale()) : ''
  const bound = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value) : '')
  let value = values.find(entry => entry.language === language)?.text ?? ''
  if (field.modelType === 'Property') {
    value = String(raw ?? '')
  } else if (field.modelType === 'Range') {
    value = bound(element.min)
  }
  return {
    field,
    label,
    value,
    max: field.modelType === 'Range' ? bound(element.max) : '',
    language,
    revision: snapshot.revision,
    values,
    element: field.modelType === 'Range' ? element : null,
    error: null,
  }
}

/** Writes a draft based on the revision it was read with; returns the element's revision after the write. */
async function writeDraft (options: FieldEditorOptions, draft: Draft): Promise<string> {
  const target = { submodelId: options.submodelId(), idShortPath: draft.field.path, revision: draft.revision }
  const written = await (draft.element
    ? options.client.aas.putElement({ ...target, element: draftRange({ ...draft, element: draft.element }) })
    : options.client.aas.setElementValue({ ...target, value: draftValue(draft) }))
  return written.revision
}

/** Changing one field at a time: `start` reads it, `save` writes the draft, `cancel` drops it. */
export function useFieldEditor (options: FieldEditorOptions) {
  const draft = ref<Draft | null>(null)
  const saving = ref(false)
  /** A value that could not be read for editing. */
  const error = ref<string | null>(null)

  async function start (field: EditableField, label: string) {
    error.value = null
    try {
      draft.value = await readDraft(options, field, label)
    } catch (error_) {
      error.value = describeWriteError(options.t, error_)
    }
  }

  async function save () {
    const current = draft.value
    if (!current) {
      return
    }
    saving.value = true
    try {
      await writeDraft(options, current)
      draft.value = null
      await options.onSaved(current.label)
    } catch (error_) {
      // The draft stays, as in Studio's own editor.
      current.error = describeWriteError(options.t, error_)
    } finally {
      saving.value = false
    }
  }

  function cancel () {
    draft.value = null
  }

  return { draft, saving, error, start, save, cancel }
}

export type FieldEditor = ReturnType<typeof useFieldEditor>

/** One opened form: its drafts, what each held when read or last saved, and whether it is being saved. */
interface FieldsForm {
  drafts: Draft[]
  saved: Array<Pick<Draft, 'value' | 'max'>>
  saving: boolean
}

/**
 * Changing several fields in one form, e.g. the parts of an address:
 * `start` reads them all, `save` writes those that changed, one after
 * another, each based on the revision it was read with. A write that fails
 * keeps its error and the form; those before it stay saved, with their new
 * revisions, so saving again does not conflict with them. A save or a read
 * that finishes after another form was opened leaves that form alone.
 */
export function useFieldsEditor (options: FieldEditorOptions) {
  const form = shallowRef<FieldsForm | null>(null)
  /** Counts the forms opened, so a read that finishes late does not replace a newer one. */
  let opened = 0
  /** The fields that could not be read for editing. */
  const error = ref<string | null>(null)
  const drafts = computed(() => form.value?.drafts ?? null)
  const saving = computed(() => form.value?.saving ?? false)

  async function start (fields: Array<{ field: EditableField, label: string }>) {
    const opening = ++opened
    form.value = null
    error.value = null
    try {
      const read = await Promise.all(fields.map(entry => readDraft(options, entry.field, entry.label)))
      if (opening === opened) {
        form.value = reactive({ drafts: read, saved: read.map(draft => ({ value: draft.value, max: draft.max })), saving: false })
      }
    } catch (error_) {
      if (opening === opened) {
        error.value = describeWriteError(options.t, error_)
      }
    }
  }

  async function save () {
    const current = form.value
    if (!current || current.saving) {
      return
    }
    current.saving = true
    const labels: string[] = []
    let failed = false
    try {
      for (const [index, draft] of current.drafts.entries()) {
        const saved = current.saved[index]!
        if (draft.value === saved.value && draft.max === saved.max) {
          continue
        }
        draft.error = null
        try {
          draft.revision = await writeDraft(options, draft)
          current.saved[index] = { value: draft.value, max: draft.max }
          labels.push(draft.label)
        } catch (error_) {
          draft.error = describeWriteError(options.t, error_)
          failed = true
          break
        }
      }
      if (!failed && form.value === current) {
        form.value = null
      }
      if (labels.length > 0) {
        await options.onSaved(labels.join(', '))
      }
    } finally {
      current.saving = false
    }
  }

  function cancel () {
    opened++
    form.value = null
  }

  return { drafts, saving, error, start, save, cancel }
}

export type FieldsEditor = ReturnType<typeof useFieldsEditor>

/**
 * What the rows of every part of a view can do, provided once by the app:
 * open a link or address, copy a value, show a file in Studio's viewer, and
 * change values where `context.mode` is `edit`.
 */
export interface RowActions {
  canEdit: Readonly<Ref<boolean>>
  editor: FieldEditor
  open: (url: string) => void
  copy: (text: string) => void
  /** Shows a File element in Studio's viewer; absent in apps that show no files. */
  preview?: (file: FileRef) => void
}

const rowActionsKey: InjectionKey<RowActions> = Symbol('row-actions')

export function provideRowActions (actions: RowActions) {
  provide(rowActionsKey, actions)
}

export function useRowActions (): RowActions {
  const actions = inject(rowActionsKey)
  if (!actions) {
    throw new Error('useRowActions() needs provideRowActions() in the app.')
  }
  return actions
}

const fieldsFormKey: InjectionKey<FieldsEditor> = Symbol('fields-form')

/** Provides the editor that changes one or several fields in one form (`useFieldsEditor`) to the rows' pencils. */
export function provideFieldsForm (editor: FieldsEditor) {
  provide(fieldsFormKey, editor)
}

export function useFieldsForm (): FieldsEditor {
  const editor = inject(fieldsFormKey)
  if (!editor) {
    throw new Error('useFieldsForm() needs provideFieldsForm() in the app.')
  }
  return editor
}
