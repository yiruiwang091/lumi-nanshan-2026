// 示例版的数据同步：同一个浏览器里的多个标签页共用 localStorage。
// 接上后端后，用现有的 WebSocket 会话代替这个文件即可，页面不用重写。
import { useEffect, useState, useSyncExternalStore } from "react";
import { PARTS, SAMPLE_QUESTIONS, SEGMENTS } from "./content";

export type Question = {
  id: string;
  seg: string;
  term?: string;
  text: string;
  from: string;
  direct?: boolean; // 直接提的，没有指定是哪一段；seg 只表示提问时讲到哪里
};
export type Reaction = "like" | "heart";
type Shared = {
  mode: "sample" | "mic";
  mic: string | null; // 正在收音的标签页
  spoken: { id: string; text: string; at: number }[];
  partial: { id: string; text: string; at: number } | null;
  part: number;
  base: number;
  startedAt: number | null;
  begun: boolean;
  questions: Question[];
  done: string[];
  votes?: Record<string, string[]>; // 谁想问；没有记录时只有提问者自己
  reactions: Record<string, string[]>;
  taps: Record<string, string[]>;
};
export type Note = { id: string; seg: string; text: string; from?: string };

const KEY = "lumi.live.v2";
const NOTES_KEY = "lumi.live.notes.v1"; // 只有听众页读取，演讲者页不会用到
const EMPTY: Shared = {
  mode: "sample",
  mic: null,
  spoken: [],
  partial: null,
  part: 0,
  base: 0,
  startedAt: null,
  begun: false,
  questions: [],
  done: [],
  reactions: {},
  taps: {},
};
const listeners = new Set<() => void>();
const cache = new Map<string, { raw: string | null; value: unknown }>();

function read<T>(key: string, fallback: T): T {
  const raw = localStorage.getItem(key);
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.value as T;
  let value = fallback;
  try {
    if (raw) value = JSON.parse(raw) as T;
  } catch {
    /* 内容损坏时按空数据处理 */
  }
  cache.set(key, { raw, value });
  return value;
}
function write(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
  listeners.forEach((l) => l());
}
export function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
const shared = () => read(KEY, EMPTY);
export const getShared = shared;
const update = (change: (s: Shared) => Partial<Shared>) => {
  const s = shared();
  write(KEY, { ...s, ...change(s) });
};
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function tabId() {
  let id = sessionStorage.getItem("lumi.live.tab");
  if (!id) {
    id = newId();
    sessionStorage.setItem("lumi.live.tab", id);
  }
  return id;
}
export const ME = tabId();

/* ---------- 时间轴：每段先出原话，讲完约 1 秒后出现大白话 ---------- */
const CHARS_PER_SECOND = 7;
let cursor = 0;
export const TIMELINE = SEGMENTS.map((s) => {
  const start = cursor;
  const end = start + s.original.length / CHARS_PER_SECOND;
  cursor = end + 3.5;
  return { start, end, plainAt: end + 1 };
});
const partEnd = PARTS.map(
  (_, p) => TIMELINE[SEGMENTS.map((s) => s.part).lastIndexOf(p)].plainAt + 0.4,
);
export type Phase = "waiting" | "speaking" | "paused" | "break" | "ended";

export type LiveSegment = {
  id: string;
  part: number;
  original: string;
  plain: string | null; // 麦克风内容要接上 AI 后才有大白话
  corrected?: boolean;
  at: number;
  shown: string;
  typing: boolean;
  ready: boolean;
};
const seconds = (s: Shared) =>
  s.base + (s.startedAt ? (Date.now() - s.startedAt) / 1000 : 0);

export function useLive() {
  const s = useSyncExternalStore(subscribe, shared);
  const [, tick] = useState(0);
  const isMic = s.mode === "mic";
  const limit = isMic ? Infinity : partEnd[s.part];
  const raw = seconds(s);
  const elapsed = Math.max(0, Math.min(limit, raw));
  const running = s.startedAt !== null && elapsed < limit;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => tick((v) => v + 1), 100);
    return () => clearInterval(timer);
  }, [running]);
  const phase: Phase = !s.begun
    ? "waiting"
    : elapsed >= limit
      ? s.part === PARTS.length - 1
        ? "ended"
        : "break"
      : running
        ? "speaking"
        : "paused";
  const visible: LiveSegment[] = isMic
    ? [...s.spoken, ...(s.partial ? [s.partial] : [])].map((x) => ({
        id: x.id,
        part: -1,
        original: x.text,
        plain: null,
        at: x.at,
        shown: x.text,
        typing: x === s.partial,
        ready: x !== s.partial,
      }))
    : s.begun
    ? SEGMENTS.flatMap((seg, i) => {
        const t = TIMELINE[i];
        if (elapsed < t.start || seg.part > s.part) return [];
        const chars = Math.ceil((elapsed - t.start) * CHARS_PER_SECOND);
        return [
          {
            ...seg,
            at: t.start,
            shown: seg.original.slice(0, chars),
            typing: elapsed < t.end,
            ready: elapsed >= t.plainAt,
          },
        ];
      })
    : [];
  return { ...s, elapsed, phase, visible };
}
export type Live = ReturnType<typeof useLive>;

