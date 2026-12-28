"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { z } from "zod";

import { ButtonIcon } from "@/components/shared/button-icon";
import { SOLID_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { TextField, WordsField } from "@/components/shared/text-field";
import { sendAccount } from "@/features/account/send";
import { HONEYPOT } from "@/lib/analytics/ids-people";
import { MAX_TICKET_WORDS } from "@/lib/api/checkout";
import { duration, ease } from "@/lib/motion";

const EMPTY = { name: "", email: "", body: "", [HONEYPOT]: "" };
type Values = typeof EMPTY;

/** A robot's answer names no ticket. */
const answerSchema = z.object({ ticket: z.string().default("") });

/**
 * Ask us a question (G4), on the contact page: a name, an email and the question, from anyone. The ticket number
 * shows at once and comes by email, and the reply goes to that email.
 */
export function QuestionForm() {
  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState<{ ticket: string; email: string } | null>(null);
  const still = useReducedMotion() ?? false;
  const wordsId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  // The thank you takes the keyboard focus, so a keyboard shopper is not left on a button that went.
  const focusDone = useCallback((el: HTMLParagraphElement | null) => el?.focus({ preventScroll: true }), []);
  // After the store marks fields, the first one takes the focus, so a phone scrolls to it and a screen reader reads it.
  const showFirst = useRef(false);
  useEffect(() => {
    if (!showFirst.current) return;
    showFirst.current = false;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);
  const set = (name: keyof Values, v: string) => {
    setValues((s) => ({ ...s, [name]: v }));
    setErrors((e) => (e[name] ? { ...e, [name]: "" } : e));
  };

  const ask = async () => {
    if (pending) return;
    setPending(true);
    setProblem("");
    const res = await sendAccount("POST", "/api/questions", values);
    setPending(false);
    if (!res.ok) {
      showFirst.current = Boolean(res.fields);
      setErrors(res.fields ?? {});
      setProblem(res.fields ? "" : res.message);
      return;
    }
    setSent({ ticket: answerSchema.safeParse(res.body).data?.ticket ?? "", email: values.email.trim() });
    setErrors({});
    // The name and email stay for another question; the question itself is with us.
    setValues((s) => ({ ...s, body: "" }));
  };

  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={sent ? "done" : "form"}
          initial={still ? { opacity: 0 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: duration.fast } }}
          transition={{ duration: duration.base, ease }}
        >
          {sent ? (
            <div className="flex flex-col items-start gap-2">
              <p ref={focusDone} tabIndex={-1} className="font-luxe text-2xl text-balance text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
                Your question is with us.
              </p>
              <p className="text-sm leading-relaxed text-pretty break-words text-muted-foreground">
                We reply within 48 hours, to {sent.email}.{sent.ticket ? ` Your question is number ${sent.ticket}.` : ""}
              </p>
              <button type="button" className={TEXT_BUTTON} onClick={() => setSent(null)}>
                <ButtonIcon label="Ask another question" />
                Ask another question
              </button>
            </div>
          ) : (
            <form
              ref={formRef}
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void ask();
              }}
              className="relative flex flex-col gap-5"
            >
              <TextField name="name" label="Your name" value={values.name} set={set} error={errors.name} autoComplete="name" maxLength={100} />
              <TextField name="email" label="Email" type="email" value={values.email} set={set} error={errors.email} autoComplete="email" inputMode="email" maxLength={254} />
              <WordsField
                id={wordsId}
                label="Your question"
                value={values.body}
                onChange={(v) => set("body", v)}
                disabled={pending}
                max={MAX_TICKET_WORDS}
                error={errors.body}
                hint="If it is about an order, add its number."
              />
              {/* A hidden field only a robot fills in, out of reach of shoppers, browsers and password managers (as on Notify me). */}
              <div aria-hidden inert className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <input type="text" name={HONEYPOT} tabIndex={-1} autoComplete="off" data-1p-ignore data-lpignore="true" data-form-type="other" value={values[HONEYPOT]} onChange={(e) => set(HONEYPOT, e.target.value)} />
              </div>
              {problem ? (
                <p role="alert" className="text-sm text-destructive">
                  {problem}
                </p>
              ) : null}
              <button type="submit" disabled={pending} aria-busy={pending} className={`${SOLID_BUTTON} sm:w-auto sm:self-start`}>
                <ButtonIcon label={pending ? "Sending" : "Send"} />
                {pending ? "Sending" : "Send"}
              </button>
            </form>
          )}
        </m.div>
      </AnimatePresence>
    </LazyMotion>
  );
}
