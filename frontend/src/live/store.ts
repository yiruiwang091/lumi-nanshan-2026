// 页面用的数据都从这里拿。有两种来源：
// 1. 示例：在浏览器里播放，同一个浏览器的标签页共用 localStorage。
// 2. 现场讲解：来自后端的场次（room.ts），不同手机和电脑实时同步。
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  PARTS,
  SAMPLE_GLOSSARY,
  SAMPLE_LIKES,
  SAMPLE_QUESTIONS,
  SEGMENTS,
  glossary,
  type Glossary,
} from "./content";
import { getRoom, leaveRoom, myMajor, send, useRoom, type Room } from "./room";
import { endRoom } from "./mic";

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

const KEY = "lumi.live.v3";
const NOTES_KEY = "lumi.live.notes.v1"; // 只有听众页读取，演讲者页不会用到
const EMPTY: Shared = {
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
  plain: string;
  // off：没有接上 AI；failed：AI 这次没有成功。两种都不能用示例内容顶替。
  state: "typing" | "working" | "ready" | "failed" | "off";
  corrected?: boolean;
  unsure?: string | null;
  major?: string;
  rewriting?: boolean;
  link?: string;
  at: number;
  shown: string;
  typing: boolean;
  ready: boolean; // 原话已经完整，可以点赞、提问、记笔记
};
export type Reacted = Record<Reaction, { count: number; mine: boolean }>;
export type Live = {
  mode: "sample" | "mic";
  room: Room | null;
  ai: boolean;
  part: number;
  phase: Phase;
  elapsed: number;
  visible: LiveSegment[];
  terms: Glossary;
  questions: RankedQuestion[];
  reactions: (seg: string) => Reacted;
};
const seconds = (s: Shared) =>
  s.base + (s.startedAt ? (Date.now() - s.startedAt) / 1000 : 0);
const NONE: Reacted = {
  like: { count: 0, mine: false },
  heart: { count: 0, mine: false },
};

function sampleLive(s: Shared): Live & { running: boolean } {
  const limit = partEnd[s.part];
  const elapsed = Math.max(0, Math.min(limit, seconds(s)));
  const running = s.startedAt !== null && elapsed < limit;
  const phase: Phase = !s.begun
    ? "waiting"
    : elapsed >= limit
      ? s.part === PARTS.length - 1
        ? "ended"
        : "break"
      : running
        ? "speaking"
        : "paused";
  const visible: LiveSegment[] = !s.begun
    ? []
    : SEGMENTS.flatMap((seg, i) => {
        const t = TIMELINE[i];
        if (elapsed < t.start || seg.part > s.part) return [];
        const chars = Math.ceil((elapsed - t.start) * CHARS_PER_SECOND);
        const typing = elapsed < t.end;
        const ready = elapsed >= t.plainAt;
        return [
          {
            ...seg,
            at: t.start,
            shown: seg.original.slice(0, chars),
            typing,
            ready,
            state: ready ? "ready" : typing ? "typing" : "working",
          } as LiveSegment,
        ];
      });
  return {
    mode: "sample",
    room: null,
    ai: true,
    part: s.part,
    phase,
    elapsed,
    running,
    visible,
    terms: SAMPLE_GLOSSARY,
    questions: rank(sampleQuestions(s, visible), visible),
    reactions: (seg) => {
      const one = (kind: Reaction) => {
        const people = s.reactions[seg + ":" + kind] ?? [];
        return {
          count: people.length + (SAMPLE_LIKES[seg]?.[kind === "like" ? 0 : 1] ?? 0),
          mine: people.includes(ME),
        };
      };
      return { like: one("like"), heart: one("heart") };
    },
  };
}

function roomLive(room: Room, terms: Glossary): Live & { running: boolean } {
  const visible = room.segments.map(
    (x): LiveSegment => ({
      id: x.id,
      part: -1,
      original: x.text,
      plain: x.plain,
      state: x.state === "speaking" ? "typing" : x.state,
      corrected: x.corrected,
      unsure: x.unsure,
      major: x.major,
      rewriting: x.rewriting,
      link: x.link,
      at: x.at,
      shown: x.text,
      typing: x.state === "speaking",
      ready: x.state !== "speaking",
    }),
  );
  return {
    mode: "mic",
    room,
    ai: room.ai,
    part: 0,
    phase: room.ended
      ? "ended"
      : !room.begun
        ? "waiting"
        : room.running
          ? "speaking"
          : "paused",
    elapsed: room.elapsed + (room.running ? (Date.now() - room.since) / 1000 : 0),
    running: room.running,
    visible,
    terms,
    questions: rank(
      room.questions.map((q) => ({ ...q, term: q.term ?? undefined, sample: false })),
      visible,
    ),
    reactions: (seg) => room.reactions[seg] ?? NONE,
  };
}

