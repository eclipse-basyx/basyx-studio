// The list toggle's icons, as Studio's desktop title bar draws them
// (app/utils/icons.ts): a rounded frame with the left panel marked off while
// the list is closed, and filled while it is open.

const frame = 'M5 4H19A3 3 0 0 1 22 7V17A3 3 0 0 1 19 20H5A3 3 0 0 1 2 17V7A3 3 0 0 1 5 4ZM5 6A1 1 0 0 0 4 7V17A1 1 0 0 0 5 18H19A1 1 0 0 0 20 17V7A1 1 0 0 0 19 6Z'

export const listClosedIcon = `svg:${frame}M8 6H10V18H8Z`
export const listOpenIcon = `svg:${frame}M5 6A1 1 0 0 0 4 7V17A1 1 0 0 0 5 18H10V6Z`
