import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MessageChoices } from "./message-choices";

afterEach(() => vi.unstubAllGlobals());

const answer = (status: number, body: unknown) => vi.fn().mockResolvedValue({ ok: status < 300, status, json: async () => body });

describe("Message choices", () => {
  it("saves offers on the tap with the words shown, and says order updates stay on", async () => {
    const user = userEvent.setup();
    const fetchMock = answer(200, {});
    vi.stubGlobal("fetch", fetchMock);
    render(<MessageChoices batchEmails offersEmails={false} />);
    expect(screen.getByText("Order updates are always on")).toBeInTheDocument();
    expect(screen.getByLabelText(/Email me when a new batch opens/)).toBeChecked();
    const offers = screen.getByLabelText(/Email me about offers/);
    expect(offers).not.toBeChecked();
    await user.click(offers);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe("/api/account");
    expect(init.method).toBe("PATCH");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ offers_emails: true, place: "account" });
    expect(body.words).toMatch(/^Email me about offers\. Now and then/);
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
    expect(offers).toBeChecked();
  });

  it("turns the box back with the reason when the save fails", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", answer(503, { error: { code: "UNAVAILABLE", message: "We could not save that just now." } }));
    render(<MessageChoices batchEmails offersEmails={false} />);
    const batches = screen.getByLabelText(/Email me when a new batch opens/);
    await user.click(batches);
    expect(await screen.findByRole("alert")).toHaveTextContent("We could not save that just now.");
    expect(batches).toBeChecked();
  });
});
