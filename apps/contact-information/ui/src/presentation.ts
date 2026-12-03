import type { TextField } from '@basyx/studio-app-kit/aas'
import type { ContactFieldKey, ContactInformation, ContactRow } from '@basyx/studio-app-kit/contacts'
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
 * its pencil changes: its element, or the elements of the address and of
 * the languages, empty ones too. Rows of one kind (phones, links) are in
 * the order of their elements, as the kit leaves out empty ones.
 */
export function editableContactRows (contact: ContactInformation, locale: string): ContactDetailRow[] {
  const present = (field: TextField | undefined): field is TextField => field !== undefined && fieldText(field, locale).trim() !== ''
  const channels = (kind: string) => contact.channels.filter(channel => channel.kind === kind).map(channel => channel.value).filter(field => present(field))
  const queues: Record<string, TextField[]> = {
    phone: channels('phone'),
    fax: channels('fax'),
    email: channels('email'),
    publicKey: contact.channels.filter(channel => channel.kind === 'email').map(channel => channel.publicKey).filter(field => present(field)),
    link: [contact.fields.addressOfAdditionalLink, ...contact.links.map(link => link.address)].filter(field => present(field)),
  }
  const elements = contactRows(contact, locale, { edit: true })
  const rowsOf = (fields: Array<TextField | undefined>) => elements
    .filter(row => fields.includes(row.field))
    .map(row => ({ field: row.field!, label: row.label }))
  return contactRows(contact, locale).map((row): ContactDetailRow => {
    const single = singleFields[row.key]
    if (single) {
      return { ...row, field: contact.fields[single] }
    }
    if (queues[row.key]) {
      return { ...row, field: queues[row.key]!.shift() }
    }
    if (row.key === 'address') {
      return { ...row, fields: rowsOf(addressKeys.map(key => contact.fields[key])) }
    }
    return row.key === 'languages' ? { ...row, fields: rowsOf(contact.languages) } : row
  })
}

/** The elements of a contact's heading, for the pencil beside it: name, role, company and department. */
export function headingFields (contact: ContactInformation, locale: string): Array<{ field: TextField, label: string }> {
  const keys: ContactFieldKey[] = ['title', 'academicTitle', 'firstName', 'middleNames', 'nameOfContact', 'roleOfContactPerson', 'company', 'department']
  const fields = new Set(keys.map(key => contact.fields[key]))
  return contactRows(contact, locale, { edit: true })
    .filter(row => fields.has(row.field))
    .map(row => ({ field: row.field!, label: row.label }))
}
