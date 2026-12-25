import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { APP_COOKIE } from "@/lib/app-card";
import { APP_WORDS } from "@/lib/app-words";

import { AppButton } from "./app-button";
import { AppCard } from "./app-card";

const nav = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));

const IOS_27 = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1";
const INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0";
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

const answers = vi.fn();
const account = { systems: [] as string[] };
const be = (ua: string, standalone = false) => {
  vi.stubGlobal("navigator", Object.create(navigator, { userAgent: { value: ua }, maxTouchPoints: { value: 5 }, standalone: { value: standalone } }));
};
const card = (props: Partial<React.ComponentProps<typeof AppCard>> = {}) => <AppCard words={APP_WORDS} signInOn v2 counted {...props} />;
const wait = (ms = 1600) => act(() => vi.advanceTimersByTimeAsync(ms));
/** Lets closing and opening finish: jsdom draws frames from the clock held still, Motion counts real time. */
const settle = async () => {
  for (let i = 0; i < 30; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20);
      await new Promise((done) => setTimeout(done, 15));
    });
  }
};
const offered = () => screen.queryByRole("complementary", { name: APP_WORDS.title });

/** Opens one page, then goes to another. */
async function second(path: string, props = {}) {
  nav.path = "/";
  const view = render(card(props));
  await wait();
  nav.path = path;
  view.rerender(card(props));
  await wait();
  return view;
}

// One clock for the whole file: changed between tests, it would drop a frame Motion is still waiting for.
beforeAll(() => void vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] }));
afterAll(() => void vi.useRealTimers());

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    if (!init.method) return Promise.resolve(Response.json({ systems: account.systems }));
    const body = JSON.parse(String(init.body)) as { did?: string; system?: string; events?: unknown };
    if (!body.events) answers(body.did ?? `account ${body.system}`);
    return Promise.resolve(new Response(null, { status: 204 }));
  });
  sessionStorage.clear();
  answers.mockClear();
  account.systems = [];
  be(IOS_27);
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "");
  for (const name of [...Object.values(APP_COOKIE), "nv_ah"]) document.cookie = `${name}=; Max-Age=0`;
  window.nvOffer = undefined;
  vi.unstubAllGlobals();
});

