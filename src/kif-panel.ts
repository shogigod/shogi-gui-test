// Collapsible KIF paste panel: KIF is a long text, so the input is
// a wide textarea folded into a menu section, closed by default so
// it never crowds the board.

// Textarea height in points: about fourteen lines of KIF at once.
export const KIF_TEXTAREA_HEIGHT = 280;

// Lines hint for platforms that size multiline inputs by rows.
export const KIF_TEXTAREA_ROWS = 14;

// Panel starts folded; the board is the primary surface.
export const KIF_PANEL_INITIALLY_OPEN = false;

// The book tree starts open: it is the whole-book overview.
export const BOOK_TREE_INITIALLY_OPEN = true;

// Toggle the panel open or closed from its menu header.
export function toggleKifPanel(open: boolean): boolean {
  return !open;
}

// After a successful load the panel folds away for replay; after a
// failed load it stays open so the text can be fixed in place.
export function kifPanelOpenAfterLoad(success: boolean): boolean {
  return !success;
}
