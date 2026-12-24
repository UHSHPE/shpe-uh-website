/* eslint-disable no-unused-vars */
import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { getAllChairEvents, getMyEvents } from "../api/api";
import { isChair, isEboard } from "../utils/shop";
import { eventColor, eventTypeLabel, formatEventDay, formatEventTime, parseUTC } from "../utils/events";
import EventQrModal from "../components/EventQrModal";
import EventAttendancePanel from "../components/EventAttendancePanel";
import EventStatsPanel from "../components/EventStatsPanel";
import { DeleteMeetingDialog, MeetingFormDialog } from "../components/MeetingDialogs";
import Pagination from "../components/Pagination";
import useDocumentTitle from "../hooks/useDocumentTitle";
import usePagination from "../hooks/usePagination";

// Chair/E-Board Events page — My Events (what the caller hosts), All Events
// (the whole chapter calendar) and, for chairs only, Committee Meetings (their
// own committee's, kept out of the other two tabs). Route gate mirrors
// pages/shop-manager.jsx: PrivateRoute handles "must be signed in", this
// page bounces anyone who isn't a chair or E-Board member back to the
// dashboard. isChair is NOT a superset of isEboard (the president is E-Board
// but not a chair), so both checks are required.
//
// Per-event permissions ride on the payload rather than being re-derived
// from the role here: /events/all fills sign_in_code/sign_out_code only for
// events whose QR this caller may present (every event for E-Board, hosted
// events for a chair) and can_view_roster only for the narrower set that may
// read names. Both are advisory — the endpoints behind each button re-check
// server-side — so the point of reading them is to hide a button rather than
// offer one that 403s.
export default function MyEventsPage() {
  useDocumentTitle("Events");
  const { user } = useAuth();
  const { showToast } = useCart();
  const [tab, setTab] = useState("mine"); // "mine" | "all" | "meetings"
  const [view, setView] = useState("upcoming"); // "upcoming" | "past"
  const [mineEvents, setMineEvents] = useState([]);
  const [allEvents, setAllEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [qrEvent, setQrEvent] = useState(null);
  // Which card is expanded, and into which panel. One at a time: the panels
  // are tall, and two open rosters push every other event off the screen.
  const [expanded, setExpanded] = useState(null); // { id, panel: "attendance" | "stats" }
  const [meetingForm, setMeetingForm] = useState(null); // { meeting } to edit, {} to create
  const [deletingMeeting, setDeletingMeeting] = useState(null);
  const [editedId, setEditedId] = useState(null); // row showing the "QR hasn't changed" note
  const newMeetingRef = useRef(null);

  const authorized = user && (isChair(user) || isEboard(user));

  useEffect(() => {
    if (!authorized) return;
    let cancelled = false;
    Promise.all([getMyEvents(), getAllChairEvents()])
      .then(([mine, all]) => {
        if (cancelled) return;
        setMineEvents(mine.data);
        setAllEvents(all.data);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authorized]);

  // A chair's allEvents only ever holds their own committee's meetings.
  const events = useMemo(
    () => (tab === "mine" ? mineEvents : allEvents).filter((ev) => ev.is_committee_meeting === (tab === "meetings")),
    [tab, mineEvents, allEvents]
  );

  // The API returns each list oldest first. Upcoming keeps that order (soonest
  // first); Past flips it so the most recent event is on top.
  const visible = useMemo(
    () =>
      view === "past"
        ? events.filter(isPast).reverse()
        : events.filter((ev) => !isPast(ev)),
    [events, view]
  );

  // Above the early returns below — a hook can't be called conditionally.
  const pager = usePagination(visible, { resetKey: `${tab}|${view}` });

  if (!user) {
    return (
      <div style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--blue)", fontWeight: 600, fontFamily: "Work Sans, sans-serif" }}>
        Loading…
      </div>
    );
  }

  if (!authorized) {
    return <Navigate to="/dashboard" replace />;
  }

  const noun = tab === "meetings" ? "meetings" : "events";

  function togglePanel(eventId, panel) {
    setExpanded((current) =>
      current && current.id === eventId && current.panel === panel ? null : { id: eventId, panel }
    );
  }

  // The API returns the saved row, so the list updates in place. The caller
  // hosts it, hence the roster flag that only /events/all rows carry.
  function handleMeetingSaved(meeting) {
    const row = { ...meeting, can_view_roster: true };
    setAllEvents((list) =>
      [...list.filter((ev) => ev.id !== row.id), row].sort((a, b) => parseUTC(a.start_time) - parseUTC(b.start_time))
    );
    // ?. is required: React Compiler reads this during render, when no form is open.
    if (meetingForm?.meeting) {
      setEditedId(row.id);
      showToast("Meeting updated");
    } else {
      setView("upcoming");
      setQrEvent(row);
    }
    setMeetingForm(null);
  }

  function handleMeetingDeleted(meeting) {
    setAllEvents((list) => list.filter((ev) => ev.id !== meeting.id));
    setDeletingMeeting(null);
    // The row's Delete button is gone, so focus has nowhere to return to.
    newMeetingRef.current?.focus();
    showToast("Meeting deleted");
  }

  // Quietly catch up after the server refused because this page was behind.
  function refreshMeetings() {
    getAllChairEvents()
      .then((all) => setAllEvents(all.data))
      .catch(() => {}); // the dialog is already showing the error that matters
  }

  return (
    <div style={{ maxWidth: "1040px", margin: "0 auto", padding: "16px 20px 80px", fontFamily: "Work Sans, sans-serif" }}>
      <motion.div initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
        <h1 style={{ margin: "0 0 6px", fontSize: "30px", fontWeight: 800, color: "var(--shpe-navy)" }}>Events</h1>
        <p style={{ margin: "0 0 24px", fontSize: "14px", color: "var(--muted)" }}>
          Present a QR code at the door for sign-in and sign-out, review who checked in, and see how each event turned out.
        </p>
      </motion.div>

      {loadError && (
        <p style={{ margin: "0 0 24px", fontSize: "14px", color: "var(--shpe-red)", fontWeight: 600 }}>
          Couldn't load events. Refresh to try again.
        </p>
      )}

      {/* Sub-tabs — underline style, matching Shop Manager / Members. The type
          and gap shrink on phones so all three tabs fit on one line. */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0 clamp(8px, 2.6vw, 28px)", borderBottom: "1px solid var(--border)", marginBottom: "22px" }}>
        {[
          { key: "mine", label: "My Events" },
          { key: "all", label: "All Events" },
          ...(isChair(user) ? [{ key: "meetings", label: "Committee Meetings" }] : []),
        ].map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              style={{
                position: "relative",
                border: "none",
                background: "transparent",
                padding: "10px 2px 14px",
                fontSize: "clamp(14px, 3.7vw, 16px)",
                fontFamily: "inherit",
                fontWeight: active ? 700 : 500,
                color: active ? "var(--shpe-navy)" : "var(--muted)",
                cursor: "pointer",
              }}
            >
              {t.label}
              {active && (
                <span style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "2px", background: "var(--shpe-navy)", borderRadius: "999px" }} />
              )}
            </button>
          );
        })}
      </div>

      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "18px" }}>
        {events.length > 0 && (
          <div role="group" aria-label="Which events to show" style={{ display: "inline-flex", padding: "4px", gap: "4px", borderRadius: "999px", background: "var(--page-bg)", border: "1px solid var(--border)" }}>
            {[
              { key: "upcoming", label: "Upcoming" },
              { key: "past", label: "Past" },
            ].map((v) => {
              const active = view === v.key;
              return (
                <button
                  key={v.key}
                  onClick={() => setView(v.key)}
                  aria-pressed={active}
                  style={{
                    padding: "8px 20px",
                    borderRadius: "999px",
                    border: "none",
                    background: active ? "var(--shpe-navy)" : "transparent",
                    color: active ? "#fff" : "var(--muted)",
                    fontSize: "14px",
                    fontFamily: "inherit",
                    fontWeight: active ? 700 : 600,
                    cursor: "pointer",
                  }}
                >
                  {v.label}
                </button>
              );
            })}
          </div>
        )}

        {tab === "meetings" && (
          <button
            ref={newMeetingRef}
            className="primaryBtn"
            disabled={loading}
            onClick={() => setMeetingForm({})}
            style={{ minHeight: "44px", marginLeft: "auto", padding: "10px 20px", fontSize: "14px", whiteSpace: "nowrap" }}
          >
            New committee meeting
          </button>
        )}
      </div>

      {loading ? (
        <p style={{ color: "var(--muted)", fontSize: "14px" }}>Loading {noun}…</p>
      ) : events.length === 0 ? (
        <div style={{ border: "1px solid var(--border)", borderRadius: "12px", padding: "48px 24px", textAlign: "center", color: "var(--muted)", fontSize: "14px", background: "#fff" }}>
          {EMPTY_TEXT[tab]}
        </div>
      ) : visible.length === 0 ? (
        <div style={{ border: "1px solid var(--border)", borderRadius: "12px", padding: "48px 24px", textAlign: "center", color: "var(--muted)", fontSize: "14px", background: "#fff" }}>
          {view === "upcoming" ? `No upcoming ${noun}. Earlier ones are under Past.` : `No past ${noun} yet.`}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {pager.pageItems.map((ev) => {
            // /events/mine only ever returns events this caller hosts, so
            // both permissions are implicit there; /events/all says so
            // per row.
            const canPresentQr = tab === "mine" || Boolean(ev.sign_in_code);
            const canViewRoster = tab === "mine" || ev.can_view_roster;
            const openPanel = expanded && expanded.id === ev.id ? expanded.panel : null;

            return (
              <div key={ev.id}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "16px",
                    background: "#fff",
                    border: "1px solid var(--border)",
                    borderLeft: `4px solid ${eventColor(ev.event_type)}`,
                    borderRadius: openPanel ? "12px 12px 0 0" : "12px",
                    boxShadow: "var(--shadow-card)",
                    padding: "18px 20px",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ flex: 1, minWidth: "220px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "4px" }}>
                      <span
                        style={{
                          display: "inline-block",
                          background: eventColor(ev.event_type),
                          color: "#fff",
                          borderRadius: "999px",
                          padding: "2px 10px",
                          fontSize: "11px",
                          fontWeight: 700,
                        }}
                      >
                        {eventTypeLabel(ev.event_type)}
                      </span>
                      <p style={{ margin: 0, fontWeight: 700, fontSize: "16px", color: "var(--ink)" }}>{ev.title}</p>
                    </div>
                    <p style={{ margin: 0, fontSize: "13px", color: "var(--muted)" }}>
                      🕒 {formatEventDay(ev.start_time)} · {formatEventTime(ev.start_time, ev.end_time)}
                    </p>
                    {ev.location && (
                      <p style={{ margin: "2px 0 0", fontSize: "13px", color: "var(--muted)" }}>📍 {ev.location}</p>
                    )}
                    {editedId === ev.id && (
                      <p role="status" style={{ margin: "6px 0 0", fontSize: "13px", fontWeight: 600, color: "var(--success-deep)" }}>
                        Time updated. The QR code is the same, so one you already downloaded still works.
                      </p>
                    )}
                  </div>

                  {ev.points_value > 0 && (
                    <span
                      style={{
                        background: "var(--shpe-red)",
                        color: "#fff",
                        borderRadius: "999px",
                        padding: "4px 10px",
                        fontSize: "12px",
                        fontWeight: 700,
                        whiteSpace: "nowrap",
                      }}
                    >
                      +{ev.points_value} pts
                    </span>
                  )}

                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    {canPresentQr && (
                      <button
                        onClick={() => setQrEvent(ev)}
                        className="primaryBtn"
                        style={{ minHeight: "44px", padding: "8px 16px", fontSize: "13px" }}
                      >
                        Show QR
                      </button>
                    )}
                    {canViewRoster && (
                      <button
                        onClick={() => togglePanel(ev.id, "attendance")}
                        style={secondaryBtnStyle}
                      >
                        {openPanel === "attendance" ? "Hide attendance" : "Attendance"} ({ev.attendee_count})
                      </button>
                    )}
                    {/* Statistics are aggregate-only, so this one is offered
                        on every event — including other committees'. */}
                    <button onClick={() => togglePanel(ev.id, "stats")} style={secondaryBtnStyle}>
                      {openPanel === "stats" ? "Hide stats" : "Stats"}
                    </button>
                    {canManage(ev) && (
                      <>
                        <button
                          onClick={() => {
                            setEditedId(null);
                            setMeetingForm({ meeting: ev });
                          }}
                          aria-label={`Edit ${ev.title}, ${formatEventDay(ev.start_time)}`}
                          style={secondaryBtnStyle}
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => setDeletingMeeting(ev)}
                          aria-label={`Delete ${ev.title}, ${formatEventDay(ev.start_time)}`}
                          style={{ ...secondaryBtnStyle, color: "var(--shpe-red)" }}
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {openPanel === "attendance" && <EventAttendancePanel event={ev} />}
                {openPanel === "stats" && <EventStatsPanel event={ev} />}
              </div>
            );
          })}
          <Pagination {...pager} label={noun} />
        </div>
      )}

      {meetingForm && (
        <MeetingFormDialog
          meeting={meetingForm.meeting}
          onSaved={handleMeetingSaved}
          onStale={refreshMeetings}
          onClose={() => setMeetingForm(null)}
        />
      )}
      {deletingMeeting && (
        <DeleteMeetingDialog
          meeting={deletingMeeting}
          onDeleted={handleMeetingDeleted}
          onStale={refreshMeetings}
          onClose={() => setDeletingMeeting(null)}
        />
      )}
      {qrEvent && <EventQrModal event={qrEvent} onClose={() => setQrEvent(null)} />}
    </div>
  );
}

const EMPTY_TEXT = {
  mine: "You aren't hosting any events yet.",
  all: "No events on the calendar yet.",
  meetings: "No committee meetings yet. Create one to get its sign-in QR code.",
};

const secondaryBtnStyle = {
  minHeight: "44px",
  borderRadius: "999px",
  padding: "8px 16px",
  fontSize: "13px",
  fontWeight: 700,
  border: "1px solid var(--border-strong)",
  background: "#fff",
  color: "var(--shpe-blue)",
  cursor: "pointer",
};

// The server's answer, plus the clock: a page left open past the start would
// otherwise keep offering an edit that can only be refused.
function canManage(event) {
  return event.can_manage && parseUTC(event.start_time) > new Date();
}

// Past starts the day after an event ends, not at its end time: members scan
// the sign-out QR as it wraps up, and the codes work until midnight too.
function isPast(event) {
  const lastDay = parseUTC(event.end_time ?? event.start_time);
  lastDay.setHours(23, 59, 59, 999);
  return lastDay < new Date();
}
