import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render as plain, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type Shopper, shopperSchema } from "@/lib/api/account";

import { AboutFields, cleanAbout, daysIn } from "./about-fields";
import { Onboarding } from "./onboarding";

const render = (ui: React.ReactElement) => plain(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh: vi.fn() }), usePathname: () => "/account/welcome" }));

const goSignInAgain = vi.fn();
const leaveForHome = vi.fn();
vi.mock("./send", async (importOriginal) => ({ ...(await importOriginal<typeof import("./send")>()), goSignInAgain: (n: string) => goSignInAgain(n), leaveForHome: () => leaveForHome() }));

const SIZES = { mine: {}, choices: { hats: ["7", "7 1/8"] } };
const NO_SIZES = { mine: {}, choices: {} };

function shopper(over: Partial<Shopper> = {}): Shopper {
  return { ...shopperSchema.parse({ name: "", email: "asha@example.com", batch_emails: false, signed_up_at: null, needs_name: true }), ...over };
}

type Answer = { status: number; body: unknown };
/** A fetch that answers by address and method, and remembers what was sent. */
function store(answers: Record<string, Answer>) {
  return vi.fn(async (path: string, init?: RequestInit) => {
    const a = answers[`${init?.method ?? "GET"} ${path}`] ?? { status: 200, body: {} };
    return { ok: a.status < 300, status: a.status, json: async () => a.body };
  });
}
const sent = (f: ReturnType<typeof store>, method: string, path: string) =>
  f.mock.calls.filter(([p, i]) => p === path && (i?.method ?? "GET") === method).map(([, i]) => JSON.parse(String(i?.body)) as Record<string, unknown>);

