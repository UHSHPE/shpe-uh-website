/* eslint-disable no-unused-vars */
import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useAuth } from "../context/AuthContext";
import { getAllChairEvents, getMyEvents } from "../api/api";
import { isChair, isEboard } from "../utils/shop";
import { eventColor, eventTypeLabel, formatEventDay, formatEventTime, parseUTC } from "../utils/events";
import EventQrModal from "../components/EventQrModal";
import EventAttendancePanel from "../components/EventAttendancePanel";
import EventStatsPanel from "../components/EventStatsPanel";
import Pagination from "../components/Pagination";
import useDocumentTitle from "../hooks/useDocumentTitle";
import usePagination from "../hooks/usePagination";

// Chair/E-Board Events page — My Events (what the caller hosts) and All
// Events (the whole chapter calendar). Route gate mirrors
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
  const [tab, setTab] = useState("mine");
  const [view, setView] = useState("upcoming"); // "upcoming" | "past"
  const [mineEvents, setMineEvents] = useState([]);
  const [allEvents, setAllEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [qrEvent, setQrEvent] = useState(null);
  // Which card is expanded, and into which panel. One at a time: the panels
  // are tall, and two open rosters push every other event off the screen.
  const [expanded, setExpanded] = useState(null); // { id, panel: "attendance" | "stats" }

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

  const events = tab === "mine" ? mineEvents : allEvents;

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

  function togglePanel(eventId, panel) {
    setExpanded((current) =>
      current && current.id === eventId && current.panel === panel ? null : { id: eventId, panel }
    );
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

      {/* Sub-tabs — underline style, matching Shop Manager / Members. */}
      <div style={{ display: "flex", gap: "28px", borderBottom: "1px solid var(--border)", marginBottom: "22px" }}>
        {[
          { key: "mine", label: "My Events" },
          { key: "all", label: "All Events" },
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
                fontSize: "16px",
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

      {events.length > 0 && (
        <div role="group" aria-label="Which events to show" style={{ display: "inline-flex", padding: "4px", gap: "4px", marginBottom: "18px", borderRadius: "999px", background: "var(--page-bg)", border: "1px solid var(--border)" }}>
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

      {loading ? (
        <p style={{ color: "var(--muted)", fontSize: "14px" }}>Loading events…</p>
      ) : events.length === 0 ? (
        <div style={{ border: "1px solid var(--border)", borderRadius: "12px", padding: "48px 24px", textAlign: "center", color: "var(--muted)", fontSize: "14px", background: "#fff" }}>
          {tab === "mine" ? "You aren't hosting any events yet." : "No events on the calendar yet."}
        </div>
      ) : visible.length === 0 ? (
        <div style={{ border: "1px solid var(--border)", borderRadius: "12px", padding: "48px 24px", textAlign: "center", color: "var(--muted)", fontSize: "14px", background: "#fff" }}>
          {view === "upcoming" ? "No upcoming events. Earlier ones are under Past." : "No past events yet."}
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
                        style={{ padding: "8px 16px", fontSize: "13px" }}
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
                  </div>
                </div>

                {openPanel === "attendance" && <EventAttendancePanel event={ev} />}
                {openPanel === "stats" && <EventStatsPanel event={ev} />}
              </div>
            );
          })}
          <Pagination {...pager} label="events" />
        </div>
      )}

      {qrEvent && <EventQrModal event={qrEvent} onClose={() => setQrEvent(null)} />}
    </div>
  );
}

const secondaryBtnStyle = {
  borderRadius: "999px",
  padding: "8px 16px",
  fontSize: "13px",
  fontWeight: 700,
  border: "1px solid var(--border-strong)",
  background: "#fff",
  color: "var(--shpe-blue)",
  cursor: "pointer",
};

// Past starts the day after an event ends, not at its end time: members scan
// the sign-out QR as it wraps up, and the codes work until midnight too.
function isPast(event) {
  const lastDay = parseUTC(event.end_time ?? event.start_time);
  lastDay.setHours(23, 59, 59, 999);
  return lastDay < new Date();
}
