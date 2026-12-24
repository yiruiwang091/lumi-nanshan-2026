// 电脑麦克风。收音时单独用一条“演讲者”连接，关掉它就等于停止收音。
// 填了阿里云密钥：声音发给后端，由阿里云转成文字，再由 AI 变成大白话。
// 没填密钥：用浏览器自带的听写（Edge 是微软，Chrome 是谷歌），只有原话。
import { useSyncExternalStore } from "react";
import { encodePCM } from "../audio";
import {
  aiCheck,
  createRoom,
  enterRoom,
  isAiReady,
  openSocket,
  post,
  presenterKey,
  type Message,
} from "./room";

type Result = { isFinal: boolean; 0: { transcript: string } };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<Result> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
const Engine = w.SpeechRecognition ?? w.webkitSpeechRecognition;

export const vendor = /Edg\//.test(navigator.userAgent)
  ? "微软"
  : /Chrome\//.test(navigator.userAgent)
    ? "谷歌"
    : "浏览器厂商";
const NO_PERMISSION = "没有麦克风权限。点地址栏左边的图标，允许使用麦克风，再试一次。";
const NO_DEVICE = "没有找到麦克风。请检查麦克风有没有接好、有没有被关掉。";
const MESSAGES: Record<string, string> = {
  "not-allowed": NO_PERMISSION,
  "service-not-allowed": "这个浏览器不允许语音识别，请换 Edge 打开。",
  "audio-capture": NO_DEVICE,
  network: "连不上" + vendor + "的语音服务。请检查网络，或换 Edge 试试。",
  "language-not-supported": "这个浏览器不支持中文听写，请换 Edge 打开。",
};

let error = "";
let here = false; // 这个标签页正在收音
let starting = false;
let socket: WebSocket | null = null;
let engine: Recognition | null = null;
let stream: MediaStream | null = null;
let context: AudioContext | null = null;
let waiting: ArrayBuffer[] | null = null; // 还没连好时先存着，开头几个字才不会丢
const watchers = new Set<() => void>();
const watch = (f: () => void) => {
  watchers.add(f);
  return () => {
    watchers.delete(f);
  };
};
function set(next: { error?: string; here?: boolean }) {
  error = next.error ?? error;
  here = next.here ?? here;
  watchers.forEach((f) => f());
}
export const useMicError = () => useSyncExternalStore(watch, () => error);
export const useMicHere = () => useSyncExternalStore(watch, () => here);

function release() {
  const oldEngine = engine;
  const oldSocket = socket;
  engine = null;
  socket = null;
  oldEngine?.abort();
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  if (context && context.state !== "closed") void context.close();
  context = null;
  waiting = null;
  oldSocket?.close();
  starting = false;
  set({ here: false });
}
function fail(message: string) {
  post(socket, "live_stop");
  release();
  set({ error: message });
}
export function stopMic() {
  if (!socket && !starting) return;
  post(socket, "live_stop");
  release();
}

/* ---------- 没填密钥：浏览器听写 ---------- */
function dictate(ws: WebSocket) {
  if (!Engine) return;
  const rec = new Engine();
  let failures = 0;
  let startedAt = 0;
  engine = rec;
  rec.lang = "zh-CN";
  rec.continuous = true;
  rec.interimResults = true;
  rec.onresult = (e) => {
    if (engine !== rec) return;
    failures = 0;
    let partial = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const text = e.results[i][0].transcript.trim();
      if (!e.results[i].isFinal) partial += text;
      else if (text) post(ws, "live_text", { text, final: true });
    }
    if (partial) post(ws, "live_text", { text: partial, final: false });
  };
  rec.onerror = (e) => {
    if (engine !== rec || e.error === "no-speech" || e.error === "aborted") return;
    fail(MESSAGES[e.error] ?? "语音识别出错了（" + e.error + "），请再试一次。");
  };
  // 浏览器隔一阵会自己停一次，长会议需要自动接上。
  rec.onend = () => {
    if (engine !== rec) return;
    failures = Date.now() - startedAt < 1000 ? failures + 1 : 0;
    if (failures > 5) return fail("语音识别一直断开，请过一会儿再试。");
    setTimeout(() => engine === rec && begin(), 250);
  };
  const begin = () => {
    startedAt = Date.now();
    try {
      rec.start();
    } catch {
      fail("麦克风没有启动成功，请再试一次。");
    }
  };
  begin();
}