const nameField = () => screen.getByLabelText(/^(Your|Full) name$/);
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  for (const f of [replace, goSignInAgain, leaveForHome]) f.mockReset();
  localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe("the welcome cannot be passed without a name", () => {
  it("refuses an empty name, spaces or a name without a letter, and offers no Skip", async () => {
    const f = store({});
    vi.stubGlobal("fetch", f);
    render(<Onboarding me={shopper()} mark="" next="/products/ranch-hat" />);
    expect(screen.getByText("Step 1 of 4")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Skip/ })).toBeNull();
    for (const bad of ["", "   ", ". -"]) {
      await userEvent.clear(nameField());
      if (bad) await userEvent.type(nameField(), bad);
      await press("Continue");
      expect(await screen.findByRole("alert")).toHaveTextContent("Please write your name");
      expect(nameField()).toHaveAttribute("aria-invalid", "true");
    }
    expect(sent(f, "PATCH", "/api/account")).toEqual([]);
    expect(screen.getByText("Step 1 of 4")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("stays on the name when the store could not keep it", async () => {
    vi.stubGlobal("fetch", store({ "PATCH /api/account": { status: 503, body: { error: { code: "UNAVAILABLE", message: "Your account could not be reached just now. Please try again." } } } }));
    render(<Onboarding me={shopper()} mark="" next="/" />);
    await userEvent.type(nameField(), "Asha");
    await press("Continue");
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be reached");
    expect(screen.getByText("Step 1 of 4")).toBeInTheDocument();
  });

  it("asks to sign in again when the session ended", async () => {
    vi.stubGlobal("fetch", store({ "PATCH /api/account": { status: 401, body: { error: { code: "SIGNED_OUT", message: "You are signed out." } } } }));
    render(<Onboarding me={shopper()} mark="" next="/collections/hats" />);
    await userEvent.type(nameField(), "Asha");
    await press("Continue");
    await waitFor(() => expect(goSignInAgain).toHaveBeenCalledWith("/account/welcome?next=%2Fcollections%2Fhats"));
  });

  it("lets the person leave by signing out instead", async () => {
    vi.stubGlobal("fetch", store({}));
    render(<Onboarding me={shopper()} mark="" next="/" />);
    await press("Not now, sign out");
    await waitFor(() => expect(leaveForHome).toHaveBeenCalled());
  });
});

describe("the four steps", () => {
  it("keeps the tidied name, skips About you, keeps a size step, and goes back to the page with the batch choice", async () => {
    const f = store({ "GET /api/account/sizes": { status: 200, body: SIZES } });
    vi.stubGlobal("fetch", f);
    render(<Onboarding me={shopper()} mark="" next="/products/ranch-hat" />);
    await userEvent.type(nameField(), "  Asha   Kaur ");
    await press("Continue");
    expect(await screen.findByRole("heading", { name: "A little about you" })).toHaveFocus();
    expect(sent(f, "PATCH", "/api/account")).toEqual([{ name: "Asha Kaur" }]);
    await press("Skip");
    expect(await screen.findByRole("heading", { name: "Your sizes" })).toBeInTheDocument();
    expect(sent(f, "PUT", "/api/account/about")).toEqual([]);
    expect(screen.getByText("Step 3 of 4")).toBeInTheDocument();
    await press("Continue");
    await screen.findByRole("heading", { name: "Emails from us" });
    // The box is never ticked for the shopper.
    const box = screen.getByRole("checkbox", { name: /Email me when a new batch opens/ });
    expect(box).not.toBeChecked();
    await userEvent.click(box);
    const offers = screen.getByRole("checkbox", { name: /Email me about offers/ });
    expect(offers).not.toBeChecked();
    await userEvent.click(offers);
    await press("Done");
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/products/ranch-hat"));
    expect(sent(f, "PATCH", "/api/account")[1]).toEqual({
      batch_emails: true,
      place: "welcome",
      words: "Email me when a new batch opens. Only about new batches, never anything else. You can turn it off in your account at any time.",
    });
    expect(sent(f, "PATCH", "/api/account")[2]).toEqual({
      offers_emails: true,
      place: "welcome",
      words: "Email me about offers. Now and then, when there is an offer worth knowing or a piece you saved costs less. You can turn it off in your account at any time.",
    });
  });

  it("takes a Google name as it is, saves About you, and says so plainly when no piece has a size chart yet", async () => {
    const f = store({ "GET /api/account/sizes": { status: 200, body: NO_SIZES } });
    vi.stubGlobal("fetch", f);
    render(<Onboarding me={shopper({ name: "Simran", needs_name: false, photo: "https://lh3.googleusercontent.com/a/x" })} mark="" next="/" />);
    expect(nameField()).toHaveValue("Simran");
    expect(screen.getByRole("radio", { name: "Your Google photo" })).toHaveAttribute("aria-checked", "true");
    await press("Continue");
    await screen.findByRole("heading", { name: "A little about you" });
    expect(sent(f, "PATCH", "/api/account")).toEqual([]);
    await userEvent.click(screen.getByRole("radio", { name: "25 to 34" }));
    await userEvent.click(screen.getByRole("radio", { name: "Rather not say" }));
    await press("Continue");
    await screen.findByRole("heading", { name: "Your sizes" });
    expect(sent(f, "PUT", "/api/account/about")).toEqual([{ birth_day: 0, birth_month: 0, age_range: "25-34", gender: "rather_not_say" }]);
    expect(await screen.findByText(/once our pieces have size charts/)).toBeInTheDocument();
    // The count never changes on the way.
    expect(screen.getByText("Step 3 of 4")).toBeInTheDocument();
    await press("Continue");
    await screen.findByRole("heading", { name: "Emails from us" });
    // Nothing changed on the last step, so Done only goes on.
    await press("Done");
    expect(replace).toHaveBeenCalledWith("/");
    expect(sent(f, "PATCH", "/api/account")).toEqual([]);
  });

  it("goes Back with the answers kept, and a chosen chip is taken back by a second tap", async () => {
    vi.stubGlobal("fetch", store({ "GET /api/account/sizes": { status: 200, body: SIZES } }));
    render(<Onboarding me={shopper({ name: "Asha", needs_name: false })} mark="" next="/" />);
    await press("Continue");
    await screen.findByRole("heading", { name: "A little about you" });
    const man = screen.getByRole("radio", { name: "Man" });
    await userEvent.click(man);
    expect(man).toHaveAttribute("aria-checked", "true");
    await userEvent.click(man);
    expect(man).toHaveAttribute("aria-checked", "false");
    await userEvent.click(man);
    await press("Back");
    expect(await screen.findByRole("heading", { name: "Your picture and name" })).toHaveFocus();
    expect(nameField()).toHaveValue("Asha");
    await press("Continue");
    expect(await screen.findByRole("radio", { name: "Man" })).toHaveAttribute("aria-checked", "true");
  });
});

describe("about you", () => {
  it("says a half chosen birthday is left out until both parts are there", () => {
    const none = { birth_day: 0, birth_month: 0, age_range: "", gender: "" };
    const { rerender } = render(<AboutFields value={none} onChange={() => {}} />);
    expect(screen.getByText("Only the day and month, for a note on your birthday.")).toBeInTheDocument();
    rerender(<AboutFields value={{ ...none, birth_month: 3 }} onChange={() => {}} />);
    expect(screen.getByText("Choose the day as well, or the birthday is left out.")).toBeInTheDocument();
    rerender(<AboutFields value={{ ...none, birth_day: 9 }} onChange={() => {}} />);
    expect(screen.getByText("Choose the month as well, or the birthday is left out.")).toBeInTheDocument();
  });

  it("works the chips like radio buttons: one Tab stop each, arrows choose and wrap, Cmd or Alt arrows left to the browser", async () => {
    const onChange = vi.fn();
    const none = { birth_day: 0, birth_month: 0, age_range: "", gender: "" };
    render(<AboutFields value={{ ...none, gender: "man" }} onChange={onChange} />);
    expect(screen.getByRole("radio", { name: "18 to 24" })).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("radio", { name: "25 to 34" })).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("radio", { name: "Man" })).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("radio", { name: "Woman" })).toHaveAttribute("tabindex", "-1");
    screen.getByRole("radio", { name: "18 to 24" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "25 to 34" })).toHaveFocus();
    expect(onChange).toHaveBeenLastCalledWith({ ...none, gender: "man", age_range: "25-34" });
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(screen.getByRole("radio", { name: "55 and over" })).toHaveFocus();
    onChange.mockClear();
    await userEvent.keyboard("{Meta>}{ArrowLeft}{/Meta}{Alt>}{ArrowRight}{/Alt}");
    expect(screen.getByRole("radio", { name: "55 and over" })).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("knows each month's days, with 29 for February", () => {
    expect([1, 2, 4, 12].map(daysIn)).toEqual([31, 29, 30, 31]);
  });

  it("sends a birthday only when both its day and month are there and fit", () => {
    expect(cleanAbout({ birth_day: 14, birth_month: 0, age_range: "", gender: "" })).toMatchObject({ birth_day: 0, birth_month: 0 });
    expect(cleanAbout({ birth_day: 31, birth_month: 4, age_range: "", gender: "" })).toMatchObject({ birth_day: 0, birth_month: 0 });
    expect(cleanAbout({ birth_day: 29, birth_month: 2, age_range: "", gender: "" })).toMatchObject({ birth_day: 29, birth_month: 2 });
  });
});

