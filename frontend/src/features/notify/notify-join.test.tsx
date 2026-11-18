import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PEOPLE_COOKIE } from "@/lib/analytics/ids-people";

import { NotifyJoin, NotifyJoinSkeleton } from "./notify-join";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const LIST = { kind: "product", slug: "ranch-hat" } as const;
const view = () =>
  render(
    <NotifyJoin list={LIST} button="Tell me when it opens" done="You are on the list. We will tell you when it opens.">
      <p>We use this only to tell you when it opens.</p>
    </NotifyJoin>,
  );

function answer(status: number, body: unknown) {
  return vi.fn().mockResolvedValue({ ok: status < 300, status, json: async () => body });
}
const bodyOf = (fetchMock: ReturnType<typeof vi.fn>) => JSON.parse(fetchMock.mock.calls[0][1].body as string) as Record<string, unknown>;

beforeEach(() => {
  refresh.mockReset();
  document.cookie = `${PEOPLE_COOKIE.known}=; max-age=0; path=/`;
});
afterEach(() => vi.unstubAllGlobals());

describe("Notify me join, first time", () => {
  it("asks for one field, shows the line, and says thank you with the masked contact", async () => {
    const fetchMock = answer(200, { joined: true, contact: "+91 98••• ••210" });
    vi.stubGlobal("fetch", fetchMock);
    view();
    const field = await screen.findByLabelText("Mobile number or email");
    expect(screen.getByText("We use this only to tell you when it opens.")).toBeInTheDocument();
    await userEvent.type(field, "98765 43210");
    await userEvent.click(screen.getByRole("button", { name: "Tell me when it opens" }));
    expect(await screen.findByText("You are on the list. We will tell you when it opens.", { selector: "p:not([role])" })).toBeInTheDocument();
    expect(screen.getByText("+91 98••• ••210")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Not you? Use another number or email" })).toBeInTheDocument();
    expect(bodyOf(fetchMock)).toMatchObject({ list: LIST, contact: "98765 43210", nv_hp_x: "" });
  });

  it("never says whether the shopper was on the list before", async () => {
    // Even if an answer carried the word, the page has no words for it: every join reads the same.
    vi.stubGlobal("fetch", answer(200, { joined: true, already: true, contact: "a•••@x.co" }));
    view();
    await userEvent.type(await screen.findByLabelText("Mobile number or email"), "a@x.co");
    await userEvent.click(screen.getByRole("button", { name: "Tell me when it opens" }));
    expect(await screen.findByText("a•••@x.co")).toBeInTheDocument();
    expect(screen.queryByText(/already/i)).toBeNull();
  });

  it("keeps one status region in the page from the start, and puts the done words in it", async () => {
    vi.stubGlobal("fetch", answer(200, { joined: true, contact: "a•••@x.co" }));
    view();
    const region = screen.getByRole("status");
    expect(region).toHaveTextContent("");
    await userEvent.type(await screen.findByLabelText("Mobile number or email"), "a@x.co");
    await userEvent.click(screen.getByRole("button", { name: "Tell me when it opens" }));
    await screen.findByText("a•••@x.co");
    expect(screen.getByRole("status")).toBe(region);
    expect(region).toHaveTextContent("You are on the list. We will tell you when it opens.");
  });

  it("moves the keyboard focus to the done words", async () => {
    vi.stubGlobal("fetch", answer(200, { joined: true, contact: "a•••@x.co" }));
    view();
    await userEvent.type(await screen.findByLabelText("Mobile number or email"), "a@x.co");
    await userEvent.click(screen.getByRole("button", { name: "Tell me when it opens" }));
    const words = await screen.findByText("You are on the list. We will tell you when it opens.", { selector: "p:not([role])" });
    await waitFor(() => expect(words).toHaveFocus());
    expect(words).toHaveAttribute("tabindex", "-1");
  });

  it("shows a wrong number inline and keeps what was typed", async () => {
    vi.stubGlobal("fetch", answer(400, { error: { code: "VALIDATION", message: "x", fields: { contact: "Enter a 10 digit mobile number, or an email." } } }));
    view();
    const field = await screen.findByLabelText("Mobile number or email");
    await userEvent.type(field, "12345");
    await userEvent.click(screen.getByRole("button", { name: "Tell me when it opens" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a 10 digit mobile number, or an email.");
    expect(field).toHaveValue("12345");
    expect(field).toHaveAttribute("aria-invalid", "true");
  });

  it("says calmly that the piece has opened, and refreshes the page", async () => {
    vi.stubGlobal("fetch", answer(409, { error: { code: "LIST_CLOSED", message: "x" } }));
    view();
    await userEvent.type(await screen.findByLabelText("Mobile number or email"), "9876543210");
    await userEvent.click(screen.getByRole("button", { name: "Tell me when it opens" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(await screen.findAllByText("This piece has just opened. The page is updating.")).not.toHaveLength(0);
    expect(screen.getByRole("status")).toHaveTextContent("This piece has just opened. The page is updating.");
  });

  it("has a hidden field no browser or password manager fills, out of reach of everyone", async () => {
    vi.stubGlobal("fetch", answer(200, {}));
    const { container } = view();
    await screen.findByLabelText("Mobile number or email");
    expect(container.querySelector('input[name="website"]')).toBeNull();
    const trap = container.querySelector('input[name="nv_hp_x"]');
    expect(trap).toHaveAttribute("tabindex", "-1");
    expect(trap).toHaveAttribute("autocomplete", "off");
    expect(trap).toHaveAttribute("data-1p-ignore");
    const wrapper = trap?.closest("[aria-hidden]");
    expect(wrapper).not.toBeNull();
    expect(wrapper).toHaveAttribute("inert");
  });

  it("sends the hidden field under its new name", async () => {
    const fetchMock = answer(200, { joined: true });
    vi.stubGlobal("fetch", fetchMock);
    view();
    await userEvent.type(await screen.findByLabelText("Mobile number or email"), "9876543210");
    await userEvent.click(screen.getByRole("button", { name: "Tell me when it opens" }));
    await screen.findByRole("button", { name: "Not you? Use another number or email" });
    expect(bodyOf(fetchMock)).toHaveProperty("nv_hp_x", "");
    expect(bodyOf(fetchMock)).not.toHaveProperty("website");
  });
});

describe("Notify me join, loading shape", () => {
  it("is the shape of the first time form: label, field, two lines and the button", () => {
    const { container } = render(<NotifyJoinSkeleton />);
    const bars = container.querySelectorAll('[data-slot="skeleton"]');
    expect(bars).toHaveLength(5);
    const widths = [...container.querySelectorAll('[data-slot="skeleton"]')].slice(2, 4).map((b) => b.className.match(/w-\[\d+%\]/)?.[0]);
    expect(new Set(widths).size).toBe(2);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });
});

describe("Notify me join, one tap", () => {
  beforeEach(() => {
    document.cookie = `${PEOPLE_COOKIE.known}=1; path=/`;
  });

  it("is only the button, sends no contact, and says thank you", async () => {
    const fetchMock = answer(200, { joined: true });
    vi.stubGlobal("fetch", fetchMock);
    view();
    expect(screen.queryByLabelText("Mobile number or email")).toBeNull();
    await userEvent.click(await screen.findByRole("button", { name: "Tell me when it opens" }));
    expect(await screen.findByText("You are on the list. We will tell you when it opens.", { selector: "p:not([role])" })).toBeInTheDocument();
    // One tap answers with no contact at all, and the page still says thank you and offers Not you.
    expect(screen.getByRole("button", { name: "Not you? Use another number or email" })).toBeInTheDocument();
    expect(bodyOf(fetchMock)).toMatchObject({ contact: "" });
  });

  it("opens the form when the saved details no longer work", async () => {
    vi.stubGlobal("fetch", answer(401, { error: { code: "CONTACT_NEEDED", message: "x" } }));
    view();
    await userEvent.click(await screen.findByRole("button", { name: "Tell me when it opens" }));
    expect(await screen.findByLabelText("Mobile number or email")).toBeInTheDocument();
  });

  it("Not you opens the form for other details", async () => {
    vi.stubGlobal("fetch", answer(200, {}));
    view();
    await userEvent.click(await screen.findByRole("button", { name: "Not you? Use another number or email" }));
    expect(await screen.findByLabelText("Mobile number or email")).toHaveFocus();
  });

  it("shows a plain error when the network fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    view();
    await userEvent.click(await screen.findByRole("button", { name: "Tell me when it opens" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("We could not save that just now. Please try again.");
    await act(async () => {});
  });
});

describe("Notify me join, signed in", () => {
  beforeEach(() => {
    document.cookie = "nv_ah=abc123; path=/";
  });
  afterEach(() => {
    document.cookie = "nv_ah=; max-age=0; path=/";
  });

  it("joins in one tap with the account, nothing typed, and shows its email partly hidden", async () => {
    const fetchMock = answer(200, { joined: true, contact: "r•••@example.com" });
    vi.stubGlobal("fetch", fetchMock);
    view();
    expect(screen.queryByLabelText("Mobile number or email")).toBeNull();
    expect(screen.getByRole("button", { name: "Use a mobile number or another email" })).toBeInTheDocument();
    // A yes to this piece only: the box for every new batch is there, off.
    expect(screen.getByRole("checkbox", { name: /Also email me when any new batch opens/ })).not.toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Tell me when it opens" }));
    expect(bodyOf(fetchMock)).toMatchObject({ list: LIST, contact: "" });
    expect(bodyOf(fetchMock)).not.toHaveProperty("batch_emails");
    expect(await screen.findByText("r•••@example.com")).toBeInTheDocument();
  });

  it("asks for every new batch too only when the box is ticked", async () => {
    const fetchMock = answer(200, { joined: true, contact: "r•••@example.com" });
    vi.stubGlobal("fetch", fetchMock);
    view();
    await userEvent.click(screen.getByRole("checkbox", { name: /Also email me when any new batch opens/ }));
    await userEvent.click(screen.getByRole("button", { name: "Tell me when it opens" }));
    expect(bodyOf(fetchMock)).toMatchObject({ list: LIST, contact: "", batch_emails: true });
  });

  it("asks for a contact when the account turned out to be signed out", async () => {
    vi.stubGlobal("fetch", answer(401, { error: { code: "CONTACT_NEEDED", message: "Please enter your mobile number or email." } }));
    view();
    await userEvent.click(screen.getByRole("button", { name: "Tell me when it opens" }));
    expect(await screen.findByLabelText("Mobile number or email")).toBeInTheDocument();
  });
});
