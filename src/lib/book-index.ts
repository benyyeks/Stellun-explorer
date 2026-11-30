/**
 * The book index: a short list of the books in each workspace, kept in step across devices.
 * It holds names and reading position only. The book files stay on the device they were uploaded
 * from. A book removed on one device is marked as removed here, and every other device deletes
 * its copy when it sees the mark.
 */
import { noteLocalWrite } from "@/lib/academy-sync";

export const BOOK_INDEX_KEY = "stellun:book-index:v1";

export type IndexedBookKind = "pdf" | "text" | "docx" | "pptx";

export type BookIndexEntry = {
  id: string;
  workspaceId: string;
  name: string;
  kind: IndexedBookKind;
  size: number;
  addedAt: number;
  lastOpenedAt: number;
  lastPage: number;
  zoom: number;
  /** Set when the book was removed on any device. */
  removed?: boolean;
  /** For removed books: whether their highlights and chat were kept. */
  highlightsKept?: boolean;
  updatedAt: string;
};

export type IndexMeta = Omit<BookIndexEntry, "updatedAt" | "removed" | "highlightsKept">;

/** Works out the book kind from a file name, or null if Academy cannot read the file. */
export function kindFromName(name: string): IndexedBookKind | null {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (ext === "pptx") return "pptx";
  if (ext === "txt" || ext === "md") return "text";
  return null;
}

export function readBookIndex(): BookIndexEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(BOOK_INDEX_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? (list as BookIndexEntry[]) : [];
  } catch {
    return [];
  }
}

export function writeBookIndex(list: BookIndexEntry[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BOOK_INDEX_KEY, JSON.stringify(list));
  } catch {
    return;
  }
  noteLocalWrite(BOOK_INDEX_KEY);
  window.dispatchEvent(new Event("stellun:book-index-changed"));
}

export function upsertBookIndex(meta: IndexMeta): void {
  const list = readBookIndex().filter((e) => e.id !== meta.id);
  list.push({ ...meta, updatedAt: new Date().toISOString() });
  writeBookIndex(list);
}

export function tombstoneBook(meta: IndexMeta, highlightsKept: boolean): void {
  const list = readBookIndex().filter((e) => e.id !== meta.id);
  list.push({ ...meta, removed: true, highlightsKept, updatedAt: new Date().toISOString() });
  writeBookIndex(list);
}
