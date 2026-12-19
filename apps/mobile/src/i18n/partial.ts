import type { Messages } from './en';

type DeepPartial<T> = { [K in keyof T]?: T[K] extends string ? string : DeepPartial<T[K]> };
/** A language pack that covers part of the app; the rest falls back to Hindi, then English (A37b). */
export type PartialMessages = DeepPartial<Messages>;
