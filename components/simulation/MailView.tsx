"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Loader2, Reply, Search, Send } from "lucide-react";
import { officeActivity } from "@/lib/notify/client";

// The simulated mailbox: inbox, search, a thread view and replies. Replies
// only ever go back to the colleague who wrote; there's no address field.

type Summary = { id: string; fromName: string; fromRole: string; subject: string; preview: string; createdAt: string; readAt: string | null; replyExpected: boolean };
type Message = { id: string; direction: "IN" | "OUT"; fromName: string; fromRole: string; fromEmail: string; toEmail: string; subject: string; body: string; createdAt: string; grade: { score: number; strengths: string[]; improvements: string[] } | null; replyExpected: boolean };

const when = (iso: string) => {
  const date = new Date(iso);
  const today = new Date().toDateString() === date.toDateString();
  return date.toLocaleString("en-GB", today ? { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" } : { day: "numeric", month: "short", timeZone: "Africa/Lagos" });
};

export default function MailView({ onUnreadChange, initialOpen = null }: { onUnreadChange?: (count: number) => void; /** Open this message first (from a notification). */ initialOpen?: string | null }) {
  const [messages, setMessages] = useState<Summary[] | null>(null);
  const [simEmail, setSimEmail] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(initialOpen);
  const [error, setError] = useState("");

  const load = useCallback(async (q = "") => {
    const response = await fetch(`/api/internship/simulation/mail${q ? `?q=${encodeURIComponent(q)}` : ""}`, { cache: "no-store" }).catch(() => null);
    const data = await response?.json().catch(() => null);
    if (!response?.ok || !data) return setError(data?.error ?? "Couldn't load your mail.");
    setMessages(data.messages);
    setSimEmail(data.simEmail);
    onUnreadChange?.(data.unread);
  }, [onUnreadChange]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads once; state is set after the request
  useEffect(() => void load(), [load]);

  if (openId) return <Thread id={openId} onBack={() => { setOpenId(null); void load(query); }} />;
  return (
    <section>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-[#1C1D52]">Mailbox</h1>
          {simEmail && <p className="truncate text-xs text-slate-500">{simEmail}</p>}
        </div>
      </div>
      <form onSubmit={(event) => { event.preventDefault(); void load(query); }} className="relative mt-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search mail" aria-label="Search mail" className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-[#5FBB46]" />
      </form>
      {error && <p role="alert" className="mt-3 text-sm font-semibold text-red-600">{error}</p>}
      {!messages ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-[#5FBB46]" /></div>
      ) : messages.length === 0 ? (
        <p className="mt-6 rounded-2xl bg-white p-6 text-center text-sm text-slate-500">{query ? "No mail matches that search." : "No mail yet."}</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-[0_4px_16px_rgba(28,29,82,0.07)]">
          {messages.map((message) => (
            <li key={message.id}>
              <button type="button" onClick={() => setOpenId(message.id)} className="flex w-full gap-3 px-4 py-3 text-left hover:bg-slate-50">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${message.readAt ? "bg-transparent" : "bg-[#5FBB46]"}`} aria-label={message.readAt ? undefined : "Unread"} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={`truncate text-sm ${message.readAt ? "text-slate-700" : "font-bold text-[#1C1D52]"}`}>{message.fromName}</span>
                    <span className="shrink-0 text-[11px] text-slate-400">{when(message.createdAt)}</span>
                  </span>
                  <span className={`block truncate text-sm ${message.readAt ? "text-slate-600" : "font-semibold text-[#1C1D52]"}`}>{message.subject}</span>
                  <span className="block truncate text-xs text-slate-400">{message.replyExpected && <span className="mr-1 font-semibold text-amber-600">Reply needed ·</span>}{message.preview}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Thread({ id, onBack }: { id: string; onBack: () => void }) {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [reply, setReply] = useState("");
  const [composing, setComposing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/internship/simulation/mail/${id}`, { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => (data.messages ? setMessages(data.messages) : setError(data.error ?? "Couldn't open that message.")))
      .catch(() => setError("Couldn't open that message."));
  }, [id]);

  async function send() {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/internship/simulation/mail/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body: reply }) }).catch(() => null);
    const data = await response?.json().catch(() => null);
    setBusy(false);
    if (!response?.ok || !data) return setError(data?.error ?? "Couldn't send your reply.");
    setMessages(data.messages);
    setReply("");
    setComposing(false);
    officeActivity();
  }

  const root = messages?.[0];
  return (
    <section>
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2f7d52]"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Inbox</button>
      {error && <p role="alert" className="mt-3 text-sm font-semibold text-red-600">{error}</p>}
      {!messages ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-[#5FBB46]" /></div>
      ) : (
        <>
          <h1 className="mt-3 text-lg font-bold leading-snug text-[#1C1D52]">{root?.subject}</h1>
          <div className="mt-3 space-y-3">
            {messages.map((message) => (
              <article key={message.id} className={`rounded-2xl p-4 ${message.direction === "OUT" ? "ml-6 bg-[#EAF6E5]" : "bg-white shadow-[0_4px_16px_rgba(28,29,82,0.07)]"}`}>
                <header className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-[#1C1D52]">{message.direction === "OUT" ? "You" : message.fromName}</span>
                    <span className="block truncate text-[11px] text-slate-500">{message.direction === "OUT" ? `to ${message.toEmail}` : `${message.fromRole} · ${message.fromEmail}`}</span>
                  </span>
                  <span className="shrink-0 text-[11px] text-slate-400">{when(message.createdAt)}</span>
                </header>
                <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{message.body}</p>
                {message.grade && (
                  <div className="mt-3 rounded-xl bg-white/70 p-3 text-xs leading-5 text-slate-600">
                    <span className="font-bold text-[#1C1D52]">Communication: {message.grade.score}/100. </span>
                    {[...message.grade.strengths, ...message.grade.improvements].join(" ")}
                  </div>
                )}
              </article>
            ))}
          </div>
          {composing ? (
            <div className="mt-4 rounded-2xl bg-white p-4 shadow-[0_4px_16px_rgba(28,29,82,0.07)]">
              <p className="text-xs text-slate-500">To: {root?.fromName} · {root?.fromEmail}</p>
              <textarea value={reply} onChange={(event) => setReply(event.target.value)} rows={6} maxLength={3000} autoFocus aria-label="Your reply" className="mt-2 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-[15px] text-[#1C1D52] outline-none focus:border-[#5FBB46]" />
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => setComposing(false)} className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600">Cancel</button>
                <button type="button" onClick={() => void send()} disabled={busy || !reply.trim()} className="inline-flex flex-[2] items-center justify-center gap-2 rounded-xl bg-[#5FBB46] px-4 py-3 text-sm font-bold text-[#14204f] disabled:opacity-60">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setComposing(true)} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#1C1D52]/15 bg-white px-4 py-3 text-sm font-bold text-[#1C1D52]">
              <Reply className="h-4 w-4" aria-hidden="true" /> Reply to {root?.fromName.split(" ")[0]}
            </button>
          )}
        </>
      )}
    </section>
  );
}
