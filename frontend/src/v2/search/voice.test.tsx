import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loudness } from "./voice-ring";
import { MicButton, useVoice, type Voice, VoiceEnd, type VoicePhase } from "./voice";

// Stand ins for the microphone, the recorder and the audio reading. `amp` is how loud the room is now (0 to 127).
let amp = 72;
let recorderBreaks = false;
let clock = 0;
const recorders: FakeRecorder[] = [];
class FakeRecorder {
  static isTypeSupported = (t: string) => t === "audio/webm;codecs=opus";
  state = "inactive";
  mimeType = "audio/webm;codecs=opus";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor() {
    if (recorderBreaks) throw new DOMException("no", "NotSupportedError");
    recorders.push(this);
  }
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["opus"], { type: this.mimeType }) });
    this.onstop?.();
  }
}
class FakeContext {
  state = "running";
  resume = () => Promise.resolve();
  close = () => Promise.resolve();
  createMediaStreamSource = () => ({ connect: () => undefined });
  createAnalyser = () => ({
    fftSize: 256,
    frequencyBinCount: 128,
    smoothingTimeConstant: 0,
    getByteTimeDomainData: (a: Uint8Array) => a.fill(128 + amp),
    getByteFrequencyData: (a: Uint8Array) => a.fill(amp * 2),
  });
}
const stopped = vi.fn();
const getUserMedia = vi.fn(() => Promise.resolve({ getTracks: () => [{ stop: stopped }] }));
const posts: FormData[] = [];
let answer: { status: number; body: unknown } = { status: 200, body: { text: "Brown felt hat." } };

function Harness({ onDone, words = "" }: { onDone: (t: string) => void; words?: string }) {
  const field = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(words);
  const voice = useVoice({ field, onText: setText, onDone });
  return (
    <>
      <input ref={field} aria-label="Search the store" placeholder={voice.hint} value={text} readOnly />
      <MicButton voice={voice} />
      <button
        type="button"
        onClick={() => {
          voice.cancel();
          setText("");
        }}
      >
        Clear
      </button>
    </>
  );
}
const field = () => screen.getByRole("textbox");
const tick = (ms: number) =>
  act(() => {
    clock += ms;
    vi.advanceTimersByTime(ms);
  });

