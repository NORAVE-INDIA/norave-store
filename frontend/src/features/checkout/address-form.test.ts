import { describe, expect, it } from "vitest";

import { fromAddress } from "./address-form";

// The fields /api/addresses takes; it refuses any other, so editing a saved address must send only these.
const TAKEN = ["id", "full_name", "phone", "line1", "line2", "landmark", "city", "state_code", "pincode", "note", "gstin", "make_default"];

describe("editing a saved address", () => {
  it("sends only the fields the store takes back", () => {
    const saved = { id: "a1", full_name: "Asha Rao", phone: "+919876543210", line1: "12 Hill Road", line2: "", landmark: "", city: "Pune", state_code: "27", pincode: "411001", note: "", gstin: "", is_default: true };
    const body = { ...fromAddress(saved), id: saved.id };
    expect(Object.keys(body).every((k) => TAKEN.includes(k))).toBe(true);
    expect(body.phone).toBe("9876543210");
    expect(body.make_default).toBe(true);
  });
});
