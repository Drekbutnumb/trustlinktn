/* global jest */
// A phone has no browser tabs to keep in step: without this, the auth store's BroadcastChannel
// (shared with the website, src/lib/auth/session.ts) stays open and a single test file never exits.
delete globalThis.BroadcastChannel;

// The motion (src/components/ui/motion.ts): Reanimated runs in the tests on the JS thread, its
// worklets through their official Jest mock (react-native-worklets' testing guide); the gesture
// handler's own mocks come from its jestSetup (package.json "setupFiles"). Animations then run
// on the timers: real ones, or `jest.advanceTimersByTime` under fake timers.
jest.mock("react-native-worklets", () => require("react-native-worklets/src/mock"));
