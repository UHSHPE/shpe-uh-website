import { useState } from "react";
import { Link } from "react-router-dom";
import CheckInSuccess from "../CheckInSuccess";
import shpeMark from "../../assets/logos/shpeMark.png";
import { formatEventTime } from "../../utils/events";
import { AttendanceShell, PrimaryCta, Reveal } from "./AttendanceLayout";

function EventSummaryCard({ event }) {
  return (
    <div
      style={{
        background: "rgba(255,255,255,.12)",
        border: "1px solid rgba(255,255,255,.2)",
        borderRadius: "14px",
        padding: "18px 20px",
        display: "flex",
        flexDirection: "column",
        gap: "8px",
      }}
    >
      <p style={{ margin: 0, fontSize: "19px", fontWeight: 700 }}>
        {event.title}
      </p>
      <p
        style={{ margin: 0, fontSize: "15px", color: "rgba(255,255,255,.85)" }}
      >
        <span aria-hidden="true">🕒</span>{" "}
        {formatEventTime(event.start_time, event.end_time)}
      </p>
      {event.location && (
        <p
          style={{
            margin: 0,
            fontSize: "15px",
            color: "rgba(255,255,255,.85)",
          }}
        >
          <span aria-hidden="true">📍</span> {event.location}
        </p>
      )}
    </div>
  );
}

const pillChoiceStyle = (selected) => ({
  flex: 1,
  height: "52px",
  borderRadius: "999px",
  border: `1.5px solid ${selected ? "#fff" : "rgba(255,255,255,.35)"}`,
  background: selected ? "#fff" : "transparent",
  color: selected ? "var(--shpe-navy)" : "#fff",
  fontSize: "16px",
  fontWeight: 700,
  fontFamily: "inherit",
  cursor: "pointer",
});

/** Starts with neither button selected: answers can't be changed after check-in. */
function YesNoQuestion({ question, value, onChange }) {
  return (
    <fieldset style={{ margin: 0, padding: 0, border: "none", minWidth: 0 }}>
      <legend
        style={{
          padding: 0,
          marginBottom: "12px",
          fontSize: "18px",
          fontWeight: 700,
          lineHeight: 1.3,
        }}
      >
        {question}
      </legend>
      <div style={{ display: "flex", gap: "12px" }}>
        {[true, false].map((choice) => (
          <button
            key={String(choice)}
            type="button"
            aria-pressed={value === choice}
            onClick={() => onChange(choice)}
            style={pillChoiceStyle(value === choice)}
          >
            {choice ? "Yes" : "No"}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function SignInScreen({ preview, onSignIn }) {
  return (
    <AttendanceShell>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          gap: "22px",
        }}
      >
        <Reveal>
          <img
            src={shpeMark}
            alt=""
            width={56}
            height={56}
            style={{ marginBottom: "6px" }}
          />
        </Reveal>
        <Reveal
          delay={0.08}
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            maxWidth: "320px",
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: "30px",
              fontWeight: 700,
              lineHeight: 1.15,
              letterSpacing: "-.01em",
            }}
          >
            Sign in to check in.
          </h2>
          <p
            style={{
              margin: 0,
              fontSize: "17px",
              lineHeight: 1.5,
              color: "rgba(255,255,255,.82)",
            }}
          >
            Sign in to record your attendance at{" "}
            <strong style={{ color: "#fff" }}>{preview?.title}</strong>.
          </p>
        </Reveal>
        <Reveal delay={0.16} style={{ width: "100%", maxWidth: "320px" }}>
          <PrimaryCta onClick={onSignIn}>Sign in</PrimaryCta>
        </Reveal>
        {/* Sign-up can't hand the member back here (email verification
            often opens in a different browser), so say so up front. */}
        <Reveal delay={0.24} style={{ maxWidth: "320px" }}>
          <p
            style={{
              margin: 0,
              fontSize: "15px",
              lineHeight: 1.5,
              color: "rgba(255,255,255,.8)",
            }}
          >
            New to SHPE UH?{" "}
            <Link
              to="/signup"
              style={{
                color: "#fff",
                fontWeight: 700,
                textDecoration: "underline",
                textUnderlineOffset: "3px",
              }}
            >
              Create an account
            </Link>
            , then scan this code again to get your points.
          </p>
        </Reveal>
      </div>
    </AttendanceShell>
  );
}

/** Confirm a scan. A GM sign-in also asks the shirt and new-member questions. */
export function ConfirmAttendanceScreen({ preview, user, onConfirm }) {
  const [woreShirt, setWoreShirt] = useState(null);
  const [broughtNewMember, setBroughtNewMember] = useState(null);
  const [newMemberName, setNewMemberName] = useState("");
  const isSignOut = preview.action === "sign_out";
  // The server sets asks_shirt only for a GM sign-in, where both questions apply.
  const isGmSignIn = preview.asks_shirt;
  const name = newMemberName.trim();
  const ready =
    !isGmSignIn ||
    (woreShirt !== null &&
      (broughtNewMember === false || (broughtNewMember && name !== "")));

  function handleSubmit(event) {
    event.preventDefault();
    onConfirm(
      isGmSignIn
        ? {
            woreShirt,
            broughtNewMember,
            newMemberName: broughtNewMember ? name : null,
          }
        : {},
    );
  }

  return (
    <AttendanceShell>
      <form
        onSubmit={handleSubmit}
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: "22px",
          paddingTop: "26px",
        }}
      >
        <Reveal>
          <EventSummaryCard event={preview} />
        </Reveal>
        {user && (
          <Reveal delay={0.08}>
            <p
              style={{
                margin: 0,
                fontSize: "15px",
                color: "rgba(255,255,255,.75)",
              }}
            >
              Signed in as{" "}
              <strong style={{ color: "#fff" }}>
                {user.first_name} {user.last_name}
              </strong>
            </p>
          </Reveal>
        )}
        {isGmSignIn && (
          <Reveal
            delay={0.11}
            style={{ display: "flex", flexDirection: "column", gap: "22px" }}
          >
            <YesNoQuestion
              question="Are you wearing your SHPE shirt?"
              value={woreShirt}
              onChange={setWoreShirt}
            />
            <YesNoQuestion
              question="Did you bring a new member?"
              value={broughtNewMember}
              onChange={setBroughtNewMember}
            />
            {broughtNewMember && (
              <div>
                <label
                  htmlFor="new-member-name"
                  style={{
                    display: "block",
                    marginBottom: "8px",
                    fontSize: "15px",
                    fontWeight: 600,
                  }}
                >
                  New member's name (required)
                </label>
                <input
                  id="new-member-name"
                  className="attendInput"
                  autoComplete="off"
                  autoFocus
                  required
                  maxLength={100}
                  value={newMemberName}
                  onChange={(event) => setNewMemberName(event.target.value)}
                />
              </div>
            )}
          </Reveal>
        )}
        <Reveal delay={0.14}>
          {!ready && (
            <p
              id="check-in-hint"
              style={{
                margin: "0 0 10px",
                textAlign: "center",
                fontSize: "15px",
                color: "rgba(255,255,255,.85)",
              }}
            >
              {woreShirt === null || broughtNewMember === null
                ? "Answer both questions to check in."
                : "Enter the new member's name to check in."}
            </p>
          )}
          <PrimaryCta
            type="submit"
            disabled={!ready}
            aria-describedby={ready ? undefined : "check-in-hint"}
          >
            {isSignOut ? "Confirm sign-out" : "Confirm check-in"}
          </PrimaryCta>
        </Reveal>
      </form>
    </AttendanceShell>
  );
}

