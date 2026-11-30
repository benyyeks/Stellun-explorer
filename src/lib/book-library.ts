/**
 * On-device book library for the workspace reader.
 *
 * Each book file is stored in IndexedDB on the device it was uploaded from, so it survives a
 * refresh and a visit to another page. Each record also keeps the last page and zoom.
 * Names, sizes and reading position are kept in step across devices through the book index
 * (book-index.ts). When a file is missing on a device, the student is asked to re-upload it.
 */

import { useCallback, useEffect, useState } from "react";
import { noteLocalWrite } from "@/lib/academy-sync";
import {
  type BookIndexEntry,
  type IndexMeta,
  kindFromName,
  readBookIndex,
  tombstoneBook,
  upsertBookIndex,
  writeBookIndex,
} from "@/lib/book-index";
import { clearHighlightsFor, hasHighlightsFor } from "@/lib/reader-highlights";

export type BookKind = "pdf" | "text" | "docx" | "pptx";

export type LibraryBook = {
  id: string;
  workspaceId: string;
  name: string;
  kind: BookKind;
  size: number;
  addedAt: number;
  lastOpenedAt: number;
  lastPage: number;
  zoom: number;
  blob: Blob;
};

const DB_NAME = "stellun-academy";
const STORE = "books";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("This browser cannot keep books on the device."));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: "id" });
          store.createIndex("workspaceId", "workspaceId", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error ?? new Error("Could not open the book library."));
      };
    });
  }
  return dbPromise;
}

/** Runs one request in its own transaction and resolves with its result. */
function run<T>(mode: IDBTransactionMode, make: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = make(tx.objectStore(STORE));
        let value: T | undefined;
        req.onsuccess = () => {
          value = req.result;
        };
        tx.oncomplete = () => resolve(value as T);
        tx.onerror = () => reject(tx.error ?? new Error("Book library error."));
        tx.onabort = () => reject(tx.error ?? new Error("Book library was interrupted."));
      }),
  );
}

export async function listBooks(workspaceId: string): Promise<LibraryBook[]> {
  const rows = await run<LibraryBook[]>("readonly", (store) =>
    store.index("workspaceId").getAll(IDBKeyRange.only(workspaceId)),
  );
  return [...(rows ?? [])].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
}

export async function getBook(id: string): Promise<LibraryBook | undefined> {
  return run<LibraryBook | undefined>("readonly", (store) => store.get(id));
}

async function putBook(book: LibraryBook): Promise<void> {
  await run("readwrite", (store) => store.put(book));
}

export async function deleteBook(id: string): Promise<void> {
  await run("readwrite", (store) => store.delete(id));
}

function makeId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`;
}

function metaOf(b: LibraryBook): IndexMeta {
  return {
    id: b.id,
    workspaceId: b.workspaceId,
    name: b.name,
    kind: b.kind,
    size: b.size,
    addedAt: b.addedAt,
    lastOpenedAt: b.lastOpenedAt,
    lastPage: b.lastPage,
    zoom: b.zoom,
  };
}

function metaFromEntry(e: BookIndexEntry): IndexMeta {
  return {
    id: e.id,
    workspaceId: e.workspaceId,
    name: e.name,
    kind: e.kind,
    size: e.size,
    addedAt: e.addedAt,
    lastOpenedAt: e.lastOpenedAt,
    lastPage: e.lastPage,
    zoom: e.zoom,
  };
}

function clearChatFor(bookId: string): void {
  const key = `stellun:reader-chat:v1:${bookId}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw || raw === "[]") return;
    window.localStorage.setItem(key, "[]");
    noteLocalWrite(key);
  } catch {
    /* nothing to clean up */
  }
}

/** Removes this device's copy of any book removed elsewhere, and its highlights and chat if asked. */
async function applyRemovals(): Promise<void> {
  const removed = readBookIndex().filter((e) => e.removed);
  if (removed.length === 0) return;
  const local = (await run<LibraryBook[]>("readonly", (store) => store.getAll())) ?? [];
  for (const e of removed) {
    if (local.some((b) => b.id === e.id)) await deleteBook(e.id);
    if (!e.highlightsKept) {
      if (hasHighlightsFor(e.id)) clearHighlightsFor(e.id);
      clearChatFor(e.id);
    }
  }
}

