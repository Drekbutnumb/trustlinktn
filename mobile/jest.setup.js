// A phone has no browser tabs to keep in step: without this, the auth store's BroadcastChannel
// (shared with the website, src/lib/auth/session.ts) stays open and a single test file never exits.
delete globalThis.BroadcastChannel;
