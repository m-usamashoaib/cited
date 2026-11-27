"use client";

import { Fragment, type ReactNode } from "react";
import type { Source } from "@/lib/answer";

type Props = {
  text: string;
  sources: Source[];
  onCite: (source: Source) => void;
};

/**
 * Renders the small Markdown subset the model is asked to use (paragraphs,
 * bullet and numbered lists, bold) and turns [n] markers into page chips.
 * Builds React nodes directly, so model output is never injected as HTML.
 */
export function AnswerText({ text, sources, onCite }: Props) {
  const byN = new Map(sources.map((s) => [s.n, s]));

  const inline = (line: string, key: string): ReactNode[] =>
    line.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|\[\d+\])/g).map((part, i) => {
      const k = `${key}-${i}`;
      const bold = part.match(/^\*\*([^*]+)\*\*$/);
      if (bold) return <strong key={k} className="font-semibold text-ink">{bold[1]}</strong>;
      const italic = part.match(/^\*([^*]+)\*$/);
      if (italic) return <em key={k}>{italic[1]}</em>;
      const cite = part.match(/^\[(\d+)\]$/);
      if (cite) {
        const source = byN.get(Number(cite[1]));
        if (!source) return null; // drop markers that don't match a real excerpt
        return (
          <button
            key={k}
            type="button"
            onClick={() => onCite(source)}
            className="mx-0.5 inline-flex -translate-y-px items-center rounded-md border border-accent/25 bg-accent-soft px-1.5 py-px align-middle font-mono text-[11px] font-medium leading-4 text-accent transition hover:border-accent hover:bg-accent hover:text-white"
            title={`Open page ${source.page}`}
          >
            p.{source.page}
          </button>
        );
      }
      return <Fragment key={k}>{part}</Fragment>;
    });

  const blocks: ReactNode[] = [];
  const lines = text.split("\n");
  let list: { ordered: boolean; items: string[] } | null = null;

  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    blocks.push(
      <Tag key={`l${blocks.length}`} className={`space-y-1.5 pl-5 ${list.ordered ? "list-decimal" : "list-disc"} marker:text-muted`}>
        {list.items.map((item, i) => (
          <li key={i}>{inline(item, `l${blocks.length}-${i}`)}</li>
        ))}
      </Tag>,
    );
    list = null;
  };

  lines.forEach((raw, i) => {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      const ordered = Boolean(numbered);
      if (list && list.ordered !== ordered) flush();
      list ??= { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]);
      return;
    }
    flush();
    if (!line.trim()) return;
    const heading = line.match(/^#{1,4}\s+(.*)$/);
    blocks.push(
      heading ? (
        <p key={`p${i}`} className="font-semibold text-ink">{inline(heading[1], `h${i}`)}</p>
      ) : (
        <p key={`p${i}`}>{inline(line, `p${i}`)}</p>
      ),
    );
  });
  flush();

  return <div className="space-y-3">{blocks}</div>;
}

/** Sources the answer actually cited, in citation order, one per excerpt. */
export function citedSources(text: string, sources: Source[]): Source[] {
  const seen = new Set<number>();
  const out: Source[] = [];
  for (const m of text.matchAll(/\[(\d+)\]/g)) {
    const n = Number(m[1]);
    const s = sources.find((x) => x.n === n);
    if (s && !seen.has(n)) {
      seen.add(n);
      out.push(s);
    }
  }
  return out;
}
