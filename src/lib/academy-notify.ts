// Academy notifications: a daily study reminder, milestone alerts and a Sunday summary.
// Checks run while the Academy is open (the first check after a reminder time raises it).
// Browser notifications appear when you have allowed them, while the site is open.
import { readAcademyPrefs, type AcademyPrefs } from "@/lib/academy-prefs";
import { noteLocalWrite } from "@/lib/academy-sync";

export type AcademyNotice = {
  id: string;
  kind: "reminder" | "milestone" | "summary";
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
};

type ReminderState = {
  lastReminderDay: string;
  alertedWorkspaces: string[];
  lastSummaryWeek: string;
};

export type WorkspaceLite = { id: string; title: string; checklist: { done: boolean }[] };

const NOTICE_KEY = "stellun:notifications:v1";
const STATE_KEY = "stellun:reminder-state:v1";
export const NOTICES_EVENT = "stellun:notices-changed";

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    noteLocalWrite(key);
    window.dispatchEvent(new Event(NOTICES_EVENT));
  } catch {
    /* storage full or blocked */
  }
}

export function readNotices(): AcademyNotice[] {
  return readJson<AcademyNotice[]>(NOTICE_KEY, []);
}

function readState(): ReminderState {
  return {
    lastReminderDay: "",
    alertedWorkspaces: [],
    lastSummaryWeek: "",
    ...readJson<Partial<ReminderState>>(STATE_KEY, {}),
  };
}

export function markNoticeRead(id: string): void {
  writeJson(NOTICE_KEY, readNotices().map((n) => (n.id === id ? { ...n, read: true } : n)));
}

export function markAllNoticesRead(): void {
  writeJson(NOTICE_KEY, readNotices().map((n) => ({ ...n, read: true })));
}

/** Shows a browser notification when permission has been granted. */
export function browserNotify(title: string, body: string): void {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  try {
    new Notification(title, { body, icon: "/favicon-32x32.png", tag: "stellun-academy" });
  } catch {
    /* some browsers refuse outside a user gesture */
  }
}

export async function requestBrowserPermission(): Promise<NotificationPermission | "unsupported"> {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.requestPermission();
}

export function browserPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

function addNotice(kind: AcademyNotice["kind"], title: string, body: string, now: Date): void {
  const notice: AcademyNotice = {
    id: `${kind}-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    kind,
    title,
    body,
    createdAt: now.toISOString(),
    read: false,
  };
  writeJson(NOTICE_KEY, [notice, ...readNotices()].slice(0, 40));
  browserNotify(title, body);
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function weekKey(d: Date): string {
  const start = new Date(d);
  start.setDate(d.getDate() - d.getDay());
  return dayKey(start);
}

function isAtOrAfter(d: Date, hhmm: string): boolean {
  const parts = hhmm.split(":").map(Number);
  const h = parts[0] ?? Number.NaN;
  const m = parts[1] ?? Number.NaN;
  if (!Number.isFinite(h) || !Number.isFinite(m)) return false;
  return d.getHours() * 60 + d.getMinutes() >= h * 60 + m;
}

/** Runs the checks. Safe to call often: each notice is raised once. */
export function runNotificationChecks(workspaces: WorkspaceLite[], now: Date = new Date()): void {
  const prefs: AcademyPrefs = readAcademyPrefs();
  const state = readState();
  let changed = false;
  const today = dayKey(now);

  if (prefs.remindersOn && isAtOrAfter(now, prefs.reminderTime) && state.lastReminderDay !== today) {
    const next = workspaces[0];
    addNotice(
      "reminder",
      "Time to study",
      next ? `Pick up ${next.title} today.` : "Open the Academy and start a workspace.",
      now,
    );
    state.lastReminderDay = today;
    changed = true;
  }

  if (prefs.achievementAlerts) {
    for (const w of workspaces) {
      if (w.checklist.length === 0 || !w.checklist.every((c) => c.done)) continue;
      if (state.alertedWorkspaces.includes(w.id)) continue;
      addNotice("milestone", "Milestone reached", `${w.title}: every checklist item is done.`, now);
      state.alertedWorkspaces = [...state.alertedWorkspaces, w.id].slice(-100);
      changed = true;
    }
  }

  if (prefs.weeklySummary && now.getDay() === 0 && now.getHours() >= 18 && state.lastSummaryWeek !== weekKey(now)) {
    const done = workspaces.reduce((n, w) => n + w.checklist.filter((c) => c.done).length, 0);
    const total = workspaces.reduce((n, w) => n + w.checklist.length, 0);
    addNotice(
      "summary",
      "Your week in the Academy",
      `${workspaces.length} workspaces, ${done} of ${total} checklist items done.`,
      now,
    );
    state.lastSummaryWeek = weekKey(now);
    changed = true;
  }

  if (changed) writeJson(STATE_KEY, state);
}
