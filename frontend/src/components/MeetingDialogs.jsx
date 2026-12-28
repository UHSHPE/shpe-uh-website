import { useEffect, useRef, useState } from "react";
import { createMeeting, deleteMeeting, updateMeeting } from "../api/api";
import { formatEventDay, formatEventTime, parseUTC } from "../utils/events";
import ConfirmDialog from "./ConfirmDialog";
import { CloseIcon } from "./shopIcons";

// Create / edit / delete for a chair's committee meetings on /my-events. Both
// dialogs own their request, so a failure stays on screen beside the control
// that caused it and the page only hears about calls that worked.

// Create (no `meeting`) and edit (prefilled) share one form: the date and
// start time are the only things a chair decides, the server fills in the rest.
export function MeetingFormDialog({ meeting, onSaved, onStale, onClose }) {
  const initial = meeting ? toLocalFields(parseUTC(meeting.start_time)) : { date: "", time: "" };
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const dialogRef = useRef(null);
  const dateRef = useRef(null);

  useReturnFocus();
  useEffect(() => {
    dateRef.current?.focus();
  }, []);

  // On the document, not the dialog: focus falls to the page when Save is
  // disabled mid-request, and Escape and the Tab trap must survive that.
  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === "Escape" && !saving) onClose();
      if (e.key !== "Tab") return;
      const focusable = dialogRef.current.querySelectorAll("button:not([disabled]), input");
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const inside = dialogRef.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [saving, onClose]);

  function fail(message) {
    setError(message);
    dateRef.current?.focus();
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;
    if (!date || !time) {
      fail("Pick a date and a start time.");
      return;
    }
    const start = new Date(`${date}T${time}`);
    if (!(start > new Date())) {
      fail(PAST_TIME);
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const startTime = start.toISOString();
      const res = meeting ? await updateMeeting(meeting.id, startTime) : await createMeeting(startTime);
      onSaved(res.data);
    } catch (err) {
      fail(errorMessage(err, "Couldn't save the meeting. Check your connection and try again."));
      setSaving(false);
      if (isStale(err)) onStale();
    }
  }

  const fieldProps = {
    required: true,
    "aria-invalid": Boolean(error),
    "aria-describedby": error ? "meeting-form-error" : undefined,
    style: inputStyle,
  };

  // The scrim deliberately doesn't close this one: a stray tap while using the
  // native date picker would throw away what was typed.
  return (
    <div
      className="motion-safe:animate-[shopFadeIn_.2s_ease]"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,31,91,.55)",
        zIndex: 3200,
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "40px 16px",
        overflowY: "auto",
      }}
    >
      <form
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="meeting-form-title"
        aria-describedby="meeting-form-help"
        noValidate
        onSubmit={handleSubmit}
        className="motion-safe:animate-[shopRiseIn_.25s_ease]"
        style={{ width: "460px", maxWidth: "100%", background: "#fff", borderRadius: "14px", boxShadow: "var(--shadow-modal)" }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 24px", borderBottom: "1px solid var(--border)" }}>
          <h3 id="meeting-form-title" style={{ margin: 0, fontSize: "17px", fontWeight: 800, color: "var(--ink)" }}>
            {meeting ? "Edit meeting" : "New committee meeting"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            style={{ width: "44px", height: "44px", borderRadius: "999px", border: "none", background: "var(--surface-soft)", color: "var(--ink-soft)", cursor: "pointer", display: "grid", placeItems: "center" }}
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: "16px" }}>
          <p id="meeting-form-help" style={{ margin: 0, fontSize: "14px", lineHeight: 1.55, color: "var(--ink-soft)" }}>
            {meeting
              ? "The QR code stays the same, so one you already downloaded still works. Check-in opens an hour before the new start."
              : "We'll add your committee's name, 2 points, and sign-in only. Check-in opens an hour before the start."}
          </p>

          {/* Side by side when there's room, stacked on phones. */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "16px" }}>
            <label style={labelStyle}>
              Date
              <input ref={dateRef} type="date" value={date} min={toLocalFields(new Date()).date} onChange={(e) => setDate(e.target.value)} {...fieldProps} />
            </label>
            <label style={labelStyle}>
              Start time
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} {...fieldProps} />
            </label>
          </div>

          {error && (
            <p id="meeting-form-error" role="alert" style={errorStyle}>
              {error}
            </p>
          )}
        </div>

        <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", padding: "16px 24px", borderTop: "1px solid var(--border)" }}>
          <button type="button" className="ghostBtn" onClick={onClose} disabled={saving} style={footerBtnStyle}>
            Cancel
          </button>
          <button type="submit" className="primaryBtn" disabled={saving} style={footerBtnStyle}>
            {saving ? "Saving…" : meeting ? "Save changes" : "Create meeting"}
          </button>
        </div>
      </form>
    </div>
  );
}

