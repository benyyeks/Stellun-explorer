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

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings · STELLUN" },
      { name: "description", content: "Display, study goals, reading and notifications for STELLUN." },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  return (
    <div className="ac-page ac-page--settings">
      <SpaceField />
      <h1>Settings</h1>
      <p className="ac-setting-help">Changes save to your account and sync across your devices.</p>
      <nav className="ac-settings-nav" aria-label="Settings sections">
        <a href="#sec-display">Display</a>
        <a href="#sec-goals">Study goals</a>
        <a href="#sec-reading">Reading</a>
        <a href="#sec-notifications">Notifications</a>
        <a href="#sec-data">Data and privacy</a>
      </nav>
      <div className="ac-section-stack">
        <div id="sec-display"><DisplaySection /></div>
        <div id="sec-goals"><GoalsSection /></div>
        <div id="sec-reading"><ReadingSection /></div>
        <div id="sec-notifications"><NotificationsSection /></div>
        <div id="sec-data"><DataSection /></div>
      </div>
    </div>
  );
}
