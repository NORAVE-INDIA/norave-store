import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

import { BrowserBar } from "./browser-bar";

const root = document.documentElement;
const icons = () => [...document.querySelectorAll('link[rel="icon"]')].map((l) => l.getAttribute("href"));
const side = (s: string) => act(async () => root.setAttribute("data-side", s));

afterEach(() => {
  root.removeAttribute("data-side");
  document.head.innerHTML = "";
});

describe("the browser tab's diamond", () => {
  it("is hers on the women's side, stays last when Next adds the head's own again, and goes on the men's", async () => {
    document.head.innerHTML = '<link rel="icon" href="/favicon.ico"><link rel="icon" href="/icon.svg">';
    render(<BrowserBar />);
    expect(icons()).toEqual(["/favicon.ico", "/icon.svg"]);
    await side("women");
    expect(icons()).toEqual(["/favicon.ico", "/icon.svg", "/brand/women/icon.svg"]);
    await act(async () => document.head.insertAdjacentHTML("beforeend", '<link rel="icon" href="/icon.svg?new">'));
    expect(icons().at(-1)).toBe("/brand/women/icon.svg");
    await side("men");
    expect(icons()).toEqual(["/favicon.ico", "/icon.svg", "/icon.svg?new"]);
  });
});
