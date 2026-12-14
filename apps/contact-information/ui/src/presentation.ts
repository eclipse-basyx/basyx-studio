// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

import type { TextField } from '@basyx/studio-app-kit/aas'
import type { ContactChannel, ContactFieldKey, ContactInformation, ContactLink, ContactRow } from '@basyx/studio-app-kit/contacts'
import type { Translate } from '@basyx/studio-app-kit/i18n'
import { fieldText } from '@basyx/studio-app-kit/aas'
import { contactName, contactRows, roleText } from '@basyx/studio-app-kit/contacts'

// What a contact's card and dialog show at the top; the rows below come from
// the app kit (`contactRows`).

export interface ContactHeading {
  /** The name; without one, the company or department, else the contact's position. */
  title: string
  /** Company and department; without a name, the department under the company. */
  subtitle: string
  role: string
  /** Whether the title is a person's name. */
  named: boolean
}

export function contactHeading (t: Translate, contact: ContactInformation, index: number, locale: string): ContactHeading {
  const name = contactName(contact, locale)
  const company = fieldText(contact.fields.company, locale)
  const department = fieldText(contact.fields.department, locale)
  return {
    title: name || company || department || t('contacts.untitled', { number: index + 1 }),
    subtitle: (name ? [company, department] : (company ? [department] : [])).filter(Boolean).join(' · '),
    role: roleText(contact, locale),
    named: name !== '',
  }
}

/** A row of the details; a value made of several elements lists them for its pencil. */
export type DetailRow = ContactRow & { fields?: Array<{ field: TextField, label: string }> }
type ContactDetailRow = DetailRow

const addressKeys: ContactFieldKey[] = ['street', 'zipcode', 'cityTown', 'poBox', 'zipCodeOfPOBox', 'stateCounty', 'nationalCode']
/** The view's rows that show one element of the contact, by the row's key. */
const singleFields: Partial<Record<string, ContactFieldKey>> = {
  company: 'company',
  department: 'department',
  remarks: 'addressRemarks',
  timeZone: 'timeZone',
  vatNumber: 'vatNumber',
  details: 'furtherDetailsOfContact',
}

/**
 * The app kit's rows of a contact as the view shows them, each with what
 * its pencil changes: its element, or the elements of a value made of
 * several (a phone number with its type and hours, an address, the
 * languages), empty ones too. Rows of one kind (phones, links) are in the
 * order of their elements, as the kit leaves out those without a value.
 * Where values can be changed (`edit`), elements without a value keep a
 * row too, so that their pencil can fill them.
 */
export function editableContactRows (contact: ContactInformation, locale: string, edit: boolean): ContactDetailRow[] {
  const present = (field: TextField | undefined) => fieldText(field, locale).trim() !== ''
  const elements = contactRows(contact, locale, { edit: true })
  const fieldsOf = (fields: Array<TextField | undefined>) => elements
    .filter(row => fields.includes(row.field))
    .map(row => ({ field: row.field!, label: row.label }))
  const channelFields = (channel: ContactChannel) => fieldsOf([channel.value, channel.type, channel.availableTime])
  const linkFields = (link: ContactLink) => fieldsOf([link.address, link.type, link.availableTime])
  const channelsOf = (kind: string) => contact.channels.filter(channel => channel.kind === kind && present(channel.value)).map(channel => channelFields(channel))
  const queues: Record<string, Array<Array<{ field: TextField, label: string }>>> = {
    phone: channelsOf('phone'),
    fax: channelsOf('fax'),
    email: channelsOf('email'),
    publicKey: contact.channels.filter(channel => channel.kind === 'email' && present(channel.publicKey)).map(channel => fieldsOf([channel.publicKey, channel.typeOfPublicKey])),
    link: [
      ...(present(contact.fields.addressOfAdditionalLink) ? [fieldsOf([contact.fields.addressOfAdditionalLink])] : []),
      ...contact.links.filter(link => present(link.address)).map(link => linkFields(link)),
    ],
  }
  const withFields = <T extends ContactDetailRow>(row: T, fields: Array<{ field: TextField, label: string }>): T => (fields.length === 1 ? { ...row, field: fields[0]!.field } : { ...row, fields })
  const rows = contactRows(contact, locale).map((row): ContactDetailRow => {
    const single = singleFields[row.key]
    if (single) {
      return { ...row, field: contact.fields[single] }
    }
    const queue = queues[row.key]
    if (queue) {
      return withFields(row, queue.shift() ?? [])
    }
    if (row.key === 'address') {
      return { ...row, fields: fieldsOf(addressKeys.map(key => contact.fields[key])) }
    }
    return row.key === 'languages' ? { ...row, fields: fieldsOf(contact.languages) } : row
  })
  if (!edit) {
    return rows
  }
  const shown = new Set(rows.flatMap(row => [row.field, ...(row.fields ?? []).map(entry => entry.field)]))
  const emptyRow = (fields: Array<{ field: TextField, label: string }>): ContactDetailRow[] => {
    const element = elements.find(row => row.field === fields[0]?.field)
    return element && fields.every(entry => !shown.has(entry.field))
      ? [withFields({ key: element.key, label: element.label, value: '', icon: element.icon }, fields)]
      : []
  }
  const empty = [
    ...contact.channels.filter(channel => !present(channel.value)).flatMap(channel => emptyRow(channelFields(channel))),
    ...contact.links.filter(link => !present(link.address)).flatMap(link => emptyRow(linkFields(link))),
  ]
  for (const row of empty) {
    for (const field of [row.field, ...(row.fields ?? []).map(entry => entry.field)]) {
      shown.add(field)
    }
  }
  // The other elements without a value, e.g. a department, one by one.
  const singles = elements
    .filter(row => !shown.has(row.field) && row.value === '')
    .map((row): ContactDetailRow => ({ key: row.key, label: row.label, value: '', icon: row.icon, field: row.field }))
  return [...rows, ...empty, ...singles]
}

/** The elements of a contact's heading, for the pencil beside it: name, role, company and department. */
export function headingFields (contact: ContactInformation, locale: string): Array<{ field: TextField, label: string }> {
  const keys: ContactFieldKey[] = ['title', 'academicTitle', 'firstName', 'middleNames', 'nameOfContact', 'roleOfContactPerson', 'company', 'department']
  const fields = new Set(keys.map(key => contact.fields[key]))
  return contactRows(contact, locale, { edit: true })
    .filter(row => fields.has(row.field))
    .map(row => ({ field: row.field!, label: row.label }))
}
