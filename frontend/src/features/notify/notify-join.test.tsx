import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PEOPLE_COOKIE } from "@/lib/analytics/ids-people";

import { NotifyJoin } from "./notify-join";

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
    const fetchMock = answer(200, { joined: true, already: false, contact: "+91 98••• ••210" });
    vi.stubGlobal("fetch", fetchMock);
    view();
    const field = await screen.findByLabelText("Mobile number or email");
    expect(screen.getByText("We use this only to tell you when it opens.")).toBeInTheDocument();
    await userEvent.type(field, "98765 43210");
    await userEvent.click(screen.getByRole("button", { name: "Tell me when it opens" }));
    expect(await screen.findByText("You are on the list. We will tell you when it opens.")).toBeInTheDocument();
    expect(screen.getByText("+91 98••• ••210")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Not you? Use another number or email" })).toBeInTheDocument();
    expect(bodyOf(fetchMock)).toMatchObject({ list: LIST, contact: "98765 43210", website: "" });
  });

  it("says so when the shopper is already on the list", async () => {
    vi.stubGlobal("fetch", answer(200, { joined: true, already: true, contact: "a•••@x.co" }));
    view();
    await userEvent.type(await screen.findByLabelText("Mobile number or email"), "a@x.co");
    await userEvent.click(screen.getByRole("button", { name: "Tell me when it opens" }));
    expect(await screen.findByText("You are already on this list.")).toBeInTheDocument();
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

  it("refreshes the page when the piece can be bought now", async () => {
    vi.stubGlobal("fetch", answer(409, { error: { code: "LIST_CLOSED", message: "x" } }));
    view();
    await userEvent.type(await screen.findByLabelText("Mobile number or email"), "9876543210");
    await userEvent.click(screen.getByRole("button", { name: "Tell me when it opens" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("has a hidden field that is out of the tab order", async () => {
    vi.stubGlobal("fetch", answer(200, {}));
    const { container } = view();
    await screen.findByLabelText("Mobile number or email");
    const trap = container.querySelector('input[name="website"]');
    expect(trap).toHaveAttribute("tabindex", "-1");
    expect(trap?.closest("[aria-hidden]")).not.toBeNull();
  });
});

describe("Notify me join, one tap", () => {
  beforeEach(() => {
    document.cookie = `${PEOPLE_COOKIE.known}=1; path=/`;
  });

  it("is only the button, sends no contact, and says thank you", async () => {
    const fetchMock = answer(200, { joined: true, already: false, contact: "+91 98••• ••210" });
    vi.stubGlobal("fetch", fetchMock);
    view();
    expect(screen.queryByLabelText("Mobile number or email")).toBeNull();
    await userEvent.click(await screen.findByRole("button", { name: "Tell me when it opens" }));
    expect(await screen.findByText("You are on the list. We will tell you when it opens.")).toBeInTheDocument();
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
