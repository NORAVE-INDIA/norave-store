import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NOTIFY_DEFAULTS, SIGNUP_DEFAULTS } from "@/lib/notify-defaults";

import { SignupSection } from "./signup-section";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(() => vi.unstubAllGlobals());

describe("SignupSection", () => {
  it("joins every new batch for the page it is on, with the words from Mission Control", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ joined: true, contact: "a•••@x.co" }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<SignupSection section={{ id: "s", type: "signup", heading: "Hear first", body: "Only when a batch opens.", button_label: "Tell me", offers: false, offers_label: "" }} page="home" notify={NOTIFY_DEFAULTS} />);
    expect(screen.getByRole("heading", { level: 2, name: "Hear first" })).toBeInTheDocument();
    expect(screen.getByText("Only when a batch opens.")).toBeInTheDocument();
    await userEvent.type(await screen.findByLabelText("Mobile number or email"), "a@x.co");
    await userEvent.click(screen.getByRole("button", { name: "Tell me" }));
    expect(await screen.findByText(NOTIFY_DEFAULTS.done, { selector: "p:not([role])" })).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toMatchObject({ list: { kind: "signup", slug: "home" }, contact: "a@x.co" });
  });

  it("falls back to the signup's own words, so the line on how details are used is always there", async () => {
    render(<SignupSection section={{ id: "s", type: "signup", heading: "", body: "", button_label: "", offers: false, offers_label: "" }} page="about" notify={NOTIFY_DEFAULTS} />);
    expect(screen.getByRole("region", { name: "Notify me" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: SIGNUP_DEFAULTS.button })).toBeInTheDocument();
    expect(screen.getByText(/when a new batch opens/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "How we keep your details" })).toHaveAttribute("href", "/pages/privacy");
  });

  it("shows no live form in a draft preview, so testing it signs nobody up", () => {
    render(<SignupSection section={{ id: "s", type: "signup", heading: "Hear first", body: "", button_label: "", offers: false, offers_label: "" }} page="" notify={NOTIFY_DEFAULTS} />);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("The form works on the live store, not in a preview.")).toBeInTheDocument();
  });

  it("asks for offers only when switched on, never ticked, and sends the yes with the box's words when ticked", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ joined: true, contact: "a•••@x.co" }) });
    vi.stubGlobal("fetch", fetchMock);
    const base = { id: "s", type: "signup" as const, heading: "", body: "", button_label: "" };
    const { unmount } = render(<SignupSection section={{ ...base, offers: false, offers_label: "Offers too" }} page="home" notify={NOTIFY_DEFAULTS} />);
    await screen.findByLabelText("Mobile number or email");
    expect(screen.queryByRole("checkbox")).toBeNull();
    unmount();

    render(<SignupSection section={{ ...base, offers: true, offers_label: "" }} page="home" notify={NOTIFY_DEFAULTS} />);
    const box = await screen.findByRole("checkbox", { name: new RegExp(SIGNUP_DEFAULTS.offers) });
    expect(box).not.toBeChecked();
    // The store's own line no longer says "nothing else" beside a box that asks for more.
    expect(screen.getByText(/about offers only if you tick the box/)).toBeInTheDocument();
    expect(screen.queryByText(/Nothing else/)).toBeNull();
    await userEvent.type(screen.getByLabelText("Mobile number or email"), "a@x.co");
    await userEvent.click(screen.getByRole("button", { name: SIGNUP_DEFAULTS.button }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).not.toHaveProperty("offers");

    await userEvent.click(await screen.findByRole("button", { name: /Not you/ }));
    await userEvent.click(await screen.findByRole("checkbox", { name: new RegExp(SIGNUP_DEFAULTS.offers) }));
    await userEvent.type(screen.getByLabelText("Mobile number or email"), "b@x.co");
    await userEvent.click(screen.getByRole("button", { name: SIGNUP_DEFAULTS.button }));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toMatchObject({
      contact: "b@x.co",
      offers: true,
      offers_words: `${SIGNUP_DEFAULTS.offers}\n${SIGNUP_DEFAULTS.offersHint}`,
    });
  });
});
