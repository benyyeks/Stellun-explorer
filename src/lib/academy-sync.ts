// Keeps the Academy's saved data in step across your devices.
// Every change is saved in this browser and copied to your account. When the Academy opens, and
// when you return to the tab, newer copies from other devices are pulled in. The newest change wins.
import { supabase } from "@/integrations/supabase/client";

export const SYNC_KEYS = [
  "stellun:study-workspaces:v1",
  "stellun:academy-prefs:v1",
  "stellun:notifications:v1",
  "stellun:reminder-state:v1",
  "stellun:book-index:v1",
] as const;

/** Per-book data (highlights, chat) has one key per book, so it is matched by prefix. */
export const SYNC_PREFIXES = [
  "stellun:reader-highlights:v3:",
  "stellun:reader-chat:v1:",
  "stellun:office-highlights:v1:",
] as const;
const isBookData = (key: string) => SYNC_PREFIXES.some((p) => key.startsWith(p));

const CHANGE_EVENTS: Record<string, string> = {
  "stellun:study-workspaces:v1": "stellun:workspaces-changed",
  "stellun:academy-prefs:v1": "stellun:academy-prefs-changed",
  "stellun:notifications:v1": "stellun:notices-changed",
  "stellun:reminder-state:v1": "stellun:notices-changed",
  "stellun:book-index:v1": "stellun:book-index-changed",
};

const stampKey = (key: string) => `stellun:sync-stamp:${key}`;
const isSyncKey = (key: string) => (SYNC_KEYS as readonly string[]).includes(key) || isBookData(key);

let activeUser: string | null = null;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
const pending = new Set<string>();

/** Call after every local save of a synced key. Copies the change to the account shortly after. */
export function noteLocalWrite(key: string): void {
  if (typeof window === "undefined" || !isSyncKey(key)) return;
  try {
    window.localStorage.setItem(stampKey(key), new Date().toISOString());
  } catch {
    /* storage blocked: keep going */
  }
  pending.add(key);
  if (!activeUser) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => void pushPending(), 800);
}

async function pushPending(): Promise<void> {
  const user = activeUser;
  if (!user) return;
  const keys = [...pending];
  pending.clear();
  for (const key of keys) {
    const raw = window.localStorage.getItem(key);
    if (raw === null) continue;
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      continue;
    }
    const updatedAt = window.localStorage.getItem(stampKey(key)) ?? new Date().toISOString();
    const { error } = await (supabase as any)
      .from("academy_user_state")
      .upsert({ user_id: user, key, value, updated_at: updatedAt }, { onConflict: "user_id,key" });
    if (error) pending.add(key); // try again on the next save or pull
  }
}

/** Pulls newer copies from the account. Returns true if anything on this device changed. */
export async function pullAcademyState(): Promise<boolean> {
  const user = activeUser;
  if (!user) return false;
  const { data, error } = await (supabase as any)
    .from("academy_user_state")
    .select("key, value, updated_at")
    .eq("user_id", user);
  if (error || !Array.isArray(data)) return false;

  let changed = false;
  const seen = new Set<string>();
  for (const row of data as { key: string; value: unknown; updated_at: string }[]) {
    if (!isSyncKey(row.key)) continue;
    seen.add(row.key);
    const localStamp = Date.parse(window.localStorage.getItem(stampKey(row.key)) ?? "") || 0;
    const serverStamp = Date.parse(row.updated_at) || 0;
    if (serverStamp > localStamp + 500) {
      window.localStorage.setItem(row.key, JSON.stringify(row.value));
      window.localStorage.setItem(stampKey(row.key), row.updated_at);
      const eventName = CHANGE_EVENTS[row.key] ?? (isBookData(row.key) ? "stellun:reader-data-changed" : undefined);
      if (eventName) window.dispatchEvent(new Event(eventName));
      changed = true;
    } else if (localStamp > serverStamp + 500 && window.localStorage.getItem(row.key) !== null) {
      pending.add(row.key);
    }
  }
  // Anything saved only on this device goes up to the account.
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key && isSyncKey(key) && !seen.has(key)) pending.add(key);
  }
  if (pending.size > 0) await pushPending();
  return changed;
}

/** Starts syncing for a signed-in user. Returns a function that stops it. */
export function startAcademySync(userId: string): () => void {
  activeUser = userId;
  void pullAcademyState();
  const onVisible = () => {
    if (document.visibilityState === "visible") void pullAcademyState();
  };
  document.addEventListener("visibilitychange", onVisible);
  const poll = window.setInterval(onVisible, 60_000);
  return () => {
    activeUser = null;
    document.removeEventListener("visibilitychange", onVisible);
    window.clearInterval(poll);
  };
}
