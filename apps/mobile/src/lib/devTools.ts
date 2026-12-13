/**
 * U1: developer screens (`app/dev/*`) exist only in development builds, or when a build sets
 * EXPO_PUBLIC_DEV_TOOLS=1 on purpose. Release builds set neither, so no entry or deep link opens them.
 */
export function devToolsOn(dev: boolean = __DEV__, flag: string | undefined = process.env.EXPO_PUBLIC_DEV_TOOLS): boolean {
  return dev || flag === '1';
}
