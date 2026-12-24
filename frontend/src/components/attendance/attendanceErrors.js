import { formatClock, formatDuration } from "../../utils/events";

export const ATTENDANCE_ERRORS = {
  alreadyCheckedIn: {
    title: "You're already checked in",
    body: (context) =>
      context.signedInAt
        ? `Checked in at ${formatClock(context.signedInAt)}. Your credit is already recorded — no need to scan again.`
        : "Your credit is already recorded — no need to scan again.",
  },
  alreadySignedOut: {
    title: "You're already signed out",
    body: (context) => {
      const duration = formatDuration(context.signedInAt, context.signedOutAt);
      return duration
        ? `You attended for ${duration}. Your points are recorded.`
        : "Your sign-out is already recorded. Your points are recorded.";
    },
  },
  invalidCode: {
    title: "This code isn't valid",
    body: () =>
      "Scan the QR code on the slide again, and make sure it's for today's event.",
  },
  notStarted: {
    title: "Check-in hasn't opened yet",
    body: (context) =>
      context.startTime
        ? `Check-in opens closer to ${formatClock(context.startTime)}. Come back then.`
        : "Come back closer to the event start time.",
  },
  ended: {
    title: "This code has expired",
    body: () =>
      "Codes stop working at midnight on the day of the event, so check-in for this event is closed.",
  },
  network: {
    title: "Something went wrong",
    body: () =>
      "Check your connection and retry. The code works until midnight, so you can also try again later tonight.",
  },
};
