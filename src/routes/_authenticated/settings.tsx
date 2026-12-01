import { createFileRoute } from "@tanstack/react-router";
import "@/styles/academy.css";
import { SpaceField } from "@/components/site/space-field";
import {
  DataSection,
  DisplaySection,
  GoalsSection,
  NotificationsSection,
  ReadingSection,
} from "@/routes/_authenticated/academy.settings";

/**
 * Main settings (site + Academy in one place).
 * Academy-specific controls live under the Academy group so users
 * do not hunt a second settings route.
 */
export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings · STELLUN" },
      {
        name: "description",
        content: "Display, Academy study goals, reading, notifications, and data for STELLUN.",
      },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  return (
    <main className="settings-shell page-main">
      <SpaceField />

      <div className="container settings-inner">
        <header className="settings-head">
          <h1 className="settings-title">Settings</h1>
          <p className="settings-lead">
            Changes save on this device and sync with your account where signed in.
          </p>
        </header>

        <nav className="settings-nav" aria-label="Settings sections">
          <a href="#sec-display">Display</a>
          <a href="#sec-academy">Academy</a>
          <a href="#sec-notifications">Notifications</a>
          <a href="#sec-data">Data and privacy</a>
        </nav>

        <div className="settings-stack">
          {/* Site appearance */}
          <div id="sec-display" className="settings-block">
            <DisplaySection />
          </div>

          {/* Academy group: goals + reading */}
          <div id="sec-academy" className="settings-block settings-block--group">
            <div className="settings-group-label">
              <h2 className="settings-group-title">Academy</h2>
              <p className="settings-group-help">
                Study goals and reading preferences for the Academy workspace.
              </p>
            </div>
            <div className="settings-group-body">
              <div id="sec-goals">
                <GoalsSection />
              </div>
              <div id="sec-reading">
                <ReadingSection />
              </div>
            </div>
          </div>

          <div id="sec-notifications" className="settings-block">
            <NotificationsSection />
          </div>

          <div id="sec-data" className="settings-block">
            <DataSection />
          </div>
        </div>
      </div>
    </main>
  );
}
