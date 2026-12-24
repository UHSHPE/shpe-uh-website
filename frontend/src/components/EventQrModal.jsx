import { useEffect, useRef, useState } from "react";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { getEventScanCount } from "../api/api";
import EventPresentView from "./EventPresentView";
import { CloseIcon } from "./shopIcons";
import { formatEventDay, formatEventTime } from "../utils/events";

// "Noche de Café / GBM #3" -> "noche-de-cafe-gbm-3". Strips accents and
// anything a filesystem or chat app might choke on; falls back to "event"
// for a title that's all emoji/punctuation.
function fileSlug(title) {
  const slug = (title ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return slug || "event";
}

// QR modal for a hosted event — Sign in / Sign out segmented control (left
// out for committee meetings, which have no sign-out code), the
// QR itself (encoding a URL to our own site so the member's native camera
// opens it — no in-app scanner, see CLAUDE.md "QR attendance & points"),
// and a live scan counter polled every 5s. Escape-to-close, role="dialog",
// and focus-on-open borrowed from components/ConfirmDialog.jsx, which
// already solved these. Scrim uses the design handoff's navy value
// (rgba(0,31,91,.55)) rather than ConfirmDialog's rgba(3,10,30,.45).
export default function EventQrModal({ event, onClose }) {
  const [mode, setMode] = useState("signIn"); // "signIn" | "signOut"
  const [scanCount, setScanCount] = useState({ signed_in: 0, signed_out: 0 });
  const [presenting, setPresenting] = useState(false);
  const [downloadError, setDownloadError] = useState(false);
  const closeRef = useRef(null);
  const dialogRef = useRef(null);
  const downloadCanvasRef = useRef(null);

  // Polling lives here (not in EventPresentView) so switching into/out of
  // fullscreen never restarts the interval.
  useEffect(() => {
    let cancelled = false;
    function poll() {
      getEventScanCount(event.id)
        .then((res) => {
          if (!cancelled) setScanCount(res.data);
        })
        .catch(() => {});
    }
    poll();
    const id = setInterval(poll, 5000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [event.id]);

  // Hand keyboard focus back to whatever opened the modal (the event's
  // QR button) when it closes, instead of dropping it at the page top.
  useEffect(() => {
    const opener = document.activeElement;
    return () => opener?.focus?.();
  }, []);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === "Tab" && !presenting) {
        trapTab(e);
        return;
      }
      if (e.key !== "Escape") return;
      if (presenting) setPresenting(false);
      else onClose?.();
    }
    // Focus trap: Tab / Shift+Tab cycle inside the dialog instead of
    // escaping into the page hidden behind the scrim.
    function trapTab(e) {
      const focusable = dialogRef.current?.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;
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
    closeRef.current?.focus();
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [presenting, onClose]);

  const code = mode === "signIn" ? event.sign_in_code : event.sign_out_code;
  const url = `${window.location.origin}/attend/${code}`;
  const count = mode === "signIn" ? scanCount.signed_in : scanCount.signed_out;
  const modeLabel = mode === "signIn" ? "sign-in" : "sign-out";

  // Exports the hidden high-res canvas below rather than the on-screen SVG:
  // 1024px stays sharp on a projector or flyer, and its built-in white
  // border (quiet zone) is what lets phone cameras find the code once it's
  // pasted onto a dark slide or GroupMe background.
  function downloadQr() {
    setDownloadError(false);
    const canvas = downloadCanvasRef.current;
    if (!canvas) {
      setDownloadError(true);
      return;
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        setDownloadError(true);
        return;
      }
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      // Dated for meetings: they all share a title, and last week's QR is expired.
      const name = event.is_committee_meeting ? `${event.title} ${formatEventDay(event.start_time)}` : event.title;
      link.download = `${fileSlug(name)}-${modeLabel}-qr.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Revoking synchronously can cancel the download in Safari.
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    }, "image/png");
  }

  if (presenting) {
    return <EventPresentView event={event} mode={mode} url={url} count={count} onExit={() => setPresenting(false)} />;
  }

  return (
    <div
      onClick={onClose}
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
        animation: "shopFadeIn .2s ease",
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="qr-modal-title"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "460px",
          maxWidth: "100%",
          background: "#fff",
          borderRadius: "14px",
          boxShadow: "var(--shadow-modal)",
          animation: "shopRiseIn .25s ease",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 24px", borderBottom: "1px solid var(--border)" }}>
          <div>
            <h3 id="qr-modal-title" style={{ margin: 0, fontSize: "17px", fontWeight: 800, color: "var(--ink)" }}>
              {event.title}
            </h3>
            {/* A committee's meetings all share one title; the date tells them apart. */}
            <p style={{ margin: "2px 0 0", fontSize: "13px", color: "var(--muted)" }}>
              {formatEventDay(event.start_time)} · {formatEventTime(event.start_time, event.end_time)}
            </p>
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            aria-label="Close"
            style={{ width: "40px", height: "40px", borderRadius: "999px", border: "none", background: "var(--surface-soft)", color: "var(--ink-soft)", cursor: "pointer", display: "grid", placeItems: "center" }}
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div style={{ padding: "28px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: "20px" }}>
          {/* Segmented control */}
          {event.sign_out_code && (
            <div role="group" aria-label="Which code to show" style={{ display: "inline-flex", padding: "4px", gap: "4px", borderRadius: "999px", background: "var(--page-bg)", border: "1px solid var(--border)" }}>
              {[
                { key: "signIn", label: "Sign in" },
                { key: "signOut", label: "Sign out" },
              ].map((seg) => {
                const active = mode === seg.key;
                return (
                  <button
                    key={seg.key}
                    onClick={() => setMode(seg.key)}
                    aria-pressed={active}
                    style={{
                      padding: "8px 20px",
                      borderRadius: "999px",
                      border: "none",
                      background: active ? "var(--shpe-navy)" : "transparent",
                      color: active ? "#fff" : "var(--muted)",
                      fontSize: "14px",
                      fontWeight: active ? 700 : 600,
                      cursor: "pointer",
                    }}
                  >
                    {seg.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* 300px when there's room; shrinks with the card on narrow phones
              (334 = 300 + 16px padding + 1px border, each side). */}
          <div style={{ width: "100%", maxWidth: "334px", padding: "16px", border: "1px solid var(--border)", borderRadius: "12px" }}>
            <QRCodeSVG value={url} size={300} fgColor="#001F5B" bgColor="#ffffff" level="M" style={{ display: "block", width: "100%", height: "auto" }} />
          </div>

          <button
            onClick={() => setPresenting(true)}
            style={{
              width: "100%",
              height: "52px",
              borderRadius: "999px",
              border: "none",
              background: "var(--gradient-navy)",
              color: "#fff",
              fontSize: "16px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Fullscreen
          </button>

          <button
            onClick={downloadQr}
            style={{
              width: "100%",
              height: "48px",
              marginTop: "-8px",
              borderRadius: "999px",
              border: "1px solid var(--border-strong)",
              background: "#fff",
              color: "var(--shpe-navy)",
              fontSize: "15px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Download {modeLabel} QR
          </button>
          <QRCodeCanvas
            ref={downloadCanvasRef}
            value={url}
            size={1024}
            marginSize={4}
            fgColor="#001F5B"
            bgColor="#ffffff"
            level="M"
            aria-hidden="true"
            style={{ display: "none" }}
          />
          {downloadError && (
            <p role="alert" style={{ margin: "-8px 0 0", fontSize: "14px", color: "var(--shpe-red)" }}>
              Couldn't create the image. Try again, or screenshot the code above.
            </p>
          )}

          <p style={{ margin: 0, fontSize: "15px", fontWeight: 600, color: "var(--muted)" }}>
            {count} member{count === 1 ? "" : "s"} scanned so far
          </p>
        </div>
      </div>
    </div>
  );
}
