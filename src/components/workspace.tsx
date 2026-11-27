"use client";

import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import type { Source } from "@/lib/answer";
import type { PublicDocument } from "@/lib/ingest";
import type { AskEvent } from "@/app/api/ask/route";
import { AnswerText, citedSources } from "./answer-text";

type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  sources?: Source[];
  status?: "thinking" | "streaming" | "done" | "error";
};

type Viewer = { doc: PublicDocument; page: number; source?: Source };

const SUGGESTIONS = [
  "Summarize this document in five bullet points",
  "What are the main recommendations?",
  "Who is this document written for?",
];

const uid = () => Math.random().toString(36).slice(2);

export function Workspace({ githubUrl }: { githubUrl: string }) {
  const [docs, setDocs] = useState<PublicDocument[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [threads, setThreads] = useState<Record<string, Message[]>>({});
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  const selected = docs?.find((d) => d.id === selectedId) ?? null;
  const messages = (selectedId && threads[selectedId]) || [];
  const busy = messages.some((m) => m.status === "thinking" || m.status === "streaming");

  useEffect(() => {
    fetch("/api/documents")
      .then((r) => r.json())
      .then(({ documents }: { documents: PublicDocument[] }) => {
        setDocs(documents);
        // Open the newest upload, or else the first sample.
        const first = documents.find((d) => !d.sample) ?? documents[0];
        if (first) setSelectedId(first.id);
      })
      .catch(() => setNotice("Couldn't load documents. Refresh to try again."));
  }, []);

  const selectDoc = (id: string) => {
    setSelectedId(id);
    setViewer(null);
    setMenuOpen(false);
  };

  const upload = async (file: File) => {
    setNotice(null);
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
      setNotice("Only PDF files are supported.");
      return;
    }
    setUploading(file.name);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/documents", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Upload failed. Please try again.");
      const doc = data.document as PublicDocument;
      setDocs((d) => [doc, ...(d ?? [])]);
      selectDoc(doc.id);
    } catch (err) {
      setNotice((err as Error).message);
    } finally {
      setUploading(null);
    }
  };

  const remove = async (doc: PublicDocument) => {
    if (!confirm(`Delete "${doc.name}"? This can't be undone.`)) return;
    const res = await fetch(`/api/documents/${doc.id}`, { method: "DELETE" });
    if (!res.ok && res.status !== 404) {
      setNotice("Couldn't delete that document.");
      return;
    }
    setDocs((d) => d?.filter((x) => x.id !== doc.id) ?? null);
    setThreads((t) => {
      const rest = { ...t };
      delete rest[doc.id];
      return rest;
    });
    if (viewer?.doc.id === doc.id) setViewer(null);
    if (selectedId === doc.id) setSelectedId(docs?.find((d) => d.id !== doc.id)?.id ?? null);
  };

  const patch = useCallback((docId: string, id: string, fn: (m: Message) => Message) => {
    setThreads((t) => ({ ...t, [docId]: (t[docId] ?? []).map((m) => (m.id === id ? fn(m) : m)) }));
  }, []);

  const ask = async (question: string) => {
    if (!selected || busy || !question.trim()) return;
    const docId = selected.id;
    const history = messages
      .filter((m) => m.status === "done" || m.role === "user")
      .map((m) => ({ role: m.role, text: m.text }));
    const answerId = uid();
    setThreads((t) => ({
      ...t,
      [docId]: [
        ...(t[docId] ?? []),
        { id: uid(), role: "user", text: question.trim() },
        { id: answerId, role: "assistant", text: "", status: "thinking" },
      ],
    }));

    const fail = (text: string) => patch(docId, answerId, (m) => ({ ...m, text, status: "error" }));
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ docId, question, history }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        return fail(data.error ?? "Something went wrong. Please try again.");
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const e = JSON.parse(line) as AskEvent;
          if (e.type === "sources") patch(docId, answerId, (m) => ({ ...m, sources: e.sources }));
          if (e.type === "delta") patch(docId, answerId, (m) => ({ ...m, text: m.text + e.text, status: "streaming" }));
          if (e.type === "done") patch(docId, answerId, (m) => ({ ...m, status: "done" }));
          if (e.type === "error") return fail(e.message);
        }
      }
      patch(docId, answerId, (m) => (m.status === "error" ? m : { ...m, status: "done" }));
    } catch {
      fail("Lost the connection. Please try again.");
    }
  };

  const openSource = (source: Source) => selected && setViewer({ doc: selected, page: source.page, source });

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) void upload(file);
  };

  return (
    <div
      className="flex h-dvh flex-col bg-paper text-ink"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-white px-4">
        <button
          type="button"
          className={`-ml-1 rounded-md p-1.5 text-muted hover:bg-paper ${viewer ? "2xl:hidden" : "lg:hidden"}`}
          onClick={() => setMenuOpen((o) => !o)}
          aria-label="Documents"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M3 5h14M3 10h14M3 15h14" /></svg>
        </button>
        <Logo />
        <span className="hidden text-sm text-muted sm:inline">Ask a PDF. Every answer shows its page.</span>
        <a href={githubUrl} target="_blank" rel="noreferrer" className="ml-auto text-sm text-muted hover:text-ink">
          Source on GitHub ↗
        </a>
      </header>

      <div className="relative flex min-h-0 flex-1">
        <aside
          // While the PDF is open, the sidebar folds into the menu unless the screen is very wide.
          className={`${menuOpen ? "translate-x-0" : "-translate-x-full"} absolute inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-line bg-white transition-transform ${viewer ? "2xl:static 2xl:translate-x-0" : "lg:static lg:translate-x-0"}`}
        >
          <div className="p-4">
            <label className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-dashed border-line-strong bg-paper px-4 py-5 text-center transition hover:border-accent hover:bg-accent-soft">
              <span className="text-sm font-medium">{uploading ? "Indexing…" : "Upload a PDF"}</span>
              <span className="text-xs text-muted">{uploading ? uploading : "or drop it anywhere · up to 4 MB"}</span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                disabled={Boolean(uploading)}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void upload(file);
                }}
              />
            </label>
          </div>
          <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
            {docs === null && <p className="px-3 py-2 text-sm text-muted">Loading…</p>}
            {docs?.length === 0 && <p className="px-3 py-2 text-sm text-muted">No documents yet.</p>}
            {docs?.map((d) => (
              <div
                key={d.id}
                className={`group mb-0.5 flex items-center rounded-lg ${d.id === selectedId ? "bg-accent-soft" : "hover:bg-paper"}`}
              >
                <button type="button" onClick={() => selectDoc(d.id)} className="min-w-0 flex-1 px-3 py-2 text-left">
                  <span className={`block truncate text-sm ${d.id === selectedId ? "font-medium text-accent" : ""}`}>{d.name}</span>
                  <span className="block text-xs text-muted">
                    {d.pages} pages · {d.sample ? "sample" : `deletes ${expiresIn(d.expiresAt)}`}
                  </span>
                </button>
                {!d.sample && (
                  <button
                    type="button"
                    onClick={() => remove(d)}
                    className="mr-1 rounded p-1.5 text-muted opacity-60 hover:bg-white hover:text-red-600 group-hover:opacity-100"
                    aria-label={`Delete ${d.name}`}
                  >
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 4h10M5.5 4V2.5h3V4M3.5 4l.5 8h6l.5-8" /></svg>
                  </button>
                )}
              </div>
            ))}
          </nav>
          <p className="border-t border-line px-4 py-3 text-xs leading-relaxed text-muted">
            Demo: uploads are private to your browser and deleted after 24 hours. Don&apos;t upload sensitive files.
          </p>
        </aside>
        {menuOpen && (
          <div
            className={`absolute inset-0 z-40 bg-ink/20 ${viewer ? "2xl:hidden" : "lg:hidden"}`}
            onClick={() => setMenuOpen(false)}
          />
        )}

        <main className="flex min-w-0 flex-1 flex-col">
          {notice && (
            <div className="flex items-start gap-3 border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-sm text-amber-900">
              <span className="flex-1">{notice}</span>
              <button type="button" onClick={() => setNotice(null)} className="text-amber-700 hover:text-amber-900" aria-label="Dismiss">✕</button>
            </div>
          )}
          {selected ? (
            <Chat
              key={selected.id}
              doc={selected}
              messages={messages}
              busy={busy}
              onAsk={ask}
              onCite={openSource}
              onOpenPdf={() => setViewer({ doc: selected, page: 1 })}
            />
          ) : (
            <div className="flex flex-1 items-center justify-center p-8 text-center text-muted">
              {docs === null ? "Loading…" : "Upload a PDF to get started."}
            </div>
          )}
        </main>

        {viewer && <PdfPanel viewer={viewer} onClose={() => setViewer(null)} />}
      </div>

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-accent/10 backdrop-blur-[2px]">
          <div className="rounded-2xl border-2 border-dashed border-accent bg-white px-10 py-8 text-lg font-medium text-accent shadow-lg">
            Drop the PDF to upload it
          </div>
        </div>
      )}
    </div>
  );
}

