// How the editor shows AID values: icons for the JSON schema types of
// properties.

const typeIcons: Record<string, string> = {
  number: 'mdi-decimal',
  integer: 'mdi-numeric',
  boolean: 'mdi-toggle-switch-outline',
  string: 'mdi-format-text',
  object: 'mdi-code-braces',
  array: 'mdi-code-brackets',
  null: 'mdi-null',
}

/** The icon of a property's type; a neutral one for none or an unknown one. */
export function typeIcon (type: string | null | undefined): string {
  return (type && typeIcons[type]) || 'mdi-tag-outline'
}
