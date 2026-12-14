// SPDX-FileCopyrightText: 2026 the Eclipse BaSyx Authors
//
// SPDX-License-Identifier: MIT

/**
 * Thumbnails shown before, which show again at once, without waiting to
 * scroll into sight or fading in (ShellAvatar): the header's avatars mount
 * each time it collapses or expands, inside a part still folding open.
 */
export const shownThumbnails = new Set<string>()
