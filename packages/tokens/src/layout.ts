/** 4-point spacing scale (px / dp). */
export const space = {
  0: 0,
  0.5: 2,
  1: 4,
  1.5: 6,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  14: 56,
  16: 64,
  20: 80,
} as const;

export const radius = {
  none: 0,
  sm: 8,
  md: 12,
  lg: 16,
  card: 20,
  xl: 24,
  pill: 999,
} as const;

/** Minimum touch target for farmers' phones. */
export const tapTarget = 56;

export const elevation = {
  card: {
    shadowColor: '#2A211A',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  raised: {
    shadowColor: '#2A211A',
    shadowOpacity: 0.1,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
} as const;

export const cssShadow = {
  card: '0 4px 12px rgba(42, 33, 26, 0.06)',
  raised: '0 8px 20px rgba(42, 33, 26, 0.10)',
} as const;

/** Subtle motion that never slows a cheap phone. */
export const motion = {
  fast: 120,
  base: 200,
  slow: 320,
  plantGrow: 900,
  easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
} as const;

/**
 * Physical motion (Apple-style): springs, not fixed curves, so every animation can be interrupted
 * mid-way and settles naturally. Values are Reanimated `withSpring` configs.
 */
export const springs = {
  /** Button press: sinks to `pressScale`, springs back. */
  press: { damping: 18, stiffness: 420, mass: 0.6 },
  /** Switch thumbs, tab squish, heart pop: a small overshoot. */
  bounce: { damping: 11, stiffness: 260, mass: 0.7 },
  /** Sheets and slide-to-confirm thumbs. */
  sheet: { damping: 22, stiffness: 240, mass: 0.9 },
  /** Rolling digits. */
  digit: { damping: 16, stiffness: 180, mass: 0.8 },
} as const;

export const feel = {
  /** Pressed buttons and tiles scale to this. */
  pressScale: 0.95,
  /** Selected tab icon squish. */
  tabSquish: 0.86,
  /** Pull to refresh: the list follows the finger at this ratio. */
  pullResistance: 0.35,
  /** Pull distance (dp of list travel) that triggers a refresh. */
  pullTrigger: 64,
  /** Hold to confirm duration (ms). */
  holdMs: 1500,
  /** "Copied" label duration (ms). */
  copiedMs: 1000,
  /** Undo toast duration (ms). */
  toastMs: 4000,
  /** Sheet closes when dragged past this share of its height or flicked faster than `flickVelocity`. */
  sheetDismiss: 0.3,
  flickVelocity: 900,
} as const;