function Chat({
  doc,
  messages,
  busy,
  onAsk,
  onCite,
  onOpenPdf,
}: {
  doc: PublicDocument;
  messages: Message[];
  busy: boolean;
  onAsk: (q: string) => void;
  onCite: (s: Source) => void;
  onOpenPdf: () => void;
}) {
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const last = messages.at(-1);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, last?.text.length]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!draft.trim() || busy) return;
    onAsk(draft);
    setDraft("");
  };

  return (
    <>
      <div className="flex items-center gap-3 border-b border-line bg-white/60 px-5 py-2.5">
        <div className="min-w-0">
          <h1 className="truncate text-sm font-medium">{doc.name}</h1>
          <p className="text-xs text-muted">{doc.pages} pages{doc.sample ? " · sample document" : ""}</p>
        </div>
        <button type="button" onClick={onOpenPdf} className="ml-auto shrink-0 rounded-lg border border-line px-3 py-1.5 text-xs font-medium hover:bg-paper">
          View PDF
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-5 py-8">
          {messages.length === 0 && (
            <div className="pt-6 sm:pt-12">
              <h2 className="text-2xl font-semibold tracking-tight">Ask anything about this document.</h2>
              <p className="mt-2 max-w-xl text-muted">
                Answers come only from the PDF, and every claim links to the page it came from. Click a page chip to check
                it yourself.
              </p>
              <div className="mt-8 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onAsk(s)}
                    className="rounded-full border border-line bg-white px-4 py-2 text-left text-sm shadow-xs transition hover:border-accent hover:text-accent"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-6">
            {messages.map((m) =>
              m.role === "user" ? (
                <div key={m.id} className="flex justify-end">
                  <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-[15px] text-white">{m.text}</p>
                </div>
              ) : (
                <AssistantMessage key={m.id} message={m} onCite={onCite} />
              ),
            )}
          </div>
          <div ref={endRef} />
        </div>
      </div>

      <form onSubmit={submit} className="border-t border-line bg-white px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-line-strong bg-white p-1.5 pl-4 shadow-xs focus-within:border-accent">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            rows={1}
            maxLength={1000}
            placeholder={`Ask about ${doc.name.replace(/\.pdf$/i, "")}…`}
            className="max-h-40 min-h-[38px] flex-1 resize-none bg-transparent py-2 text-[15px] outline-none field-sizing-content placeholder:text-muted"
          />
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            className="rounded-xl bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-40"
          >
            Ask
          </button>
        </div>
      </form>
    </>
  );
}

function AssistantMessage({ message: m, onCite }: { message: Message; onCite: (s: Source) => void }) {
  const sources = m.sources ?? [];
  const cited = m.status === "done" ? citedSources(m.text, sources) : [];

  return (
    <div className="flex gap-3">
      <div className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent">C</div>
      <div className="min-w-0 flex-1 text-[15px] leading-relaxed">
        {m.status === "thinking" && <p className="animate-pulse text-muted">Searching the document…</p>}
        {m.status === "error" && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{m.text}</p>}
        {(m.status === "streaming" || m.status === "done") && <AnswerText text={m.text} sources={sources} onCite={onCite} />}
        {cited.length > 0 && (
          <div className="mt-4 border-t border-line pt-3">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">Sources</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {cited.map((s) => (
                <button
                  key={s.n}
                  type="button"
                  onClick={() => onCite(s)}
                  className="rounded-lg border border-line bg-white p-2.5 text-left text-xs transition hover:border-accent"
                >
                  <span className="font-mono font-medium text-accent">p.{s.page}</span>
                  <span className="mt-1 line-clamp-2 text-muted">{s.text}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PdfPanel({ viewer, onClose }: { viewer: Viewer; onClose: () => void }) {
  const url = `/api/documents/${viewer.doc.id}/file`;
  return (
    <section className="fixed inset-0 z-40 flex flex-col bg-white lg:static lg:z-auto lg:w-[46%] lg:max-w-[760px] lg:border-l lg:border-line">
      <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <p className="text-sm font-medium">Page {viewer.page}</p>
        <a href={`${url}#page=${viewer.page}`} target="_blank" rel="noreferrer" className="text-xs text-muted hover:text-ink">
          Open in new tab ↗
        </a>
        <button type="button" onClick={onClose} className="ml-auto rounded-md p-1.5 text-muted hover:bg-paper hover:text-ink" aria-label="Close PDF">
          ✕
        </button>
      </div>
      {viewer.source && (
        <blockquote className="max-h-40 overflow-y-auto border-b border-line bg-accent-soft/60 px-4 py-3 text-sm leading-relaxed text-ink/80">
          <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-accent">Cited passage</span>
          {viewer.source.text}
        </blockquote>
      )}
      {/* Remount on page change: built-in PDF viewers ignore hash changes. */}
      <iframe key={`${viewer.doc.id}-${viewer.page}`} src={`${url}#page=${viewer.page}`} title={viewer.doc.name} className="min-h-0 w-full flex-1 bg-paper" />
    </section>
  );
}

function Logo() {
  return (
    <span className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="grid size-7 place-items-center rounded-lg bg-accent text-white">
        <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><path d="M2 3.5C2 2.67 2.67 2 3.5 2H6v4.5C6 8.43 4.93 10 3 10.5V9c.8-.3 1.2-.9 1.3-1.5H3.5A1.5 1.5 0 0 1 2 6V3.5Zm6 0C8 2.67 8.67 2 9.5 2H12v4.5c0 1.93-1.07 3.5-3 4V9c.8-.3 1.2-.9 1.3-1.5H9.5A1.5 1.5 0 0 1 8 6V3.5Z" /></svg>
      </span>
      Cited
    </span>
  );
}

function expiresIn(iso: string | null) {
  if (!iso) return "never";
  const hours = Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 3_600_000));
  return hours <= 1 ? "within the hour" : `in ${hours} h`;
}