export function DeleteMeetingDialog({ meeting, onDeleted, onStale, onClose }) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(null);
  useReturnFocus();

  async function handleConfirm() {
    setError(null);
    setDeleting(true);
    try {
      await deleteMeeting(meeting.id);
      onDeleted(meeting);
    } catch (err) {
      setError(errorMessage(err, "Couldn't delete the meeting. Check your connection and try again."));
      setDeleting(false);
      if (isStale(err)) onStale();
    }
  }

  return (
    <ConfirmDialog
      title="Delete this meeting?"
      body={
        <>
          <p style={{ margin: 0 }}>
            <strong>{meeting.title}</strong> on {formatEventDay(meeting.start_time)} at {formatEventTime(meeting.start_time)} will
            be removed and its QR code will stop working, including any copy you already downloaded. You can't undo this.
          </p>
          {error && (
            <p role="alert" style={{ ...errorStyle, marginTop: "12px" }}>
              {error}
            </p>
          )}
        </>
      }
      confirmLabel="Delete meeting"
      cancelLabel="Keep meeting"
      tone="danger"
      busy={deleting}
      onConfirm={handleConfirm}
      onCancel={() => {
        if (!deleting) onClose();
      }}
    />
  );
}

const PAST_TIME = "That time has already passed. Pick a later one.";

const labelStyle = {
  display: "flex",
  flexDirection: "column",
  gap: "6px",
  minWidth: 0,
  fontSize: "14px",
  fontWeight: 700,
  color: "var(--ink-soft)",
};

// 16px text stops iOS zooming in on focus; appearance: none and the fixed
// height stop Safari's date input from overflowing or collapsing when empty.
// The browser's own focus ring is left on.
const inputStyle = {
  width: "100%",
  minWidth: 0,
  height: "48px",
  padding: "0 13px",
  border: "1px solid var(--border-strong)",
  borderRadius: "var(--radius-md)",
  background: "#fff",
  color: "var(--ink)",
  fontFamily: "var(--font-body)",
  fontSize: "16px",
  WebkitAppearance: "none",
  appearance: "none",
};

const footerBtnStyle = { minHeight: "44px", padding: "10px 20px", fontSize: "14px" };

const errorStyle = { margin: 0, fontSize: "14px", fontWeight: 600, color: "var(--shpe-red)" };

// Hands keyboard focus back to whatever opened the dialog. Captured during the
// first render because by effect time a child may already have taken focus.
function useReturnFocus() {
  const [opener] = useState(() => document.activeElement);
  useEffect(() => () => opener?.focus?.(), [opener]);
}

// Date -> the local "YYYY-MM-DD" and "HH:MM" that native inputs expect.
function toLocalFields(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

// A string detail is written for people. A 422's is pydantic's array, and the
// only thing it can reject here is a start time that's already gone by.
function errorMessage(err, fallback) {
  const detail = err.response?.data?.detail;
  if (typeof detail === "string") return detail;
  return err.response?.status === 422 ? PAST_TIME : fallback;
}

// The page's copy is behind the server's: the meeting was deleted, locked, or
// clashes with one this page hasn't loaded.
function isStale(err) {
  return err.response?.status === 404 || err.response?.status === 409;
}