describe("the welcome on the way to checkout (U1)", () => {
  it("asks for the name alone and goes straight on to checkout, with no picture, no count and no sizes read", async () => {
    const f = store({ "PATCH /api/account": { status: 200, body: {} } });
    vi.stubGlobal("fetch", f);
    render(<Onboarding me={shopper()} mark="" next="/checkout" checkout />);
    expect(screen.getByRole("heading", { name: "Your name" })).toBeInTheDocument();
    expect(screen.getByLabelText("Full name")).toBeInTheDocument();
    expect(screen.queryByText(/Step 1 of/)).toBeNull();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.queryByText(/the one thing we need/)).toBeNull();
    await userEvent.type(nameField(), "  Asha   Kaur ");
    await press("Continue");
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/checkout"));
    expect(sent(f, "PATCH", "/api/account")).toEqual([{ name: "Asha Kaur" }]);
    expect(f.mock.calls.some(([p]) => p === "/api/account/sizes")).toBe(false);
  });

  it("still refuses a name without a letter on the way to checkout", async () => {
    const f = store({});
    vi.stubGlobal("fetch", f);
    render(<Onboarding me={shopper()} mark="" next="/checkout" checkout />);
    await userEvent.type(nameField(), "- .");
    await press("Continue");
    expect(await screen.findByRole("alert")).toHaveTextContent("Please write your name");
    expect(replace).not.toHaveBeenCalled();
    expect(sent(f, "PATCH", "/api/account")).toEqual([]);
  });

  it("goes straight on when the account already has its name", async () => {
    const f = store({});
    vi.stubGlobal("fetch", f);
    render(<Onboarding me={shopper({ name: "Asha", needs_name: false })} mark="" next="/checkout" checkout />);
    await press("Continue");
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/checkout"));
    expect(sent(f, "PATCH", "/api/account")).toEqual([]);
  });
});
