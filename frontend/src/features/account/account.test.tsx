import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ACCOUNT_MARK } from "@/lib/api/account";

import { AccountButton, signInHref } from "./account-button";
import { DeleteAccount, sameEmail } from "./delete-account";
import { DetailsForm } from "./details-form";
import { type DeviceLine, DevicesList } from "./devices-list";
import { type ListLine, ListsSection } from "./lists-section";

const replace = vi.fn();
const refresh = vi.fn();
let pathname = "/products/ranch-hat";
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh }), usePathname: () => pathname }));

const goSignInAgain = vi.fn();
const leaveForHome = vi.fn();
vi.mock("./send", async (importOriginal) => ({ ...(await importOriginal<typeof import("./send")>()), goSignInAgain: (n: string) => goSignInAgain(n), leaveForHome: () => leaveForHome() }));

function answer(status: number, body: unknown) {
  return vi.fn().mockResolvedValue({ ok: status < 300, status, json: async () => body });
}
const call = (fetchMock: ReturnType<typeof vi.fn>, i = 0) => ({
  path: fetchMock.mock.calls[i][0] as string,
  method: fetchMock.mock.calls[i][1].method as string,
  body: JSON.parse(fetchMock.mock.calls[i][1].body as string) as Record<string, unknown>,
});

beforeEach(() => {
  for (const f of [replace, refresh, goSignInAgain, leaveForHome]) f.mockReset();
  document.cookie = `${ACCOUNT_MARK}=; max-age=0; path=/`;
  pathname = "/products/ranch-hat";
});
afterEach(() => vi.unstubAllGlobals());

