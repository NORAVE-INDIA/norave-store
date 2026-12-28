import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { QuestionForm } from "./question-form";

function replies(...list: { status: number; body: unknown }[]) {
  const f = vi.fn();
  for (const r of list) f.mockResolvedValueOnce({ ok: r.status < 300, status: r.status, json: async () => r.body });
  vi.stubGlobal("fetch", f);
  return f;
}
const send = () => userEvent.click(screen.getByRole("button", { name: "Send" }));

afterEach(() => vi.unstubAllGlobals());

describe("Ask us a question", () => {
  it("sends the question, names its number and where the reply goes, and keeps the name for another", async () => {
    const f = replies({ status: 200, body: { ticket: "T-1042" } });
    const { container } = render(<QuestionForm />);
    await userEvent.type(screen.getByLabelText("Your name"), "Asha");
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.type(screen.getByLabelText("Your question"), "Is the brim wide?");
    await send();
    expect(await screen.findByText("Your question is with us.")).toHaveFocus();
    expect(screen.getByText(/asha@example\.com/)).toHaveTextContent("T-1042");
    expect(f.mock.calls[0][0]).toBe("/api/questions");
    expect(JSON.parse(f.mock.calls[0][1].body as string)).toEqual({ name: "Asha", email: "asha@example.com", body: "Is the brim wide?", nv_hp_x: "" });
    await userEvent.click(screen.getByRole("button", { name: "Ask another question" }));
    expect(await screen.findByLabelText("Your name")).toHaveValue("Asha");
    expect(screen.getByLabelText("Your question")).toHaveValue("");
    // The robot's field is out of reach of the keyboard and of screen readers.
    expect(container.querySelector('input[name="nv_hp_x"]')?.closest("[inert]")).not.toBeNull();
  });

  it("marks what to fix, takes the shopper to the first and clears each as it is typed", async () => {
    replies({ status: 400, body: { error: { code: "VALIDATION", message: "x", fields: { email: "Please enter a full email address.", body: "Please write your question." } } } });
    render(<QuestionForm />);
    await send();
    const email = await screen.findByLabelText("Email");
    await waitFor(() => expect(email).toHaveFocus());
    expect(email).toHaveAccessibleDescription("Please enter a full email address.");
    expect(screen.getByLabelText("Your question")).toHaveAttribute("aria-invalid", "true");
    await userEvent.type(email, "a");
    expect(email).not.toHaveAttribute("aria-invalid");
  });

  it("keeps what was typed when it did not go through", async () => {
    replies({ status: 503, body: { error: { code: "UNAVAILABLE", message: "Please try again." } } });
    render(<QuestionForm />);
    await userEvent.type(screen.getByLabelText("Your question"), "Hello");
    await send();
    expect(await screen.findByRole("alert")).toHaveTextContent("Please try again.");
    expect(screen.getByLabelText("Your question")).toHaveValue("Hello");
  });
});
