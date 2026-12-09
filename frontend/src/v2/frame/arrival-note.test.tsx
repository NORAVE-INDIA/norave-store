import { act, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { readArrival } from "@/lib/api/code";

import { ArrivalNote, arrivalWords } from "./arrival-note";

const SAID = "is with you, and comes off at checkout";
const bag = (over: Partial<{ code: string; code_tried: string; code_problem: string; code_keep: boolean }>) => ({ code: "", code_tried: "", code_problem: "", code_keep: false, ...over });

// 9 Dec 2026: a link with a code says once that it came with the shopper, or why it gives nothing.
describe("arrival line", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = "nv_arrived=; Max-Age=0; Path=/";
  });

  it("says the code came with them, or the bag's reason, and nothing for another code", () => {
    expect(arrivalWords("WALK10", bag({ code_tried: "WALK10", code_keep: true }), SAID)).toBe("WALK10 is with you, and comes off at checkout");
    expect(arrivalWords("WALK10", bag({ code: "WALK10", code_tried: "WALK10", code_keep: true }), SAID)).toBe("WALK10 is with you, and comes off at checkout");
    expect(arrivalWords("NOPE99", bag({ code_tried: "NOPE99", code_problem: "That code does not work." }), SAID)).toBe("That code does not work.");
    expect(arrivalWords("WALK10", bag({ code_tried: "OTHER1", code_keep: true }), SAID)).toBe("");
  });

  it("reads the link's mark, and never a mark that is not a code", () => {
    document.cookie = "nv_arrived=WALK10; Path=/";
    expect(readArrival()).toBe("WALK10");
    document.cookie = "nv_arrived=%3Cb%3E; Path=/";
    expect(readArrival()).toBe("");
  });

  it("shows the line from the bag's answer, and closes at a tap", async () => {
    document.cookie = "nv_arrived=WALK10; Path=/";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ lines: [], count: 0, subtotal_paise: 0, discount_paise: 0, total_paise: 0, code_tried: "WALK10", code_keep: true }))));
    // Strict mode runs the effect twice, as development does: the line still shows, and the mark is then forgotten.
    render(
      <StrictMode>
        <ArrivalNote said={SAID} />
      </StrictMode>,
    );
    expect(await screen.findByText("WALK10 is with you, and comes off at checkout")).toBeInTheDocument();
    expect(readArrival()).toBe("");
    await act(async () => screen.getByRole("button", { name: "Close" }).click());
    await vi.waitFor(() => expect(screen.queryByText(/WALK10 is with you/)).toBeNull());
  });
});
