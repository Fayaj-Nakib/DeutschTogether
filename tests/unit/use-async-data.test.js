// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { useAsyncData } from "@/hooks/use-async-data";

// Regression tests for the beta-readiness audit's fix to a recurring bug:
// query helpers used to swallow Supabase errors (`const { data } = await
// supabase...; return data ?? []`), so a real failed request looked
// identical to a genuinely empty result and pages were stuck on an
// infinite loading skeleton. useAsyncData is the shared mechanism every
// page now uses instead -- these tests pin down that it actually
// distinguishes "failed" from "empty", and that retry/reload works.

describe("useAsyncData", () => {
  it("resolves data on success, leaving error null", async () => {
    const loader = vi.fn().mockResolvedValue(["a", "b"]);
    const { result } = renderHook(() => useAsyncData(loader, []));

    expect(result.current.data).toBeUndefined();

    await waitFor(() => expect(result.current.data).toEqual(["a", "b"]));
    expect(result.current.error).toBeNull();
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("an empty successful result is not mistaken for an error", async () => {
    const loader = vi.fn().mockResolvedValue([]);
    const { result } = renderHook(() => useAsyncData(loader, []));

    await waitFor(() => expect(result.current.data).toEqual([]));
    expect(result.current.error).toBeNull();
  });

  it("surfaces a thrown error's message instead of leaving data undefined forever", async () => {
    const loader = vi.fn().mockRejectedValue(new Error("connection refused"));
    const { result } = renderHook(() => useAsyncData(loader, []));

    await waitFor(() => expect(result.current.error).toBe("connection refused"));
    expect(result.current.data).toBeUndefined();
  });

  it("falls back to a generic message when the rejection has none", async () => {
    const loader = vi.fn().mockRejectedValue({});
    const { result } = renderHook(() => useAsyncData(loader, []));

    await waitFor(() => expect(result.current.error).toBe("Something went wrong. Please try again."));
  });

  it("reload() re-invokes the loader and can recover from a prior error", async () => {
    const loader = vi.fn().mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce(["recovered"]);
    const { result } = renderHook(() => useAsyncData(loader, []));

    await waitFor(() => expect(result.current.error).toBe("timeout"));

    act(() => result.current.reload());

    await waitFor(() => expect(result.current.data).toEqual(["recovered"]));
    expect(result.current.error).toBeNull();
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("re-runs the loader when a dependency changes", async () => {
    const loader = vi.fn().mockResolvedValue("ok");
    const { rerender } = renderHook(({ id }) => useAsyncData(loader, [id]), { initialProps: { id: 1 } });

    await waitFor(() => expect(loader).toHaveBeenCalledTimes(1));

    rerender({ id: 2 });

    await waitFor(() => expect(loader).toHaveBeenCalledTimes(2));
  });

  it("setData allows an optimistic local update without a refetch", async () => {
    const loader = vi.fn().mockResolvedValue([{ id: 1 }, { id: 2 }]);
    const { result } = renderHook(() => useAsyncData(loader, []));

    await waitFor(() => expect(result.current.data).toHaveLength(2));

    act(() => result.current.setData((rows) => rows.slice(1)));

    expect(result.current.data).toEqual([{ id: 2 }]);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("ignores a stale response if the component unmounts before it resolves", async () => {
    let resolveLoader;
    const loader = vi.fn(() => new Promise((resolve) => { resolveLoader = resolve; }));
    const { result, unmount } = renderHook(() => useAsyncData(loader, []));

    unmount();
    resolveLoader(["too-late"]);

    // No assertion fails from an act() warning about a state update after
    // unmount -- the hook's `active` guard is what prevents that.
    await new Promise((r) => setTimeout(r, 10));
    expect(result.current.data).toBeUndefined();
  });
});
