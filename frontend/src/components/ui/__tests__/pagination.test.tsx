// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { ApiError } from "@/lib/api/errors";

import {
  createPager,
  LoadMore,
  useCursorPagination,
  type FetchPage,
  type Page,
} from "../pagination";

afterEach(cleanup);

interface Item {
  id: string;
}

/** A fake list API: pages of 2, `next_cursor` = index of the next item, `null` at the end. */
function fakeList(ids: string[]): {
  fetchPage: ReturnType<typeof vi.fn<FetchPage<Item>>>;
  calls: (string | null)[];
} {
  const calls: (string | null)[] = [];
  const fetchPage = vi.fn<FetchPage<Item>>(async (cursor) => {
    calls.push(cursor);
    const start = cursor === null ? 0 : Number(cursor);
    const items = ids.slice(start, start + 2).map((id) => ({ id }));
    const next = start + 2 < ids.length ? String(start + 2) : null;
    return { items, next_cursor: next } satisfies Page<Item>;
  });
  return { fetchPage, calls };
}

describe("createPager", () => {
  it("loads the first page, appends the next ones and stops at next_cursor = null", async () => {
    const { fetchPage, calls } = fakeList(["a", "b", "c", "d", "e"]);
    const pager = createPager(fetchPage);
    expect(pager.getSnapshot().status).toBe("idle");

    await pager.ensure();
    expect(pager.getSnapshot()).toMatchObject({ status: "ready", cursor: "2", hasMore: true });
    expect(pager.getSnapshot().items.map((i) => i.id)).toEqual(["a", "b"]);

    await pager.loadMore();
    await pager.loadMore();
    expect(pager.getSnapshot().items.map((i) => i.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(pager.getSnapshot()).toMatchObject({ cursor: null, hasMore: false, loadingMore: false });
    expect(calls).toEqual([null, "2", "4"]);

    // At the end, loadMore is a no-op.
    await pager.loadMore();
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });

  it("passes the cursor back and an AbortSignal, and drops duplicate ids", async () => {
    const fetchPage = vi.fn<FetchPage<Item>>(async (cursor, signal) => {
      expect(signal).toBeInstanceOf(AbortSignal);
      return cursor === null
        ? { items: [{ id: "a" }, { id: "b" }], next_cursor: "c1" }
        : { items: [{ id: "b" }, { id: "c" }], next_cursor: null };
    });
    const pager = createPager(fetchPage);
    await pager.ensure();
    await pager.loadMore();
    expect(fetchPage.mock.calls[1][0]).toBe("c1");
    expect(pager.getSnapshot().items.map((i) => i.id)).toEqual(["a", "b", "c"]);
  });

  it("reloads from the first page on 422 invalid_cursor while loading more (api map 2.3)", async () => {
    let hit = 0;
    const fetchPage = vi.fn<FetchPage<Item>>(async (cursor) => {
      hit += 1;
      if (cursor !== null) {
        throw new ApiError({ status: 422, code: "invalid_cursor", message: "stale" });
      }
      return hit === 1
        ? { items: [{ id: "old1" }], next_cursor: "stale" }
        : { items: [{ id: "new1" }, { id: "new2" }], next_cursor: null };
    });
    const pager = createPager(fetchPage);
    await pager.ensure();
    await pager.loadMore();
    await waitFor(() =>
      expect(pager.getSnapshot().items.map((i) => i.id)).toEqual(["new1", "new2"]),
    );
    expect(pager.getSnapshot()).toMatchObject({ status: "ready", error: null, hasMore: false });
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });

  it("keeps the items and exposes the error when a later page fails for another reason", async () => {
    const fetchPage = vi.fn<FetchPage<Item>>(async (cursor) => {
      if (cursor !== null)
        throw new ApiError({ status: 429, code: "rate_limited", message: "slow down" });
      return { items: [{ id: "a" }], next_cursor: "1" };
    });
    const pager = createPager(fetchPage);
    await pager.ensure();
    await pager.loadMore();
    const state = pager.getSnapshot();
    expect(state.status).toBe("ready");
    expect(state.items).toHaveLength(1);
    expect(state.error?.code).toBe("rate_limited");
    expect(state.hasMore).toBe(true);
  });

  it("marks the first page as error, and reload() starts again", async () => {
    let fail = true;
    const fetchPage = vi.fn<FetchPage<Item>>(async () => {
      if (fail) throw new TypeError("fetch failed");
      return { items: [{ id: "a" }], next_cursor: null };
    });
    const pager = createPager(fetchPage);
    await pager.ensure();
    expect(pager.getSnapshot().status).toBe("error");
    expect(pager.getSnapshot().error?.code).toBe("network_error");
    fail = false;
    await pager.reload();
    expect(pager.getSnapshot()).toMatchObject({ status: "ready", error: null });
  });

  it("ignores a stale response after a reset / reload (generation guard)", async () => {
    let release: () => void = () => {};
    const slow = new Promise<Page<Item>>((resolve) => {
      release = () => resolve({ items: [{ id: "stale" }], next_cursor: null });
    });
    const fetchPage = vi.fn<FetchPage<Item>>(async (cursor) =>
      cursor === "slow" ? slow : { items: [{ id: "fresh" }], next_cursor: "slow" },
    );
    const pager = createPager(fetchPage);
    await pager.ensure();
    const more = pager.loadMore(); // in flight
    await pager.reload(); // supersedes it
    release();
    await more;
    expect(pager.getSnapshot().items.map((i) => i.id)).toEqual(["fresh"]);
  });
});

describe("useCursorPagination", () => {
  it("loads on mount, exposes loading / hasMore / loadMore, and restarts when the key changes", async () => {
    const { fetchPage } = fakeList(["a", "b", "c"]);
    const { result, rerender } = renderHook(({ key }) => useCursorPagination(fetchPage, { key }), {
      initialProps: { key: "open" },
    });
    expect(result.current.loading || result.current.status === "idle").toBe(true);
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.items).toHaveLength(2);
    expect(result.current.hasMore).toBe(true);
    expect(result.current.key).toBe("open");

    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.items).toHaveLength(3);
    expect(result.current.hasMore).toBe(false);

    rerender({ key: "closed" });
    await waitFor(() => expect(result.current.key).toBe("closed"));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.items).toHaveLength(2);
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });

  it("does not fetch while disabled", async () => {
    const { fetchPage } = fakeList(["a"]);
    const { result } = renderHook(() => useCursorPagination(fetchPage, { enabled: false }));
    await new Promise((r) => setTimeout(r, 10));
    expect(fetchPage).not.toHaveBeenCalled();
    expect(result.current.status).toBe("idle");
  });
});

