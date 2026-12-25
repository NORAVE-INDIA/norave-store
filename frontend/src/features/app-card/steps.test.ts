import { describe, expect, it } from "vitest";

import { stepsFor } from "./steps";

const words = (...a: Parameters<typeof stepsFor>) => stepsFor(...a).steps.map((s) => s.word);

describe("stepsFor", () => {
  it("follows iOS 27 and 26 as Safari shows them, and points at their first button", () => {
    expect(words("iphone-27", "iphone")).toEqual(["menu_27", "share", "more", "add_row", "web_app", "confirm"]);
    expect(stepsFor("iphone-27", "iphone").corner).toBe("bottom-left");
    expect(words("iphone-26", "iphone")[0]).toBe("menu_26");
    expect(stepsFor("iphone-26", "iphone").corner).toBe("bottom-right");
  });
  it("leaves out what older iPhones do not have", () => {
    expect(words("iphone-18", "iphone")).toEqual(["share", "add_row", "confirm"]);
  });
  it("sends a browser that cannot add to one that can, with the address to copy", () => {
    expect(stepsFor("in-app", "iphone")).toMatchObject({ copy: true, tips: ["open_safari"] });
    expect(stepsFor("in-app", "android")).toMatchObject({ copy: true, tips: [] });
    expect(stepsFor("ios-other", "iphone")).toMatchObject({ copy: true });
  });
  it("has the steps by hand when the browser's own offer does not open", () => {
    expect(words("offer", "android")).toEqual(["android"]);
    expect(words("offer", "windows")).toEqual(["computer"]);
  });
});