export type RankedQuestion = {
  id: string;
  seg: string;
  text: string;
  term?: string;
  direct: boolean;
  people: number;
  sample: boolean;
  voted: boolean;
  mine: boolean;
  done: boolean;
};
// 所有问题按想问的人数从高到低排；人数一样时，先讲到的在前。
export function rankQuestions(live: Live): RankedQuestion[] {
  const order = new Map(live.visible.map((s, i) => [s.id, i]));
  const ready = new Set(live.visible.filter((s) => s.ready).map((s) => s.id));
  const build = (
    q: { id: string; seg: string; text: string; term?: string; direct?: boolean },
    base: number,
    voters: string[],
    from?: string,
  ) => ({
    id: q.id,
    seg: q.seg,
    text: q.text,
    term: q.term,
    direct: !!q.direct,
    people: base + voters.length,
    sample: from === undefined,
    voted: voters.includes(ME),
    mine: from === ME && voters.includes(ME),
    done: live.done.includes(q.id),
  });
  return [
    ...SAMPLE_QUESTIONS.filter((q) => ready.has(q.seg)).map((q) =>
      build(q, q.people, live.votes?.[q.id] ?? []),
    ),
    ...live.questions
      .filter((q) => order.has(q.seg))
      .map((q) => build(q, 0, live.votes?.[q.id] ?? [q.from], q.from)),
  ].sort(
    (a, b) =>
      b.people - a.people || (order.get(a.seg) ?? 0) - (order.get(b.seg) ?? 0),
  );
}

export const actions = {
  play: () => update(() => ({ begun: true, startedAt: Date.now() })),
  pause: (elapsed: number) => update(() => ({ base: elapsed, startedAt: null })),
  micOn: () =>
    update((s) => ({
      mode: "mic",
      mic: ME,
      begun: true,
      base: s.mode === "mic" ? seconds(s) : 0,
      startedAt: Date.now(),
    })),
  micOff: () => {
    if (shared().mic === ME) actions.stopAnyMic();
  },
  // 演讲者可以停掉另一个标签页里的麦克风；那个标签页发现后会停止收音。
  stopAnyMic: () =>
    update((s) => ({
      mic: null,
      base: seconds(s),
      startedAt: null,
      spoken: s.partial ? [...s.spoken, s.partial] : s.spoken,
      partial: null,
    })),
  hearing: (text: string) =>
    update((s) => ({
      partial: text
        ? { id: s.partial?.id ?? newId(), at: s.partial?.at ?? seconds(s), text }
        : null,
    })),
  // 说完的句子沿用听写时的编号，这样中途提的问题不会丢。
  heard: (text: string) => {
    if (text)
      update((s) => ({
        spoken: [
          ...s.spoken,
          { id: s.partial?.id ?? newId(), at: s.partial?.at ?? seconds(s), text },
        ],
        partial: null,
      }));
  },
  nextPart: () =>
    update((s) => {
      const part = Math.min(PARTS.length - 1, s.part + 1);
      const first = SEGMENTS.findIndex((x) => x.part === part);
      return { part, base: TIMELINE[first].start, startedAt: Date.now() };
    }),
  restart: () => {
    write(NOTES_KEY, []);
    write(KEY, EMPTY);
  },
  ask: (seg: string, text: string, term?: string, direct = false) =>
    update((s) => ({
      questions: [...s.questions, { id: newId(), seg, text, term, direct, from: ME }],
    })),
  // +1 和撤回是同一件事：加上或收回自己这一票。没有人想问时，问题就删掉。
  toggleVote: (id: string) =>
    update((s) => {
      const own = s.questions.find((q) => q.id === id);
      const old = s.votes?.[id] ?? (own ? [own.from] : []);
      const next = old.includes(ME) ? old.filter((x) => x !== ME) : [...old, ME];
      return {
        votes: { ...s.votes, [id]: next },
        questions:
          own && next.length === 0
            ? s.questions.filter((q) => q.id !== id)
            : s.questions,
      };
    }),
  toggleDone: (id: string) =>
    update((s) => ({
      done: s.done.includes(id) ? s.done.filter((x) => x !== id) : [...s.done, id],
    })),
  react: (seg: string, kind: Reaction) =>
    update((s) => {
      const key = seg + ":" + kind;
      const old = s.reactions[key] ?? [];
      const next = old.includes(ME) ? old.filter((x) => x !== ME) : [...old, ME];
      return { reactions: { ...s.reactions, [key]: next } };
    }),
  tapTerm: (seg: string, term: string) => {
    const key = seg + ":" + term;
    const old = shared().taps[key] ?? [];
    if (!old.includes(ME))
      update((s) => ({ taps: { ...s.taps, [key]: [...old, ME] } }));
  },
};

const NO_NOTES: Note[] = [];
export const useNotes = () =>
  useSyncExternalStore(subscribe, () => read(NOTES_KEY, NO_NOTES));
export const notes = {
  add: (seg: string, text: string) =>
    write(NOTES_KEY, [...read(NOTES_KEY, NO_NOTES), { id: newId(), seg, text, from: ME }]),
  remove: (id: string) =>
    write(
      NOTES_KEY,
      read(NOTES_KEY, NO_NOTES).filter((n) => n.id !== id),
    ),
};
export const clock = (seconds: number) =>
  Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