describe("search by voice, recorded and heard by the store", () => {
  beforeEach(() => {
    amp = 72;
    recorderBreaks = false;
    stopped.mockClear();
    clock = 0;
    recorders.length = 0;
    posts.length = 0;
    answer = { status: 200, body: { text: "Brown felt hat." } };
    vi.useFakeTimers();
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    vi.stubGlobal("AudioContext", FakeContext);
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) => {
        if (init?.method === "POST") posts.push(init.body as FormData);
        const res = init?.method === "POST" ? answer : { status: 200, body: { ready: true } };
        return Promise.resolve(new Response(JSON.stringify(res.body), { status: res.status }));
      }),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (window as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
  });

  const start = async (onDone = vi.fn(), words = "") => {
    render(<Harness onDone={onDone} words={words} />);
    // The page asks once whether the store can hear.
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Search by voice" }));
    await act(async () => {});
    return onDone;
  };

  it("records, stops when the shopper goes quiet, and searches with the words Groq heard", async () => {
    const onDone = await start();
    expect(field()).toHaveAttribute("placeholder", "Listening…");
    expect(screen.getByRole("button", { name: "Stop listening" })).toBeInTheDocument();
    tick(500);
    amp = 0;
    // A pause to think is not the end.
    tick(1500);
    expect(stopped).not.toHaveBeenCalled();
    tick(700);
    expect(stopped).toHaveBeenCalled();
    await act(async () => {});
    expect(posts).toHaveLength(1);
    expect((posts[0].get("audio") as Blob).type).toBe("audio/webm;codecs=opus");
    // The full stop Whisper adds is dropped.
    expect(onDone).toHaveBeenCalledWith("Brown felt hat");
    expect(screen.getByRole("button", { name: "Search by voice" })).toBeInTheDocument();
  });

  it("a second tap stops the take at once", async () => {
    const onDone = await start();
    tick(600);
    fireEvent.click(screen.getByRole("button", { name: "Stop listening" }));
    await act(async () => {});
    expect(onDone).toHaveBeenCalledWith("Brown felt hat");
  });

  it("a soft voice in a quiet room still counts", async () => {
    amp = 0;
    const onDone = await start();
    tick(700);
    amp = 3;
    tick(600);
    amp = 0;
    tick(2200);
    await act(async () => {});
    expect(onDone).toHaveBeenCalledWith("Brown felt hat");
  });

  it("a mic that cannot be recorded is let go, and the browser listens from the next tap", async () => {
    recorderBreaks = true;
    await start();
    expect(stopped).toHaveBeenCalled();
    expect(field()).toHaveAttribute("placeholder", "Try again, or type it");
    const listen = vi.fn();
    Object.assign(window, { webkitSpeechRecognition: class { start = listen; stop() {} abort() {} } });
    fireEvent.click(screen.getByRole("button", { name: "Search by voice" }));
    expect(listen).toHaveBeenCalled();
  });

  it("only the room heard: nothing is sent, and the field says so", async () => {
    amp = 0;
    const onDone = await start();
    tick(5200);
    expect(stopped).not.toHaveBeenCalled();
    tick(3000);
    await act(async () => {});
    expect(posts).toHaveLength(0);
    expect(onDone).not.toHaveBeenCalled();
    expect(field()).toHaveAttribute("placeholder", "Nothing heard, try again");
  });

  it("empties the field at the tap, so what the mic says there is seen over earlier words", async () => {
    getUserMedia.mockImplementationOnce(() => Promise.reject(new DOMException("no", "NotAllowedError")));
    await start(vi.fn(), "belt");
    expect(field()).toHaveValue("");
    expect(field()).toHaveAttribute("placeholder", "Allow the mic to search");
  });

  it("a mic busy for a moment keeps the store's hearing: the next tap records again", async () => {
    getUserMedia.mockImplementationOnce(() => Promise.reject(new DOMException("busy", "NotReadableError")));
    await start();
    expect(field()).toHaveAttribute("placeholder", "Try again, or type it");
    const listen = vi.fn();
    Object.assign(window, { webkitSpeechRecognition: class { start = listen; stop() {} abort() {} } });
    fireEvent.click(screen.getByRole("button", { name: "Search by voice" }));
    await act(async () => {});
    expect(listen).not.toHaveBeenCalled();
    expect(recorders).toHaveLength(1);
  });

  it("says in the field when the microphone is not allowed", async () => {
    getUserMedia.mockImplementationOnce(() => Promise.reject(new DOMException("no", "NotAllowedError")));
    await start();
    expect(field()).toHaveAttribute("placeholder", "Allow the mic to search");
    expect(recorders).toHaveLength(0);
  });

  const listenNext = async () => {
    const listen = vi.fn();
    Object.assign(window, { webkitSpeechRecognition: class { start = listen; stop() {} abort() {} } });
    fireEvent.click(screen.getByRole("button", { name: "Search by voice" }));
    await act(async () => {});
    return listen;
  };

  it.each([
    ["Groq switched off", 503, "VOICE_OFF"],
    ["Groq out of credit or over its limit", 503, "VOICE_BUSY"],
    ["the store's own minute used up", 429, "RATE_LIMITED"],
  ])("%s: the browser's own listening takes over from the next tap", async (_, status, code) => {
    answer = { status, body: { error: { code, message: "no" } } };
    const onDone = await start();
    tick(600);
    fireEvent.click(screen.getByRole("button", { name: "Stop listening" }));
    await act(async () => {});
    expect(onDone).not.toHaveBeenCalled();
    expect(field()).toHaveAttribute("placeholder", "Tap the mic once more");
    expect(await listenNext()).toHaveBeenCalled();
    expect(recorders).toHaveLength(1);
  });

  it("cleared while the browser listens: the mic stops and the words heard never come back", async () => {
    // A browser that cannot record listens by itself, filling the field as words come.
    vi.stubGlobal("MediaRecorder", undefined);
    let heard: ((e: { results: unknown }) => void) | null = null;
    let ended: (() => void) | null = null;
    const aborted = vi.fn();
    Object.assign(window, {
      webkitSpeechRecognition: class {
        set onresult(f: typeof heard) {
          heard = f;
        }
        set onend(f: typeof ended) {
          ended = f;
        }
        start() {}
        stop() {}
        abort() {
          aborted();
        }
      },
    });
    const onDone = await start();
    const say = (words: string) => act(() => heard?.({ results: { length: 1, 0: { isFinal: false, 0: { transcript: words } } } }));
    say("hello how are you");
    expect(field()).toHaveValue("hello how are you");
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(aborted).toHaveBeenCalled();
    // The browser may still hand over a last result, and then end.
    say("hello how are you");
    act(() => ended?.());
    tick(3000);
    expect(field()).toHaveValue("");
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Search by voice" })).toBeInTheDocument();
  });

  it("cleared while the browser asks to allow the mic: once allowed, it does not record", async () => {
    type Stream = { getTracks: () => { stop: typeof stopped }[] };
    let allow: (s: Stream) => void = () => undefined;
    getUserMedia.mockImplementationOnce(() => new Promise<Stream>((r) => (allow = r)));
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await act(async () => allow({ getTracks: () => [{ stop: stopped }] }));
    expect(stopped).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Search by voice" })).toBeInTheDocument();
    tick(3000);
    expect(posts).toHaveLength(0);
  });

  it("cleared while recording or while the store reads the words: nothing is searched", async () => {
    const onDone = await start();
    tick(600);
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await act(async () => {});
    expect(stopped).toHaveBeenCalled();
    expect(posts).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Search by voice" })).toBeInTheDocument();
    // Again, this time cleared once the recording is on its way to the store.
    fireEvent.click(screen.getByRole("button", { name: "Search by voice" }));
    await act(async () => {});
    tick(600);
    fireEvent.click(screen.getByRole("button", { name: "Stop listening" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await act(async () => {});
    expect(onDone).not.toHaveBeenCalled();
    expect(field()).toHaveValue("");
    expect(field()).toHaveAttribute("placeholder", "");
  });

  it("Groq down a moment: asks to try again, and the next tap records again", async () => {
    answer = { status: 503, body: { error: { code: "UNAVAILABLE", message: "no" } } };
    await start();
    tick(600);
    fireEvent.click(screen.getByRole("button", { name: "Stop listening" }));
    await act(async () => {});
    expect(field()).toHaveAttribute("placeholder", "Try again, or type it");
    expect(await listenNext()).not.toHaveBeenCalled();
    expect(recorders).toHaveLength(2);
  });
});

describe("how loud the voice is", () => {
  it("is full with a voice and nothing in a quiet room", () => {
    expect(loudness(new Uint8Array(128).fill(200))).toBe(1);
    expect(loudness(new Uint8Array(128))).toBe(0);
  });
});

describe("the orb over the search button", () => {
  const voiceIn = (phase: VoicePhase): Voice => ({ phase, hint: "", ear: null, toggle: vi.fn(), cancel: vi.fn() });
  const End = ({ voice }: { voice: Voice }) => (
    <VoiceEnd voice={voice}>
      <button type="submit" aria-label="Search" />
    </VoiceEnd>
  );
  it("covers the search button while listening, then gives it and the mic back", () => {
    const { rerender } = render(<End voice={voiceIn("listening")} />);
    // Only the orb is in reach: the mic's place and the covered button are out of the way.
    expect(screen.getByRole("button", { name: "Stop listening" })).toHaveFocus();
    // The test browser does not act on inert, so it is checked as the attribute browsers hide it by.
    expect(screen.getByRole("button", { name: "Search" }).closest("[inert]")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Search by voice" })).toBeNull();
    rerender(<End voice={voiceIn("idle")} />);
    expect(screen.getByRole("button", { name: "Search" }).closest("[inert]")).toBeNull();
    // The focus the orb held goes back to the mic, never lost on the page.
    expect(screen.getByRole("button", { name: "Search by voice" })).toHaveFocus();
  });
});