/* ---------- 填了密钥：声音发给后端 ---------- */
async function capture(source: MediaStream) {
  waiting = [];
  const audio = new AudioContext();
  context = audio;
  await audio.resume();
  const processor = audio.createScriptProcessor(4096, 1, 1);
  processor.onaudioprocess = (e) => {
    // 网络太慢时丢掉一小段，避免越积越多、越来越晚。
    const sound = encodePCM(e.inputBuffer.getChannelData(0), audio.sampleRate);
    if (waiting) {
      if (waiting.length < 200) waiting.push(sound);
    } else if (socket?.readyState === WebSocket.OPEN && socket.bufferedAmount < 640000)
      socket.send(sound);
  };
  audio.createMediaStreamSource(source).connect(processor);
  const mute = audio.createGain();
  mute.gain.value = 0;
  processor.connect(mute);
  mute.connect(audio.destination);
}

export async function startMic(role: "presenter" | "listener") {
  if (starting || socket) return;
  if (!window.isSecureContext)
    return set({ error: "手机要用安全网址（https）打开才能用麦克风，目前请先用电脑。" });
  starting = true;
  set({ error: "" });
  await aiCheck;
  const cloud = isAiReady();
  if (!cloud && !Engine) {
    starting = false;
    return set({ error: "这个浏览器不支持语音听写，请换 Edge 打开。" });
  }
  try {
    if (cloud) {
      const granted = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      // 等待授权时，人可能已经离开了。
      if (!starting) return granted.getTracks().forEach((t) => t.stop());
      stream = granted;
      await capture(granted);
    }
  } catch (e) {
    release();
    return set({
      error: (e as Error).name === "NotFoundError" ? NO_DEVICE : NO_PERMISSION,
    });
  }
  try {
    if (!presenterKey()) await createRoom();
    await enterRoom(role);
  } catch {
    release();
    return set({ error: "连不上 Lumi 的后端，请确认程序还开着，再试一次。" });
  }
  const key = presenterKey();
  if (!key || !starting) return release();
  const ws = openSocket(key.code, "presenter", key.token);
  socket = ws;
  ws.onmessage = (e) => {
    if (socket !== ws) return;
    const msg = JSON.parse(e.data as string) as Message;
    if (msg.type === "live_snapshot") {
      if (cloud && msg.ai) post(ws, "audio_start", { source: "mic" });
      else if (cloud) fail("这场讲解开始时还没有接上 AI。请先清空，再重新开始。");
      else {
        post(ws, "live_start");
        dictate(ws);
      }
    } else if (msg.type === "audio_ready" && stream) {
      post(ws, "live_start");
      waiting?.forEach((sound) => ws.send(sound));
      waiting = null;
    } else if (msg.type === "live_run") {
      if (msg.running) {
        starting = false;
        set({ here: true });
      } else if (here) release(); // 演讲者在别处点了暂停
    } else if (msg.type === "session_ended") release();
    else if (msg.type === "error") fail(msg.message as string);
  };
  ws.onclose = () => {
    if (socket !== ws) return;
    release();
    set({ error: "连接断开，麦克风已经停了。请点“继续”再试一次。" });
  };
}

// 不在收音的页面也能发一条演讲者指令，比如暂停别处的麦克风、结束这一场。
function command(kind: string) {
  const key = presenterKey();
  if (!key) return false;
  const ws = openSocket(key.code, "presenter", key.token);
  ws.onmessage = () => {
    ws.onmessage = null;
    post(ws, kind);
    ws.close();
  };
  return true;
}
export const stopAnyMic = () => (here ? stopMic() : void command("live_stop"));
export function endRoom() {
  if (socket) {
    post(socket, "end");
    release();
  } else command("end");
}
window.addEventListener("pagehide", stopMic);
