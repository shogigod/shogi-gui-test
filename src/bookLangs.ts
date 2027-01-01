// Registered interface languages for book browsing; adding a
// language is one entry in this array.
export const BOOK_LANGS = ["en", "ja"] as const;
export type BookLang = (typeof BOOK_LANGS)[number];
export const BOOK_LANG_LABELS: Record<BookLang, string> = {
  en: "English",
  ja: "日本語",
};
