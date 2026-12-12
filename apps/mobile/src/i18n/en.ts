/** App strings (English). A3 registers these as the `mobile` i18next namespace. */
export const en = {
  dev: {
    title: 'Anvaddya Farms',
    subtitle: 'Developer build',
    firestore: 'Firestore',
    emulator: 'Emulator at {{host}}',
    production: 'Live Firebase project',
    check: 'Check connection',
    checking: 'Checking…',
    connected: 'Connected ({{ms}} ms)',
    failed: 'Not connected: {{error}}',
    hindiSample: 'हिन्दी: नमस्ते किसान',
  },
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
export type Messages = Widen<typeof en>;
