import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NOTIFY_DEFAULTS } from "@/lib/notify-defaults";

import { SignupSection } from "./signup-section";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(() => vi.unstubAllGlobals());

describe("SignupSection", () => {
  it("joins every new batch for the page it is on, with the words from Mission Control", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ joined: true, contact: "a•••@x.co" }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<SignupSection section={{ id: "s", type: "signup", heading: "Hear first", body: "Only when a batch opens.", button_label: "Tell me" }} page="home" notify={NOTIFY_DEFAULTS} />);
    expect(screen.getByRole("heading", { level: 2, name: "Hear first" })).toBeInTheDocument();
    expect(screen.getByText("Only when a batch opens.")).toBeInTheDocument();
    await userEvent.type(await screen.findByLabelText("Mobile number or email"), "a@x.co");
    await userEvent.click(screen.getByRole("button", { name: "Tell me" }));
    expect(await screen.findByText(NOTIFY_DEFAULTS.done, { selector: "p:not([role])" })).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toMatchObject({ list: { kind: "signup", slug: "home" }, contact: "a@x.co" });
  });

  it("falls back to the store's Notify me words, so the line on how details are used is always there", async () => {
    render(<SignupSection section={{ id: "s", type: "signup", heading: "", body: "", button_label: "" }} page="about" notify={NOTIFY_DEFAULTS} />);
    expect(screen.getByRole("region", { name: "Notify me" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: NOTIFY_DEFAULTS.button })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "How we keep your details" })).toHaveAttribute("href", "/pages/privacy");
  });
});
