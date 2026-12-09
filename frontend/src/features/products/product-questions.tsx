import { ChevronDown } from "lucide-react";

import { Markdown } from "@/components/shared/markdown";

/**
 * The questions shoppers ask about this piece, each opening to its answer (written in Mission Control). The answers
 * are in the page for search engines and AI assistants too, and in its structured data. Nothing shows when none.
 */
export function ProductQuestions({ questions }: { questions: { question: string; answer: string }[] }) {
  if (questions.length === 0) return null;
  return (
    <section aria-labelledby="questions-heading" className="flex max-w-prose flex-col gap-3 border-t border-border pt-8">
      <h2 id="questions-heading" className="tracking-label text-[0.7rem] uppercase text-foreground">
        Questions
      </h2>
      <QuestionList questions={questions} />
    </section>
  );
}

/** Each question opening to its answer, for the block above and for the new store's Questions tab. */
export function QuestionList({ questions }: { questions: { question: string; answer: string }[] }) {
  return (
    <div className="divide-y divide-border border-b border-border">
      {questions.map((q, i) => (
        <details key={i} className="group">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            {q.question}
            <ChevronDown aria-hidden strokeWidth={1.5} className="size-4 shrink-0 text-muted-foreground transition-transform duration-(--duration-base) ease-(--ease-soft) group-open:rotate-180" />
          </summary>
          <Markdown text={q.answer} className="pb-4 text-sm leading-relaxed text-pretty text-muted-foreground" />
        </details>
      ))}
    </div>
  );
}
