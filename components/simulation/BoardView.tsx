"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock, Loader2, MessageSquareText, Star, UserRound } from "lucide-react";

import { COLUMN_LABELS, COLUMNS, type Column } from "@/lib/simulation/board";

// The work board. On a phone one column shows at a time (tabs with counts),
// usable one-handed; on wider screens the columns sit side by side. Cards
// move by themselves as work is submitted and reviewed; the learner only
// moves To do <-> In progress.

type Card = { id: string; title: string; column: Column; priority: string; deadline: string; dueLabel: string; weekLabel: string; competencies: { name: string; weight: number }[]; manager: string; labScenarioId: string | null; officeLifeDay: number | null };
type Standup = { day: string; yesterday: string; today: string; blockers: string | null; managerReply: string | null };
type Board = { hired: boolean; company?: { name: string }; manager?: { name: string } | null; cards?: Card[]; today?: string; standups?: Standup[] };

export default function BoardView() {
  const [board, setBoard] = useState<Board | null>(null);
  const [column, setColumn] = useState<Column>("TODO");
  const [error, setError] = useState("");
  const [moving, setMoving] = useState<string | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/internship/simulation/board", { cache: "no-store" }).catch(() => null);
    const data = await response?.json().catch(() => null);
    if (!response?.ok || !data) return setError(data?.error ?? "Couldn't load your board.");
    setBoard(data);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads once; state is set after the request
  useEffect(() => void load(), [load]);

  async function move(card: Card, to: "TODO" | "IN_PROGRESS") {
    setMoving(card.id);
    const response = await fetch("/api/internship/simulation/board", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ taskId: card.id, to }) }).catch(() => null);
    if (!response?.ok) setError((await response?.json().catch(() => null))?.error ?? "Couldn't move that card.");
    await load();
    setMoving(null);
  }

  if (!board) return error ? <p role="alert" className="text-sm font-semibold text-red-600">{error}</p> : <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-[#5FBB46]" /></div>;
  if (!board.hired) return <p className="rounded-2xl bg-white p-5 text-sm text-slate-600">Your board opens when you&apos;re hired.</p>;
  const cards = board.cards ?? [];
  const count = (key: Column) => cards.filter((card) => card.column === key).length;

  const cardView = (card: Card) => (
    <li key={card.id} className="rounded-2xl bg-white p-4 shadow-[0_4px_16px_rgba(28,29,82,0.07)]">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-bold leading-5 text-[#1C1D52]">{card.title}</p>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${card.priority === "High" ? "bg-red-50 text-red-700" : card.priority === "Medium" ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600"}`}>{card.priority}</span>
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />{card.deadline}</span>
        <span className="inline-flex items-center gap-1"><UserRound className="h-3.5 w-3.5" aria-hidden="true" />{card.manager}</span>
        <span>{card.weekLabel}</span>
      </p>
      <p className="mt-2 flex flex-wrap gap-1">
        {card.competencies.map((competency) => (
          <span key={competency.name} className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${competency.weight > 1 ? "bg-[#5FBB46]/15 text-[#2f7d52]" : "bg-slate-100 text-slate-600"}`}>
            {competency.weight > 1 && <Star className="h-2.5 w-2.5" aria-hidden="true" />}{competency.name}
          </span>
        ))}
      </p>
      <div className="mt-3 flex gap-2">
        <Link href={card.officeLifeDay ? `/internship/dashboard/office?day=${card.officeLifeDay}` : card.labScenarioId ? `/internship/dashboard/lab/${card.labScenarioId}?taskId=${card.id}` : `/internship/dashboard/tasks#task-${card.id}`} className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#1C1D52] px-3 py-2.5 text-xs font-bold text-white">
          Open brief <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
        {(card.column === "TODO" || card.column === "IN_PROGRESS") && !card.officeLifeDay && (
          <button type="button" disabled={moving === card.id} onClick={() => void move(card, card.column === "TODO" ? "IN_PROGRESS" : "TODO")} className="flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-[#1C1D52] disabled:opacity-50">
            {moving === card.id ? "Moving…" : card.column === "TODO" ? "Start" : "Back to To do"}
          </button>
        )}
      </div>
    </li>
  );

  return (
    <section>
      <h1 className="text-xl font-bold text-[#1C1D52]">Work board</h1>
      <p className="mt-1 text-xs text-slate-500">Cards move to In review when you submit, and on from there when {board.manager?.name ?? "your manager"} reviews them.</p>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-600">{error}</p>}

      <Standups board={board} reload={load} />

      {/* Phones: one column at a time. */}
      <div className="mt-4 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 lg:hidden" role="tablist" aria-label="Board columns">
        {COLUMNS.map((key) => (
          <button key={key} type="button" role="tab" aria-selected={column === key} onClick={() => setColumn(key)} className={`shrink-0 rounded-full px-3 py-2 text-xs font-bold ${column === key ? "bg-[#1C1D52] text-white" : "bg-white text-slate-600"}`}>
            {COLUMN_LABELS[key]} <span className="opacity-70">{count(key)}</span>
          </button>
        ))}
      </div>
      <ul className="mt-3 space-y-3 lg:hidden">
        {cards.filter((card) => card.column === column).map(cardView)}
        {count(column) === 0 && <li className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">Nothing in {COLUMN_LABELS[column]}.</li>}
      </ul>
      {/* Wide screens: every column. */}
      <div className="mt-4 hidden gap-3 lg:grid lg:grid-cols-5">
        {COLUMNS.map((key) => (
          <div key={key} className="min-w-0 rounded-2xl bg-[#E8EEF7] p-2">
            <p className="px-1 pb-2 text-xs font-bold text-[#1C1D52]">{COLUMN_LABELS[key]} <span className="text-slate-500">{count(key)}</span></p>
            <ul className="space-y-2">{cards.filter((card) => card.column === key).map(cardView)}</ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function Standups({ board, reload }: { board: Board; reload: () => Promise<void> }) {
  const posted = board.standups?.find((standup) => standup.day === board.today);
  const [form, setForm] = useState({ yesterday: "", today: "", blockers: "" });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function post() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/internship/simulation/standup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) }).catch(() => null);
    const data = await response?.json().catch(() => null);
    setBusy(false);
    if (!response?.ok) return setError(data?.error ?? "Couldn't post your standup.");
    setOpen(false);
    await reload();
  }

  return (
    <div className="mt-4 rounded-2xl bg-white p-4 shadow-[0_4px_16px_rgba(28,29,82,0.07)]">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-bold text-[#1C1D52]"><MessageSquareText className="h-4 w-4 text-[#2f7d52]" aria-hidden="true" /> Daily standup</p>
        {!posted && !open && <button type="button" onClick={() => setOpen(true)} className="rounded-lg bg-[#5FBB46] px-3 py-1.5 text-xs font-bold text-[#14204f]">Post today&apos;s</button>}
        {posted && <span className="text-xs font-semibold text-[#2f7d52]">Posted today ✓</span>}
      </div>
      {open && (
        <div className="mt-3 space-y-3">
          {([["yesterday", "What did you do yesterday?"], ["today", "What are you doing today?"], ["blockers", "Anything blocking you? (optional)"]] as const).map(([key, label]) => (
            <label key={key} className="block text-xs font-semibold text-slate-600">
              {label}
              <textarea value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} rows={2} maxLength={1000} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal text-[#1C1D52] outline-none focus:border-[#5FBB46]" />
            </label>
          ))}
          {error && <p role="alert" className="text-xs font-semibold text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={() => setOpen(false)} className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold text-slate-600">Cancel</button>
            <button type="button" onClick={() => void post()} disabled={busy || !form.today.trim()} className="flex-[2] rounded-xl bg-[#5FBB46] py-2.5 text-xs font-bold text-[#14204f] disabled:opacity-60">{busy ? "Posting…" : "Post standup"}</button>
          </div>
        </div>
      )}
      {posted?.managerReply && (
        <p className="mt-3 whitespace-pre-wrap rounded-xl bg-[#F5F8FC] p-3 text-xs leading-5 text-slate-700"><span className="font-bold text-[#1C1D52]">{board.manager?.name ?? "Manager"}: </span>{posted.managerReply}</p>
      )}
    </div>
  );
}
