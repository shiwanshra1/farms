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