describe("welcome", () => {
  it("goes straight on when nothing was changed, without saving", async () => {
    const fetchMock = answer(200, {});
    vi.stubGlobal("fetch", fetchMock);
    render(<DetailsForm name="Simran" batchEmails={false} mode={{ kind: "welcome", next: "/products/ranch-hat" }} />);
    expect(screen.getByRole("checkbox", { name: /Email me when a new batch opens/ })).not.toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith("/products/ranch-hat");
  });

  it("saves only what changed, then goes back to the page the shopper came from", async () => {
    const fetchMock = answer(200, {});
    vi.stubGlobal("fetch", fetchMock);
    render(<DetailsForm name="Simran" batchEmails={false} mode={{ kind: "welcome", next: "/collections/hats" }} />);
    await userEvent.click(screen.getByRole("checkbox", { name: /Email me when a new batch opens/ }));
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/collections/hats"));
    // The yes goes with where it was made and the words beside the box, for the choice record.
    expect(call(fetchMock)).toEqual({
      path: "/api/account",
      method: "PATCH",
      body: {
        batch_emails: true,
        place: "welcome",
        words: "Email me when a new batch opens. Only about new batches, never anything else. You can turn it off in your account at any time.",
      },
    });
  });

  it("lets an account made by email code go on without a name", async () => {
    const fetchMock = answer(200, {});
    vi.stubGlobal("fetch", fetchMock);
    render(<DetailsForm name="" batchEmails={false} mode={{ kind: "welcome", next: "/" }} />);
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(replace).toHaveBeenCalledWith("/");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("offers Skip for now when saving failed", async () => {
    vi.stubGlobal("fetch", answer(503, { error: { code: "UNAVAILABLE", message: "Your account could not be reached just now. Please try again." } }));
    render(<DetailsForm name="Simran" batchEmails={false} mode={{ kind: "welcome", next: "/" }} />);
    await userEvent.clear(screen.getByLabelText("Your name"));
    await userEvent.type(screen.getByLabelText("Your name"), "Simran D");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be reached");
    await userEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(replace).toHaveBeenCalledWith("/");
  });
});

describe("your details on the account page", () => {
  const openName = () => userEvent.click(screen.getByRole("button", { name: "Edit your name" }));

  it("shows the name as text with Edit, and closes without saving when nothing changed", async () => {
    const fetchMock = answer(200, {});
    vi.stubGlobal("fetch", fetchMock);
    render(<DetailsForm name="Simran" batchEmails mode={{ kind: "account" }} />);
    expect(screen.getByText("Simran")).toBeInTheDocument();
    expect(screen.queryByLabelText("Your name")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    await openName();
    expect(screen.getByLabelText("Your name")).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Your name")).toBeNull();
    expect(screen.getByRole("button", { name: "Edit your name" })).toHaveFocus();
  });

  it("puts the old name back on Cancel and on Esc", async () => {
    render(<DetailsForm name="Simran" batchEmails mode={{ kind: "account" }} />);
    await openName();
    await userEvent.type(screen.getByLabelText("Your name"), " K");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Simran")).toBeInTheDocument();
    await openName();
    expect(screen.getByLabelText("Your name")).toHaveValue("Simran");
    await userEvent.type(screen.getByLabelText("Your name"), " K{Escape}");
    expect(screen.getByText("Simran")).toBeInTheDocument();
  });

  it("offers Add when the account has no name yet", async () => {
    render(<DetailsForm name="" batchEmails mode={{ kind: "account" }} />);
    expect(screen.getByText("No name yet")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add your name" }));
    expect(screen.getByLabelText("Your name")).toHaveFocus();
  });

  it("refuses an empty name before asking the store", async () => {
    const fetchMock = answer(200, {});
    vi.stubGlobal("fetch", fetchMock);
    render(<DetailsForm name="Simran" batchEmails mode={{ kind: "account" }} />);
    await openName();
    await userEvent.clear(screen.getByLabelText("Your name"));
    await userEvent.type(screen.getByLabelText("Your name"), "   ");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Please write a name");
    expect(screen.getByLabelText("Your name")).toHaveAttribute("aria-invalid", "true");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("saves the tidied name, closes the field and says so", async () => {
    const fetchMock = answer(200, {});
    vi.stubGlobal("fetch", fetchMock);
    render(<DetailsForm name="Simran" batchEmails mode={{ kind: "account" }} />);
    await openName();
    await userEvent.clear(screen.getByLabelText("Your name"));
    await userEvent.type(screen.getByLabelText("Your name"), "  Simran   Dhindsa ");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Saved.");
    expect(screen.getByText("Simran Dhindsa")).toBeInTheDocument();
    expect(call(fetchMock).body).toEqual({ name: "Simran Dhindsa" });
    expect(refresh).toHaveBeenCalled();
  });

  it("sends the shopper to sign in again when the session has ended", async () => {
    vi.stubGlobal("fetch", answer(401, { error: { code: "SIGNED_OUT", message: "You are signed out." } }));
    render(<DetailsForm name="Simran" batchEmails={false} mode={{ kind: "account" }} />);
    // On the account page the batch box lives in Message choices, not here.
    expect(screen.queryByRole("checkbox")).toBeNull();
    await openName();
    await userEvent.type(screen.getByLabelText("Your name"), " K");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(goSignInAgain).toHaveBeenCalledWith("/account"));
  });
});

const DEVICES: DeviceLine[] = [
  { id: "11111111-1111-4111-8111-111111111111", name: "Mac, Chrome", since: "17 Nov 2026", lastUsed: "17 Nov 2026", current: true },
  { id: "22222222-2222-4222-8222-222222222222", name: "iPhone, Safari", since: "2 Nov 2026", lastUsed: "16 Nov 2026", current: false },
];

describe("signed in on", () => {
  it("lists each device with its days, this one marked", () => {
    render(<DevicesList devices={DEVICES} />);
    expect(screen.getByText("This device")).toBeInTheDocument();
    expect(screen.getByText("Since 2 Nov 2026, last used 16 Nov 2026")).toBeInTheDocument();
    // The same day is said once.
    expect(screen.getByText("Since 17 Nov 2026")).toBeInTheDocument();
  });

  it("signs out another device and takes it off the list", async () => {
    const fetchMock = answer(200, { signed_out: true });
    vi.stubGlobal("fetch", fetchMock);
    render(<DevicesList devices={DEVICES} />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out of iPhone, Safari" }));
    await waitFor(() => expect(screen.queryByText("iPhone, Safari")).toBeNull());
    expect(call(fetchMock)).toEqual({ path: "/api/account/sign-out", method: "POST", body: { device: DEVICES[1].id } });
    expect(leaveForHome).not.toHaveBeenCalled();
  });

  it("leaves for the home page after signing this device out, even when the store did not answer", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);
    render(<DevicesList devices={DEVICES} />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out of this device" }));
    await waitFor(() => expect(leaveForHome).toHaveBeenCalled());
    expect(call(fetchMock).body).toEqual({});
  });

  it("asks once in the page before signing out everywhere", async () => {
    const fetchMock = answer(200, { signed_out: true });
    vi.stubGlobal("fetch", fetchMock);
    render(<DevicesList devices={DEVICES} />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out everywhere" }));
    expect(fetchMock).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Keep me signed in" }));
    await userEvent.click(screen.getByRole("button", { name: "Sign out everywhere" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, sign out everywhere" }));
    await waitFor(() => expect(leaveForHome).toHaveBeenCalled());
    expect(call(fetchMock).body).toEqual({ everywhere: true });
  });

  it("stays signed in and says why when signing out everywhere failed", async () => {
    vi.stubGlobal("fetch", answer(503, { error: { code: "UNAVAILABLE", message: "Your account could not be reached just now. Please try again." } }));
    render(<DevicesList devices={DEVICES} />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out everywhere" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, sign out everywhere" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be reached");
    expect(leaveForHome).not.toHaveBeenCalled();
  });

  it("puts the keyboard on the question and back on the button when it closes", async () => {
    render(<DevicesList devices={DEVICES} />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out everywhere" }));
    expect(screen.getByText(/Sign out of every device/)).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Keep me signed in" }));
    expect(screen.getByRole("button", { name: "Sign out everywhere" })).toHaveFocus();
  });

  it("has no Sign out everywhere with only this device, and still a Sign out when the list could not load", () => {
    const { unmount } = render(<DevicesList devices={[DEVICES[0]]} />);
    expect(screen.queryByRole("button", { name: "Sign out everywhere" })).toBeNull();
    unmount();
    render(<DevicesList devices={[]} />);
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });
});

describe("delete my account", () => {
  it("matches the typed email the way the store does", () => {
    expect(sameEmail(" Simran@Example.com ", "simran@example.com")).toBe(true);
    expect(sameEmail("simran@example.co", "simran@example.com")).toBe(false);
    expect(sameEmail("", "")).toBe(false);
  });

  it("stays closed until asked, and deletes only once the email is typed", async () => {
    const fetchMock = answer(200, { deleted: true });
    vi.stubGlobal("fetch", fetchMock);
    render(<DeleteAccount email="simran@example.com" />);
    expect(screen.queryByLabelText("Account email")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    const remove = await screen.findByRole("button", { name: "Delete my account" });
    expect(remove).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Account email"), "SIMRAN@example.com");
    expect(remove).toBeEnabled();
    await userEvent.click(remove);
    await waitFor(() => expect(leaveForHome).toHaveBeenCalled());
    expect(call(fetchMock)).toEqual({ path: "/api/account", method: "DELETE", body: { email: "SIMRAN@example.com" } });
  });

  it("puts the keyboard back on Delete my account after Keep my account", async () => {
    render(<DeleteAccount email="simran@example.com" />);
    await userEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    await userEvent.click(await screen.findByRole("button", { name: "Keep my account" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Delete my account" })).toHaveFocus());
  });

  it("shows the store's words when it refuses", async () => {
    vi.stubGlobal("fetch", answer(409, { error: { code: "HAS_ORDERS", message: "Your account has orders, so please write to us to remove it." } }));
    render(<DeleteAccount email="simran@example.com" />);
    await userEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    await userEvent.type(await screen.findByLabelText("Account email"), "simran@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your account has orders");
    expect(leaveForHome).not.toHaveBeenCalled();
  });
});

describe("account in the header", () => {
  it("shows nothing when sign in is not open and nobody is signed in", () => {
    const { container } = render(<AccountButton signInOn={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("leads to sign in, coming back to this page", () => {
    render(<AccountButton signInOn />);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=%2Fproducts%2Franch-hat");
  });

  it("leads to the account when this browser is signed in, even while sign in is closed", () => {
    document.cookie = `${ACCOUNT_MARK}=1; path=/`;
    render(<AccountButton signInOn={false} />);
    expect(screen.getByRole("link", { name: "Your account" })).toHaveAttribute("href", "/account");
  });

  it("asks for this sign in's own photo, so a shared device never shows the last person's", () => {
    document.cookie = `${ACCOUNT_MARK}=abc123; path=/`;
    const { container, unmount } = render(<AccountButton signInOn />);
    expect(container.querySelector("img")).toHaveAttribute("src", "/api/account/photo?s=abc123");
    unmount();
    document.cookie = `${ACCOUNT_MARK}=xyz789; path=/`;
    const next = render(<AccountButton signInOn />);
    expect(next.container.querySelector("img")).toHaveAttribute("src", "/api/account/photo?s=xyz789");
  });

  it("never comes back to the sign in routes", () => {
    expect(signInHref("/sign-in")).toBe("/sign-in");
    expect(signInHref("/auth/google")).toBe("/sign-in");
    expect(signInHref("/")).toBe("/sign-in");
  });
});

describe("lists you are on", () => {
  const lists: ListLine[] = [
    { id: "aaaaaaaa-0000-4000-8000-000000000001", href: "/products/ranch-hat", name: "Ranch Felt Cowboy Hat", joined: "16 Nov 2026" },
    { id: "aaaaaaaa-0000-4000-8000-000000000002", href: null, name: "", joined: "12 Nov 2026" },
  ];

  it("leaves one list and says so", async () => {
    const fetchMock = answer(200, { left: true });
    vi.stubGlobal("fetch", fetchMock);
    render(<ListsSection lists={lists} />);
    expect(screen.getByRole("link", { name: "Ranch Felt Cowboy Hat" })).toHaveAttribute("href", "/products/ranch-hat");
    expect(screen.getByText("A piece no longer on the store")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Leave the list for Ranch Felt Cowboy Hat" }));
    expect(call(fetchMock)).toEqual({ path: "/api/account/lists/aaaaaaaa-0000-4000-8000-000000000001", method: "DELETE", body: {} });
    expect(await screen.findByRole("status")).toHaveTextContent("You left the list for Ranch Felt Cowboy Hat.");
    expect(screen.queryByRole("link", { name: "Ranch Felt Cowboy Hat" })).toBeNull();
  });

  it("treats a list already left as left, and keeps the line when the store refuses", async () => {
    vi.stubGlobal("fetch", answer(404, { error: { code: "NOT_ON_LIST", message: "You are not on that list any more." } }));
    const { unmount } = render(<ListsSection lists={lists} />);
    await userEvent.click(screen.getByRole("button", { name: "Leave the list for Ranch Felt Cowboy Hat" }));
    await waitFor(() => expect(screen.queryByRole("link", { name: "Ranch Felt Cowboy Hat" })).toBeNull());
    unmount();
    vi.stubGlobal("fetch", answer(503, { error: { code: "UNAVAILABLE", message: "Your account could not be reached just now. Please try again." } }));
    render(<ListsSection lists={lists} />);
    await userEvent.click(screen.getByRole("button", { name: "Leave the list for Ranch Felt Cowboy Hat" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be reached");
    expect(screen.getByRole("link", { name: "Ranch Felt Cowboy Hat" })).toBeInTheDocument();
  });

  it("says plainly when there are no lists, or when they could not be read", () => {
    const { unmount } = render(<ListsSection lists={[]} />);
    expect(screen.getByText(/You are not on any lists/)).toBeInTheDocument();
    unmount();
    render(<ListsSection lists={null} />);
    expect(screen.getByText(/could not be read just now/)).toBeInTheDocument();
  });
});
