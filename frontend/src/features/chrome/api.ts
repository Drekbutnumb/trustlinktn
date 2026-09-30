/**
 * The chrome's only API call: sign out (`POST /auth/logout`, api map 2.1). The helper
 * always clears the local session, even when the server call fails. Re-exported here so
 * the feature's components and tests depend on one module.
 */
export { logout } from "@/lib/api";