describe("AppCard", () => {
  it("waits for the second page, then offers itself without taking the focus", async () => {
    nav.path = "/";
    const view = render(card());
    await wait(5000);
    expect(offered()).toBeNull();
    nav.path = "/shop";
    view.rerender(card());
    expect(offered()).toBeNull();
    await wait();
    expect(offered()).not.toBeNull();
    expect(document.body).toHaveFocus();
    expect(answers.mock.calls).toEqual([["shown"]]);
  });

  it.each(["/checkout", "/bag", "/sign-in", "/orders/NRV-1", "/track", "/search", "/s/abc"])("never shows on %s", async (path) => {
    await second(path);
    expect(offered()).toBeNull();
  });

  it.each([
    ["the card rests", () => void (document.cookie = `${APP_COOKIE.card}=rest`)],
    ["it was shown this visit", () => void (document.cookie = `${APP_COOKIE.shown}=1`)],
    ["the shopper is inside Instagram", () => be(INSTAGRAM)],
    ["a computer browser made no offer", () => be(CHROME)],
  ])("stays away when %s", async (_n, before) => {
    before();
    await second("/shop");
    expect(offered()).toBeNull();
    expect(answers).not.toHaveBeenCalled();
  });

  it("gives way to a page not found or an open sheet, and comes once it is gone", async () => {
    const busy = document.createElement("div");
    busy.setAttribute("data-no-app-card", "");
    document.body.append(busy);
    await second("/products/nothing-here");
    expect(offered()).toBeNull();
    busy.remove();
    await wait();
    expect(offered()).not.toBeNull();
  });

  it("another tab's answer counts at once", async () => {
    nav.path = "/";
    const view = render(card());
    nav.path = "/shop";
    view.rerender(card());
    await wait(500);
    document.cookie = `${APP_COOKIE.card}=rest`;
    await wait();
    expect(offered()).toBeNull();
  });

  it("leaves with the page when ignored", async () => {
    const view = await second("/shop");
    nav.path = "/journal";
    document.cookie = `${APP_COOKIE.shown}=1`;
    view.rerender(card());
    await settle();
    expect(offered()).toBeNull();
  });

  it("ignored on one page, Back to it does not bring it again", async () => {
    const view = await second("/shop");
    document.cookie = `${APP_COOKIE.shown}=1`;
    for (const path of ["/journal", "/shop"]) {
      nav.path = path;
      view.rerender(card());
      await settle();
    }
    expect(offered()).toBeNull();
  });

  it("waits while the shopper types, and is not counted as shown", async () => {
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    await second("/shop");
    expect(offered()).toBeNull();
    expect(answers).not.toHaveBeenCalled();
    field.remove();
    await wait();
    expect(offered()).not.toBeNull();
  });

  it("Not now, the cross and Esc put it to rest; I have added it for longer", async () => {
    for (const [tap, did] of [
      [() => fireEvent.click(screen.getByRole("button", { name: APP_WORDS.later })), "later"],
      [() => fireEvent.click(screen.getByRole("button", { name: APP_WORDS.close })), "later"],
      [() => fireEvent.keyDown(screen.getByRole("button", { name: APP_WORDS.close }), { key: "Escape" }), "later"],
      [() => fireEvent.click(screen.getByRole("button", { name: APP_WORDS.added })), "added"],
    ] as const) {
      sessionStorage.clear();
      answers.mockClear();
      const view = await second("/shop");
      tap();
      await settle();
      expect(offered()).toBeNull();
      expect(answers.mock.calls).toEqual([["shown"], [did]]);
      view.unmount();
    }
  });

  it("Show me how opens this iPhone's own steps", async () => {
    await second("/shop");
    fireEvent.click(screen.getByRole("button", { name: APP_WORDS.show }));
    await settle();
    expect(screen.getByRole("dialog")).toHaveTextContent(APP_WORDS.menu_27);
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    expect(answers).toHaveBeenLastCalledWith("later");
  });

  it("Add asks with the browser's own box, and remembers either answer", async () => {
    be(CHROME);
    for (const [outcome, did] of [["accepted", "added"], ["dismissed", "later"]] as const) {
      sessionStorage.clear();
      const prompt = vi.fn(async () => {});
      window.nvOffer = Object.assign(new Event("beforeinstallprompt"), { prompt, userChoice: Promise.resolve({ outcome }) });
      const view = await second("/shop");
      const add = screen.getByRole("button", { name: APP_WORDS.add });
      fireEvent.click(add);
      fireEvent.click(add);
      await settle();
      expect(prompt).toHaveBeenCalledOnce();
      // The second tap opens nothing behind the browser's box and answers nothing.
      expect(answers.mock.calls.slice(-2)).toEqual([["shown"], [did]]);
      expect(screen.queryByRole("dialog")).toBeNull();
      view.unmount();
    }
  });

  it("inside the app it only offers to sign in, once, and keeps where the shopper was", async () => {
    be(IOS_27, true);
    nav.path = "/shop";
    const { unmount } = render(card());
    await wait();
    expect(offered()).toBeNull();
    expect(screen.getByRole("link", { name: APP_WORDS.signin_button })).toHaveAttribute("href", "/sign-in?next=%2Fshop");
    expect(answers.mock.calls).toEqual([["opened"], ["offered"]]);
    unmount();
    document.cookie = `${APP_COOKIE.app}=2`;
    render(card());
    await wait();
    expect(screen.queryByRole("link", { name: APP_WORDS.signin_button })).toBeNull();
  });

  it("signed in, the app keeps this device on the account, once", async () => {
    be(IOS_27, true);
    document.cookie = "nv_ah=abc123";
    const view = render(card());
    nav.path = "/shop";
    view.rerender(card());
    await wait();
    expect(answers.mock.calls).toEqual([["opened"], ["account iphone"]]);
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("stays away in Safari when the account opens the app on this kind of device", async () => {
    account.systems = ["iphone"];
    document.cookie = "nv_ah=abc123";
    await second("/shop");
    expect(offered()).toBeNull();
    expect(answers).not.toHaveBeenCalled();
  });

  it("inside the app with sign in closed, it says nothing", async () => {
    be(IOS_27, true);
    render(card({ signInOn: false }));
    await wait();
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});

describe("AppButton", () => {
  const both = (props = {}) => (
    <>
      <AppButton words={APP_WORDS} className="" />
      {card(props)}
    </>
  );
  const link = () => screen.getByRole("button", { name: APP_WORDS.link_phone });

  it("opens the steps even while the card rests", async () => {
    document.cookie = `${APP_COOKIE.card}=rest`;
    render(both());
    fireEvent.click(link());
    await settle();
    expect(screen.getByRole("dialog")).toHaveTextContent(APP_WORDS.menu_27);
    expect(answers.mock.calls).toEqual([["later"]]);
  });

  it("takes the card away when it is used while the card shows", async () => {
    nav.path = "/";
    const view = render(both());
    await wait();
    nav.path = "/shop";
    view.rerender(both());
    await wait();
    expect(offered()).not.toBeNull();
    fireEvent.click(link());
    await settle();
    expect(screen.queryByRole("complementary", { hidden: true })).toBeNull();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("in the private preview it opens the steps and nothing is remembered", async () => {
    nav.path = "/";
    const view = render(both({ counted: false }));
    await wait();
    nav.path = "/shop";
    view.rerender(both({ counted: false }));
    await wait();
    expect(offered()).toBeNull();
    fireEvent.click(link());
    await settle();
    fireEvent.click(screen.getByRole("button", { name: APP_WORDS.added }));
    expect(answers).not.toHaveBeenCalled();
  });

  it("is gone inside the app", () => {
    be(IOS_27, true);
    render(<AppButton words={APP_WORDS} className="" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
