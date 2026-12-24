// 和后端的连接：一场讲解就是一个“场次”，不同手机和电脑凭 6 位场次号进到同一场。
// 示例内容不经过这里，仍然只在浏览器里播放（见 store.ts）。
import { useSyncExternalStore } from "react";
import { api } from "../session";
import type { Term } from "./content";

export type RoomSegment = {
  id: string;
  at: number;
  text: string;
  state: "speaking" | "working" | "ready" | "failed" | "off";
  plain: string;
  corrected: boolean;
  unsure: string | null;
  terms: Term[];
  major: string; // 现在显示的是哪个专业的版本
  rewriting: boolean; // 正在换成我的专业
  link: string; // 和我的专业的联系
};
export type RoomQuestion = {
  id: string;
  seg: string;
  text: string;
  term: string | null;
  direct: boolean;
  done: boolean;
  people: number;
  voted: boolean;
  mine: boolean;
};
type Reactions = Record<"like" | "heart", { count: number; mine: boolean }>;
type Role = "presenter" | "listener";
type Keys = { code: string; presenter?: string; listener?: string };
export type Room = {
  code: string;
  canSpeak: boolean; // 这个标签页拿着演讲者凭证
  link: "connecting" | "connected" | "lost";
  loaded: boolean;
  ended: boolean;
  ai: boolean;
  begun: boolean;
  running: boolean;
  elapsed: number;
  since: number; // 收到 elapsed 时的本机时间
  segments: RoomSegment[];
  questions: RoomQuestion[];
  reactions: Record<string, Reactions>;
};
export type Message = { type: string; [key: string]: unknown };

const KEY = "lumi.live.room";
let room: Room | null = null;
let notice = "";
let aiReady = false; // 后端有没有填好密钥
let socket: WebSocket | null = null;
let role: Role | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let attempts = 0;
let told = false; // 这次连接有没有告诉后端我的专业
export const myMajor = () => localStorage.getItem("lumi.live.major") ?? "general";
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
export const subscribeRoom = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const getRoom = () => room;
export const useRoom = () => useSyncExternalStore(subscribeRoom, getRoom);
export const useNotice = () => useSyncExternalStore(subscribeRoom, () => notice);
export const useAiReady = () => useSyncExternalStore(subscribeRoom, () => aiReady);
export const isAiReady = () => aiReady;
function say(message: string) {
  notice = message;
  tell();
}
function change(part: Partial<Room>) {
  if (room) room = { ...room, ...part };
  tell();
}

function readKeys(): Keys | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Keys | null;
  } catch {
    return null;
  }
}
const saveKeys = (keys: Keys) => sessionStorage.setItem(KEY, JSON.stringify(keys));
export const presenterKey = () => {
  const keys = readKeys();
  return keys?.presenter ? { code: keys.code, token: keys.presenter } : null;
};

export function openSocket(code: string, as: Role, token: string) {
  const scheme = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(scheme + "//" + location.host + "/ws/" + code);
  ws.onopen = () => ws.send(JSON.stringify({ type: "hello", role: as, token }));
  return ws;
}
export function post(ws: WebSocket | null, type: string, payload: object = {}) {
  if (ws?.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify({ type, payload }));
  return true;
}
// 没连上时要说出来，不能让人以为已经发出去了。
export function send(type: string, payload: object = {}) {
  const sent = post(socket, type, payload);
  say(sent ? "" : "连接断开了，刚才的操作没有发出去。连上后请再试一次。");
  return sent;
}

