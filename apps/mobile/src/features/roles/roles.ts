import type { SignUpAs } from '@anvaddya/shared';
import type { MyRole } from '@/features/onboarding/storage';

/** The three roles one person can hold, in the order the app shows them (founder, 19 Dec). */
export const ROLE_CHOICES: {
  as: SignUpAs;
  role: MyRole;
  icon: 'sprout' | 'basket-outline' | 'account-hard-hat';
}[] = [
  { as: 'farmer', role: 'farmer', icon: 'sprout' },
  { as: 'buyer', role: 'buyer', icon: 'basket-outline' },
  { as: 'worker', role: 'partner', icon: 'account-hard-hat' },
];

/** The first chosen role in show order is the one used first. */
export function firstActive(picked: readonly SignUpAs[]): SignUpAs | null {
  return ROLE_CHOICES.find((c) => picked.includes(c.as))?.as ?? null;
}

/** Toggles one choice in a multi-pick list. */
export const toggle = (picked: readonly SignUpAs[], as: SignUpAs): SignUpAs[] =>
  picked.includes(as) ? picked.filter((p) => p !== as) : [...picked, as];
