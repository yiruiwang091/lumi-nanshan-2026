// 电脑麦克风听写：用浏览器自带的语音识别，不需要密钥。
// 注意：浏览器会把声音发给它的语音服务（Edge 是微软，Chrome 是谷歌）。
import { useSyncExternalStore } from "react";
import { ME, actions, getShared, subscribe } from "./store";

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
const MESSAGES: Record<string, string> = {
  "not-allowed": "没有麦克风权限。点地址栏左边的图标，允许使用麦克风，再试一次。",
  "service-not-allowed": "这个浏览器不允许语音识别，请换 Edge 打开。",
  "audio-capture": "没有找到麦克风。请检查麦克风有没有接好、有没有被关掉。",
  network: "连不上" + vendor + "的语音服务。请检查网络，或换 Edge 试试。",
  "language-not-supported": "这个浏览器不支持中文听写，请换 Edge 打开。",
};

let engine: Recognition | null = null;
let error = "";
const watchers = new Set<() => void>();
function setError(message: string) {
  error = message;
  watchers.forEach((f) => f());
}
function release() {
  const old = engine;
  engine = null;
  old?.abort();
}
function listen() {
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
      if (e.results[i].isFinal) actions.heard(text);
      else partial += text;
    }
    actions.hearing(partial);
  };
  rec.onerror = (e) => {
    if (engine !== rec || e.error === "no-speech" || e.error === "aborted") return;
    stopMic();
    setError(MESSAGES[e.error] ?? "语音识别出错了（" + e.error + "），请再试一次。");
  };
  // 浏览器隔一阵会自己停一次，长会议需要自动接上。
  rec.onend = () => {
    if (engine !== rec) return;
    failures = Date.now() - startedAt < 1000 ? failures + 1 : 0;
    if (failures > 5) {
      stopMic();
      setError("语音识别一直断开，请过一会儿再试。");
      return;
    }
    setTimeout(() => engine === rec && begin(), 250);
  };
  const begin = () => {
    startedAt = Date.now();
    try {
      rec.start();
    } catch {
      stopMic();
      setError("麦克风没有启动成功，请再试一次。");
    }
  };
  begin();
}

export function startMic() {
  if (!window.isSecureContext) {
    setError("手机要用安全网址（https）打开才能用麦克风，目前请先用电脑。");
    return;
  }
  if (!Engine) {
    setError("这个浏览器不支持语音听写，请换 Edge 打开。");
    return;
  }
  setError("");
  release();
  actions.micOn();
  listen();
}
export function stopMic() {
  release();
  actions.micOff();
}
// 别的标签页接管或清空时，这里要马上停止收音。
subscribe(() => {
  if (engine && getShared().mic !== ME) release();
});
window.addEventListener("pagehide", () => {
  if (engine) stopMic();
});
export const useMicError = () =>
  useSyncExternalStore(
    (f) => {
      watchers.add(f);
      return () => watchers.delete(f);
    },
    () => error,
  );
