/* eslint-disable no-unused-vars */
import { motion, useReducedMotion } from "framer-motion";

// Success mark for the mobile check-in flow (design handoff §2 —
// okCircle / okCheck / softPulse keyframes), reimplemented in Framer Motion
// to match the site's existing reveal conventions instead of the raw CSS
// @keyframes the design board used.
//
// The circle animates in once and STAYS. The handoff's okCircle ran
// in → hold → out over 1.6s because the design board looped it as a demo;
// shipped as-is, the check vanished before the member looked at their phone.
// Only the soft halo loops.
const EASE = [0.22, 1, 0.36, 1];

export default function CheckInSuccess({ size = 120 }) {
  // Reduced motion: no scaling or looping halo, but the circle still fades
  // in and the check still appears — the confirmation itself must survive.
  const reduce = useReducedMotion();

  return (
    <div style={{ position: "relative", width: size, height: size, display: "grid", placeItems: "center" }}>
      {/* softPulse: ambient halo, alternating scale/opacity, loops forever */}
      <motion.div
        aria-hidden="true"
        style={{ position: "absolute", inset: -18, borderRadius: "999px", background: "rgba(255,255,255,.15)" }}
        initial={{ opacity: 0 }}
        animate={reduce ? { opacity: 0.6 } : { scale: [0.9, 1.06], opacity: [0.35, 1] }}
        transition={
          reduce
            ? { duration: 0.3 }
            : { duration: 1.6, repeat: Infinity, repeatType: "reverse", ease: EASE }
        }
      />
      {/* okCircle: scale/opacity in, then holds */}
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 120 120"
        role="img"
        aria-label="Checked in"
        style={{ position: "relative" }}
        initial={reduce ? { opacity: 0 } : { scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: reduce ? 0.2 : 0.25, ease: EASE }}
      >
        <circle cx="60" cy="60" r="56" fill="#fff" />
        {/* okCheck: stroke draw just after the circle lands; framer's
            pathLength is the direct equivalent of stroke-dashoffset */}
        <motion.path
          d="M35 62 L52 79 L87 41"
          fill="none"
          stroke="var(--shpe-navy)"
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: reduce ? 1 : 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.35, delay: 0.19, ease: EASE }}
        />
      </motion.svg>
    </div>
  );
}