function replace<T extends { id: string }>(list: T[], item: T) {
  const i = list.findIndex((x) => x.id === item.id);
  return i < 0 ? [...list, item] : list.map((x, k) => (k === i ? item : x));
}
function receive(msg: Message) {
  if (!room) return;
  const run = () => ({
    begun: msg.begun as boolean,
    running: msg.running as boolean,
    elapsed: msg.elapsed as number,
    since: Date.now(),
  });
  switch (msg.type) {
    case "live_snapshot":
      attempts = 0;
      notice = "";
      change({
        ...run(),
        link: "connected",
        loaded: true,
        ai: msg.ai as boolean,
        segments: msg.segments as RoomSegment[],
        questions: msg.questions as RoomQuestion[],
        reactions: msg.reactions as Room["reactions"],
      });
      // 专业可能在别的标签页或断线时改过，每次连上都说一遍。
      if (role === "listener" && !told) {
        told = true;
        post(socket, "live_major", { major: myMajor() });
      }
      break;
    case "live_run":
      change(run());
      break;
    case "live_segment":
      change({ segments: replace(room.segments, msg.segment as RoomSegment) });
      break;
    case "live_question":
      change({ questions: replace(room.questions, msg.question as RoomQuestion) });
      break;
    case "live_question_removed":
      change({ questions: room.questions.filter((q) => q.id !== msg.id) });
      break;
    case "live_reactions":
      change({
        reactions: { ...room.reactions, [msg.seg as string]: msg.reactions as Reactions },
      });
      break;
    case "session_ended":
      // 后端已经清空；已经在看的人可以继续往上翻，刷新后就没有了。
      sessionStorage.removeItem(KEY);
      change({ ended: true, running: false });
      break;
    case "error":
      say(msg.message as string);
      break;
  }
}

function hangUp() {
  clearTimeout(timer);
  const old = socket;
  socket = null;
  old?.close();
}
function connect(code: string, as: Role, token: string) {
  hangUp();
  role = as;
  told = false;
  const keys = readKeys();
  const fresh: Room = {
    code,
    canSpeak: keys?.code === code && !!keys.presenter,
    link: "connecting",
    loaded: false,
    ended: false,
    ai: aiReady,
    begun: false,
    running: false,
    elapsed: 0,
    since: Date.now(),
    segments: [],
    questions: [],
    reactions: {},
  };
  room = room?.code === code ? { ...room, link: "connecting" } : fresh;
  tell();
  const ws = openSocket(code, as, token);
  socket = ws;
  ws.onmessage = (e) => {
    if (socket === ws) receive(JSON.parse(e.data as string) as Message);
  };
  ws.onclose = (e) => {
    if (socket !== ws) return;
    if (room?.ended) return;
    if (e.code === 4003 || e.code === 4004) {
      leaveRoom();
      say("这场讲解已经不在了，请重新进入。");
      return;
    }
    change({ link: "lost", running: false });
    timer = setTimeout(() => connect(code, as, token), Math.min(5000, 400 * 2 ** attempts++));
  };
}
setInterval(() => post(socket, "ping"), 15000);

export function leaveRoom() {
  hangUp();
  sessionStorage.removeItem(KEY);
  room = null;
  role = null;
  notice = "";
  tell();
}
// 开一场新的讲解；开的人就是演讲者。
export async function createRoom() {
  const made = await api<{ id: string; presenter_token: string }>("/sessions", {
    live: true,
    title: "现场讲解",
  });
  saveKeys({ code: made.id, presenter: made.presenter_token });
  return made.id;
}
async function asListener(code: string) {
  const keys = readKeys();
  let token = keys?.code === code ? keys.listener : undefined;
  if (!token) {
    const major = myMajor();
    token = (
      await api<{ listener_token: string }>("/sessions/" + code + "/join", { major })
    ).listener_token;
    saveKeys({ ...(keys?.code === code ? keys : { code }), listener: token });
  }
  connect(code, "listener", token);
}
export async function joinRoom(code: string) {
  say("");
  try {
    await asListener(code);
    return true;
  } catch {
    say("没有找到场次 " + code + "。请核对号码，或请演讲者再给一次。");
    return false;
  }
}
// 进入某个页面时，用对应的身份连上已经在的那一场。
export async function enterRoom(as: Role) {
  const keys = readKeys();
  if (!keys || (room?.code === keys.code && role === as && socket)) return;
  if (as === "presenter") {
    if (keys.presenter) connect(keys.code, "presenter", keys.presenter);
  } else {
    try {
      await asListener(keys.code);
    } catch {
      leaveRoom();
      say("这场讲解已经不在了，请重新进入。");
    }
  }
}

export const aiCheck = fetch("/health")
  .then((r) => r.json())
  .then((h: { qwen_configured: boolean; demo_mode: boolean }) => {
    aiReady = h.qwen_configured && !h.demo_mode;
    tell();
  })
  .catch(() => {});
