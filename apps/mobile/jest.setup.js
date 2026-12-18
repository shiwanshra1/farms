/* global jest */
// Native modules the components use, replaced for Node.
jest.mock('@react-native-community/netinfo', () => jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-speech', () => ({ speak: jest.fn(), stop: jest.fn(() => Promise.resolve()), getAvailableVoicesAsync: jest.fn(() => Promise.resolve([])) }));
jest.mock('@react-native-async-storage/async-storage', () => jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'));
// Firebase and Google sign-in are native; screen tests replace the app's own API module instead.
jest.mock('@react-native-firebase/app', () => ({ getApp: jest.fn() }));
jest.mock('@react-native-firebase/auth', () => ({
  getAuth: jest.fn(),
  connectAuthEmulator: jest.fn(),
  onAuthStateChanged: jest.fn(() => () => undefined),
}));
jest.mock('@react-native-firebase/firestore', () => ({}));
// B8 push: no native FCM under Jest.
jest.mock('@react-native-firebase/messaging', () => ({
  getMessaging: jest.fn(),
  getToken: jest.fn(() => Promise.resolve('test-token')),
  onTokenRefresh: jest.fn(() => () => undefined),
  onMessage: jest.fn(() => () => undefined),
  onNotificationOpenedApp: jest.fn(() => () => undefined),
  getInitialNotification: jest.fn(() => Promise.resolve(null)),
}));
jest.mock('@react-native-google-signin/google-signin', () => ({}));

// Reanimated 4 + Worklets and Gesture Handler: their official Jest mocks (no native runtime in Jest).
jest.mock('react-native-worklets', () => jest.requireActual('react-native-worklets/lib/module/mock'));
jest.mock('react-native-reanimated', () => {
  // Reanimated's own mock boots its native CSS layer, which Jest lacks. This one renders plain views
  // and jumps every animation to its end value: enough for behaviour tests.
  const RN = jest.requireActual('react-native');
  const React = jest.requireActual('react');
  const chain = () => new Proxy(function () {}, { get: (_t, k) => (k === 'build' ? () => () => ({ initialValues: {}, animations: {} }) : chain), apply: () => chain() });
  const strip = (Comp) =>
    React.forwardRef(({ entering: _e, exiting: _x, layout: _l, animatedProps, ...p }, ref) => React.createElement(Comp, { ...p, ...(animatedProps || {}), ref }));
  const Animated = { View: strip(RN.View), Text: strip(RN.Text), ScrollView: strip(RN.ScrollView), Image: strip(RN.Image), createAnimatedComponent: strip };
  const end = (v, _c, cb) => {
    if (typeof _c === 'function') _c(true);
    if (typeof cb === 'function') cb(true);
    return v;
  };
  return {
    __esModule: true,
    default: Animated,
    ...Animated,
    useSharedValue: (v) => React.useRef({ value: v }).current,
    useAnimatedStyle: (f) => f(),
    useAnimatedProps: (f) => f(),
    useAnimatedRef: () => React.useRef(null),
    useAnimatedScrollHandler: () => () => undefined,
    useEvent: () => () => undefined,
    useHandler: () => ({ context: {}, doDependenciesDiffer: false, useWeb: false }),
    isSharedValue: (v) => !!v && typeof v === 'object' && 'value' in v,
    useDerivedValue: (f) => ({ value: f() }),
    withSpring: end,
    withTiming: end,
    withDelay: (_d, v) => v,
    withSequence: (...v) => v[v.length - 1],
    withRepeat: (v) => v,
    cancelAnimation: () => undefined,
    interpolate: (x, i, o) => o[0] + ((o[o.length - 1] - o[0]) * (x - i[0])) / (i[i.length - 1] - i[0] || 1),
    interpolateColor: (_x, _i, o) => o[0],
    Easing: new Proxy({}, { get: () => () => (t) => t }),
    FadeIn: chain(), FadeOut: chain(), SlideInDown: chain(), SlideOutDown: chain(), ZoomIn: chain(), ZoomOut: chain(),
  };
});
jest.requireActual('react-native-gesture-handler/jestSetup');
// Screens are rendered without the app root in tests; a detector just renders its child there.
jest.mock('react-native-gesture-handler', () => {
  const actual = jest.requireActual('react-native-gesture-handler');
  const Passthrough = ({ children }) => children;
  return new Proxy(actual, { get: (target, key) => (key === 'GestureDetector' ? Passthrough : target[key]) });
});

// Home-screen widget: no native module in Jest; drawing requests resolve and do nothing.
jest.mock('react-native-android-widget', () => {
  const React = jest.requireActual('react');
  const box = (name) => (props) => React.createElement(name, props, props.children);
  return {
    requestWidgetUpdate: jest.fn(async () => undefined),
    registerWidgetTaskHandler: jest.fn(),
    FlexWidget: box('FlexWidget'),
    OverlapWidget: box('OverlapWidget'),
    SvgWidget: box('SvgWidget'),
    TextWidget: box('TextWidget'),
  };
});
