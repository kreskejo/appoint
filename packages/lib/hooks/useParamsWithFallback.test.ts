import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useParamsWithFallback } from "./useParamsWithFallback";

// vi.mock is hoisted above the tests, so the modules are mocked once and each test sets what they return.
const { useParams, useRouter } = vi.hoisted(() => ({ useParams: vi.fn(), useRouter: vi.fn() }));

vi.mock("next/navigation", () => ({ useParams }));
vi.mock("next/compat/router", () => ({ useRouter }));

describe("useParamsWithFallback hook", () => {
  beforeEach(() => {
    useParams.mockReset();
    useRouter.mockReset();
  });

  it("should return router.query when param is null", () => {
    useParams.mockReturnValue(null);
    useRouter.mockReturnValue({ query: { id: 1 } });

    const { result } = renderHook(() => useParamsWithFallback());

    expect(result.current).toEqual({ id: 1 });
  });

  it("should return router.query when param is undefined", () => {
    useParams.mockReturnValue(undefined);
    useRouter.mockReturnValue({ query: { id: 1 } });

    const { result } = renderHook(() => useParamsWithFallback());

    expect(result.current).toEqual({ id: 1 });
  });

  it("should return useParams() if it exists and there is no router", () => {
    useParams.mockReturnValue({ id: 1 });
    useRouter.mockReturnValue(null);

    const { result } = renderHook(() => useParamsWithFallback());

    expect(result.current).toEqual({ id: 1 });
  });

  it("should prefer useParams() over router.query", () => {
    useParams.mockReturnValue({ id: 1 });
    useRouter.mockReturnValue({ query: { id: 2 } });

    const { result } = renderHook(() => useParamsWithFallback());

    expect(result.current).toEqual({ id: 1 });
  });
});