describe("LoadMore", () => {
  function Harness({ ids }: { ids: string[] }) {
    const { fetchPage } = fakeList(ids);
    const pagination = useCursorPagination(fetchPage);
    return (
      <div>
        <ul>
          {pagination.items.map((item) => (
            <li key={item.id}>{item.id}</li>
          ))}
        </ul>
        <LoadMore
          pagination={pagination}
          label="Charger plus"
          loadingLabel="Chargement…"
          endLabel="Fin de la liste"
          errorLabel="Erreur"
          retryLabel="Réessayer"
        />
      </div>
    );
  }

  it("shows the button while there is more, loads on click, then the end line", async () => {
    render(<Harness ids={["a", "b", "c"]} />);
    const button = await screen.findByRole("button", { name: "Charger plus" });
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(button);
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(3));
    expect(screen.queryByRole("button", { name: "Charger plus" })).toBeNull();
    expect(screen.getByText("Fin de la liste")).toBeInTheDocument();
  });

  it("renders nothing but the end line for a list that fits in one page", async () => {
    render(<Harness ids={["only"]} />);
    await screen.findByText("Fin de la liste");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows the error text and a retry button after a failed page", async () => {
    let fail = false;
    const fetchPage = vi.fn<FetchPage<Item>>(async (cursor) => {
      if (cursor !== null && fail)
        throw new ApiError({ status: 500, code: "internal_error", message: "x" });
      return cursor === null
        ? { items: [{ id: "a" }], next_cursor: "1" }
        : { items: [{ id: "b" }], next_cursor: null };
    });
    function Failing() {
      const pagination = useCursorPagination(fetchPage);
      return (
        <LoadMore
          pagination={pagination}
          label="Plus"
          errorLabel="Ça a raté"
          retryLabel="Réessayer"
        />
      );
    }
    render(<Failing />);
    const button = await screen.findByRole("button", { name: "Plus" });
    fail = true;
    fireEvent.click(button);
    await screen.findByRole("alert");
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(screen.queryByRole("button")).toBeNull();
  });
});
