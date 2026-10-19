import { reportClientError } from "@/lib/api/client-errors";

import {
  installGlobalErrorReports,
  notePath,
  reportAppError,
  resetGlobalErrorReports,
  type ErrorUtilsLike,
} from "../report-error";

jest.mock("expo-router", () => ({ usePathname: () => "/" }));
jest.mock("@/lib/api/client-errors", () => ({ reportClientError: jest.fn(async () => true) }));

const reported = reportClientError as jest.MockedFunction<typeof reportClientError>;

function fakeUtils() {
  let handler: (error: unknown, isFatal?: boolean) => void = () => {};
  const previous = jest.fn();
  handler = previous;
  const utils: ErrorUtilsLike = {
    getGlobalHandler: () => handler,
    setGlobalHandler: (next) => {
      handler = next;
    },
  };
  return { utils, previous, fire: (e: unknown) => handler(e, true) };
}

afterEach(() => {
  resetGlobalErrorReports();
  reported.mockClear();
});

describe("app error reports", () => {
  it("reports an unhandled error with the route template, then calls React Native's handler", () => {
    const { utils, previous, fire } = fakeUtils();
    expect(installGlobalErrorReports(utils)).toBe(true);
    expect(installGlobalErrorReports(utils)).toBe(false);
    notePath("/stores/chic-store-demo");
    const error = new Error("boom");
    fire(error);
    expect(reported).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "app",
        context: "app_global",
        error,
        pathname: "/stores/chic-store-demo",
      }),
    );
    expect(previous).toHaveBeenCalledWith(error, true);
  });

  it("reports what a screen's error boundary caught", () => {
    reportAppError("app_boundary", new Error("screen"));
    expect(reported).toHaveBeenCalledWith(
      expect.objectContaining({ source: "app", context: "app_boundary" }),
    );
  });

  it("does nothing without ErrorUtils", () => {
    expect(installGlobalErrorReports(null)).toBe(false);
  });
});