/** Adds books that are on this device but not in the index yet, so they stay in step from now on. */
function indexLocal(local: LibraryBook[]): void {
  const index = readBookIndex();
  const fresh = local.filter((b) => !index.some((e) => e.id === b.id));
  if (fresh.length === 0) return;
  const stamp = new Date().toISOString();
  writeBookIndex([...index, ...fresh.map((b) => ({ ...metaOf(b), updatedAt: stamp }))]);
}

/** Hook used by the workspace reader. Loads the books for one workspace, and the ones missing here. */
export function useBookLibrary(workspaceId: string) {
  const [books, setBooks] = useState<LibraryBook[]>([]);
  const [missing, setMissing] = useState<BookIndexEntry[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      await applyRemovals();
      const all = (await run<LibraryBook[]>("readonly", (store) => store.getAll())) ?? [];
      indexLocal(all);
      setBooks(
        all.filter((b) => b.workspaceId === workspaceId).sort((a, b) => b.lastOpenedAt - a.lastOpenedAt),
      );
      setMissing(
        readBookIndex().filter(
          (e) => e.workspaceId === workspaceId && !e.removed && !all.some((b) => b.id === e.id),
        ),
      );
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your books.");
    } finally {
      setReady(true);
    }
  }, [workspaceId]);

  useEffect(() => {
    void refresh();
    const onChange = () => void refresh();
    window.addEventListener("stellun:book-index-changed", onChange);
    return () => window.removeEventListener("stellun:book-index-changed", onChange);
  }, [refresh]);

  const add = useCallback(
    async (file: File, kind: BookKind): Promise<LibraryBook> => {
      // Ask the browser to keep this data if storage runs low.
      void navigator.storage?.persist?.().catch(() => undefined);
      const now = Date.now();
      const record: LibraryBook = {
        id: makeId(),
        workspaceId,
        name: file.name,
        kind,
        size: file.size,
        addedAt: now,
        lastOpenedAt: now,
        lastPage: 1,
        zoom: 1,
        blob: file,
      };
      await putBook(record);
      upsertBookIndex(metaOf(record));
      await refresh();
      return record;
    },
    [workspaceId, refresh],
  );

  /** Puts back the file for a book that was added on another device. Notes and highlights carry on. */
  const reupload = useCallback(
    async (entry: BookIndexEntry, file: File): Promise<void> => {
      const kind = kindFromName(file.name);
      if (kind !== entry.kind) {
        throw new Error(`Choose the matching file for “${entry.name}”.`);
      }
      void navigator.storage?.persist?.().catch(() => undefined);
      const now = Date.now();
      const record: LibraryBook = {
        id: entry.id,
        workspaceId: entry.workspaceId,
        name: entry.name,
        kind: entry.kind,
        size: file.size,
        addedAt: entry.addedAt,
        lastOpenedAt: now,
        lastPage: entry.lastPage || 1,
        zoom: entry.zoom || 1,
        blob: file,
      };
      await putBook(record);
      upsertBookIndex(metaOf(record));
      await refresh();
    },
    [refresh],
  );

  const savePosition = useCallback(async (id: string, lastPage: number, zoom: number) => {
    const current = await getBook(id);
    if (!current) return;
    const next = { ...current, lastPage, zoom, lastOpenedAt: Date.now() };
    await putBook(next);
    upsertBookIndex(metaOf(next));
  }, []);

  /** Removes a book from every device. Highlights and chat stay unless highlightsKept is false. */
  const remove = useCallback(
    async (id: string, highlightsKept: boolean) => {
      const current = await getBook(id);
      const known = readBookIndex().find((e) => e.id === id);
      const meta = current ? metaOf(current) : known ? metaFromEntry(known) : null;
      await deleteBook(id);
      if (meta) tombstoneBook(meta, highlightsKept);
      await refresh();
    },
    [refresh],
  );

  return { books, missing, ready, error, add, reupload, savePosition, remove, refresh };
}