export function AttendanceSuccessScreen({ result, user }) {
  const isSignOut = result?.action === "sign_out";
  return (
    <AttendanceShell flat>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          gap: "22px",
        }}
      >
        <Reveal>
          <CheckInSuccess />
        </Reveal>
        <Reveal
          delay={0.15}
          style={{ display: "flex", flexDirection: "column", gap: "6px" }}
        >
          <h2 style={{ margin: 0, fontSize: "26px", fontWeight: 700 }}>
            {isSignOut ? "Signed out!" : "You're checked in!"}
          </h2>
          {result?.points_awarded > 0 && (
            <p
              style={{
                margin: 0,
                fontSize: "17px",
                fontWeight: 600,
                color: "rgba(255,255,255,.85)",
              }}
            >
              +{result.points_awarded} points earned
            </p>
          )}
        </Reveal>
        <Reveal
          delay={0.3}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "4px",
          }}
        >
          <span style={{ fontSize: "44px", fontWeight: 800, lineHeight: 1 }}>
            {result?.total_points ?? 0}
          </span>
          <span
            style={{
              fontSize: "11px",
              fontWeight: 700,
              letterSpacing: ".1em",
              textTransform: "uppercase",
              color: "rgba(255,255,255,.65)",
            }}
          >
            SHPE Points
          </span>
        </Reveal>
        {isSignOut ? (
          <Reveal delay={0.4}>
            <p
              style={{
                margin: 0,
                fontSize: "16px",
                color: "rgba(255,255,255,.85)",
                maxWidth: "300px",
              }}
            >
              Gracias for coming out, {user?.first_name}. See you at the next
              one.
            </p>
          </Reveal>
        ) : result?.has_sign_out ? (
          <Reveal delay={0.4} style={{ width: "100%", maxWidth: "320px" }}>
            <div
              style={{
                background: "rgba(255,255,255,.12)",
                borderRadius: "14px",
                padding: "16px 18px",
                fontSize: "14px",
                lineHeight: 1.45,
                color: "rgba(255,255,255,.85)",
              }}
            >
              Don't forget to scan the sign-out code before you leave.
            </div>
          </Reveal>
        ) : null}
      </div>
    </AttendanceShell>
  );
}

export function AttendanceErrorScreen({ title, body, onRetry }) {
  return (
    <AttendanceShell flat>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          gap: "22px",
        }}
      >
        <Reveal>
          <div
            style={{
              width: "120px",
              height: "120px",
              borderRadius: "999px",
              background: "#fff",
              display: "grid",
              placeItems: "center",
              fontSize: "62px",
              fontWeight: 800,
              color: "var(--shpe-red)",
            }}
          >
            !
          </div>
        </Reveal>
        <Reveal
          delay={0.1}
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            maxWidth: "320px",
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: "26px",
              fontWeight: 700,
              lineHeight: 1.2,
              letterSpacing: "-.01em",
            }}
          >
            {title}
          </h2>
          <p
            style={{
              margin: 0,
              fontSize: "16px",
              lineHeight: 1.45,
              color: "rgba(255,255,255,.75)",
            }}
          >
            {body}
          </p>
        </Reveal>
        {onRetry && (
          <Reveal delay={0.18} style={{ width: "100%", maxWidth: "320px" }}>
            <PrimaryCta onClick={onRetry}>Retry</PrimaryCta>
          </Reveal>
        )}
      </div>
    </AttendanceShell>
  );
}