export function useLive(): Live {
  const s = useSyncExternalStore(subscribe, shared);
  const room = useRoom();
  const [, tick] = useState(0);
  const segments = room?.segments;
  const ai = room?.ai;
  // 解释过的词，后面再出现也会发光。没有接上 AI 时，只认识提前准备的词。
  const terms = useMemo(
    () => {
      if (!ai || !segments) return SAMPLE_GLOSSARY;
      // 同一个词有好几个专业的解释时，用我的专业那一条。
      const all = segments.flatMap((x) => x.terms);
      const own = all.filter((t) => t.major === myMajor());
      return glossary([...all, ...own]);
    },
    [segments, ai],
  );
  const live = room ? roomLive(room, terms) : sampleLive(s);
  useEffect(() => {
    if (!live.running) return;
    const timer = setInterval(() => tick((v) => v + 1), 100);
    return () => clearInterval(timer);
  }, [live.running]);
  return live;
}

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
function rank(questions: RankedQuestion[], visible: LiveSegment[]) {
  const order = new Map(visible.map((s, i) => [s.id, i]));
  return questions
    .filter((q) => order.has(q.seg))
    .sort(
      (a, b) =>
        b.people - a.people || (order.get(a.seg) ?? 0) - (order.get(b.seg) ?? 0),
    );
}
function sampleQuestions(s: Shared, visible: LiveSegment[]): RankedQuestion[] {
  const ready = new Set(visible.filter((x) => x.ready).map((x) => x.id));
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
    done: s.done.includes(q.id),
  });
  return [
    ...SAMPLE_QUESTIONS.filter((q) => ready.has(q.seg)).map((q) =>
      build(q, q.people, s.votes?.[q.id] ?? []),
    ),
    ...s.questions.map((q) => build(q, 0, s.votes?.[q.id] ?? [q.from], q.from)),
  ];
}

export const actions = {
  play: () => update(() => ({ begun: true, startedAt: Date.now() })),
  pause: (elapsed: number) => update(() => ({ base: elapsed, startedAt: null })),
  nextPart: () =>
    update((s) => {
      const part = Math.min(PARTS.length - 1, s.part + 1);
      const first = SEGMENTS.findIndex((x) => x.part === part);
      return { part, base: TIMELINE[first].start, startedAt: Date.now() };
    }),
  // 演讲者清空时，这一场就结束，后端也会删掉内容；听众只是自己离开。
  restart: () => {
    const room = getRoom();
    if (room) {
      if (room.canSpeak && !room.ended) endRoom();
      leaveRoom();
      return;
    }
    write(NOTES_KEY, []);
    write(KEY, EMPTY);
  },
  ask: (seg: string, text: string, term?: string, direct = false) => {
    if (getRoom()) return send("live_ask", { seg, text, term, direct });
    update((s) => ({
      questions: [...s.questions, { id: newId(), seg, text, term, direct, from: ME }],
    }));
    return true;
  },
  // +1 和撤回是同一件事：加上或收回自己这一票。没有人想问时，问题就删掉。
  toggleVote: (id: string) => {
    if (getRoom()) return send("live_vote", { id });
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
    });
    return true;
  },
  toggleDone: (id: string) => {
    if (getRoom()) return void send("live_done", { id });
    update((s) => ({
      done: s.done.includes(id) ? s.done.filter((x) => x !== id) : [...s.done, id],
    }));
  },
  react: (seg: string, kind: Reaction) => {
    if (getRoom()) return void send("live_react", { seg, kind });
    update((s) => {
      const key = seg + ":" + kind;
      const old = s.reactions[key] ?? [];
      const next = old.includes(ME) ? old.filter((x) => x !== ME) : [...old, ME];
      return { reactions: { ...s.reactions, [key]: next } };
    });
  },
  setMajor: (major: string) => {
    localStorage.setItem("lumi.live.major", major);
    if (getRoom()?.ai) send("live_major", { major });
  },
  // 把较早的一段也换成我的专业。
  rewrite: (seg: string) => send("live_open", { seg }),
  tapTerm: (seg: string, term: string) => {
    if (getRoom()) return;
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
