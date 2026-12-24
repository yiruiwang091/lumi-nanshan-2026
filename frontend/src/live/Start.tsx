import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Headphones, Mic, Play, Presentation, QrCode, RotateCcw, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Link, useNavigate } from "react-router-dom";
import { useLanOrigin } from "../session";
import { Orb } from "../visuals";
import { actions, useLive, type Live } from "./store";
import { startMic, stopAnyMic, stopMic, useMicError, useMicHere, vendor } from "./mic";
import { createRoom, enterRoom, joinRoom, useAiReady, useNotice, useRoom } from "./room";
import "./live.css";

// 各行各业的人听讲时都有过的瞬间，飘进圆球，变成一句“听懂了”。
const VOICES = [
  "等等，刚才那个词是什么？",
  "字都认识，连起来就不懂了",
  "前面还懂，后面跟不上了",
  "想问，又不好意思打断",
  "先记下来，回头再查吧",
  "他讲到哪儿了？",
];

export function MicNote() {
  const error = useMicError();
  const ai = useAiReady();
  return error ? (
    <p className="lv-error" role="alert">
      {error}
    </p>
  ) : (
    <p className="lv-privacy">
      {ai
        ? "用麦克风时，声音会发给阿里云，转成文字并变成大白话，Lumi 不保存录音。"
        : `用麦克风时，声音会发给${vendor}的语音服务转成文字，Lumi 不保存录音。`}
    </p>
  );
}

// 后端的提醒，比如号码不对、连接断开。
export function Notice() {
  const notice = useNotice();
  const room = useRoom();
  const text =
    notice || (room?.link === "lost" && !room.ended ? "连接断开了，正在重新连接…" : "");
  return text ? (
    <p className="lv-error" role="alert">
      {text}
    </p>
  ) : null;
}

// 场次号：平时只是标题旁边的一个小按钮，点开才有二维码。
export function RoomCode() {
  const room = useRoom();
  const origin = useLanOrigin();
  const [open, setOpen] = useState(false);
  if (!room || room.ended) return null;
  return (
    <span className="lv-room">
      <button aria-expanded={open} onClick={() => setOpen(!open)}>
        <QrCode size={14} /> 场次 {room.code}
      </button>
      {open && (
        <span className="lv-room-card" role="dialog" aria-label="邀请听众">
          <button className="lv-close" aria-label="关闭" onClick={() => setOpen(false)}>
            <X size={18} />
          </button>
          <span className="lv-qr">
            <QRCodeSVG value={origin + "/live/listener?room=" + room.code} size={148} />
          </span>
          <strong>{room.code}</strong>
          <small>手机连同一个 Wi-Fi 后扫码，或在听众页输入这个号码。</small>
        </span>
      )}
    </span>
  );
}

function JoinByCode() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (code.length !== 6 || busy) return;
    setBusy(true);
    await joinRoom(code);
    setBusy(false);
  }
  return (
    <form className="lv-join" onSubmit={submit}>
      <input
        value={code}
        inputMode="numeric"
        autoComplete="off"
        aria-label="场次号"
        placeholder="有场次号？输入 6 位数字"
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
      />
      <button disabled={code.length !== 6 || busy}>进入</button>
    </form>
  );
}
function OpenRoom() {
  const [failed, setFailed] = useState(false);
  return (
    <button
      className="lv-quiet"
      onClick={() =>
        createRoom()
          .then(() => enterRoom("presenter"))
          .catch(() => setFailed(true))
      }
    >
      {failed ? "没有连上后端，点这里再试一次" : "先不讲，拿场次号让听众进场"}
    </button>
  );
}

// 返回到选身份的画面：先暂停，内容、提问和笔记都留着。
export function useLeave(live: Live) {
  const navigate = useNavigate();
  const here = useMicHere();
  return (canStopOthers: boolean) => {
    if (live.phase === "speaking") {
      if (live.mode === "sample") actions.pause(live.elapsed);
      else if (here) stopMic();
      else if (canStopOthers) stopAnyMic();
    }
    navigate("/live");
  };
}

function Scene() {
  return (
    <>
      <strong className="lv-brand">Lumi 灵犀</strong>
      <div className="lv-scene">
        <Orb />
        <ul className="lv-voices">
          {VOICES.map((v) => (
            <li key={v}>{v}</li>
          ))}
        </ul>
      </div>
    </>
  );
}

// 同一个入口：先选身份，再进入各自的面板。
export function LiveHome() {
  const live = useLive();
  // 用浏览器的后退键离开面板时，也要停止收音。
  useEffect(() => {
    window.scrollTo(0, 0);
    stopMic();
  }, []);
  const kept = !!live.room || live.phase !== "waiting";
  return (
    <main className="lv lv-speaker">
      <section className="lv-start">
        <Scene />
        <h1>哦，原来是这个意思。</h1>
        <p>{kept ? "刚才的内容还在，选好身份就能接着用。" : "先选一下，你是哪一位？"}</p>
        <div className="lv-roles">
          <Link to="/live/speaker">
            <Presentation size={26} />
            <strong>我是演讲者</strong>
            <span>说的话自动写成稿子，听众的问题能找到对应的地方</span>
          </Link>
          <Link to="/live/listener">
            <Headphones size={26} />
            <strong>我是听众</strong>
            <span>听不懂的话变成大白话，随时可以提问</span>
          </Link>
        </div>
        {kept && live.phase !== "speaking" && (
          <button className="lv-quiet lv-reset" onClick={actions.restart}>
            <RotateCcw size={16} /> 清空，重新开始
          </button>
        )}
      </section>
    </main>
  );
}

export function Start({ speaker = false }: { speaker?: boolean }) {
  return (
    <section className="lv-start">
      <Scene />
      <h1>{speaker ? "你放心讲，问题先帮你记着。" : "哦，原来是这个意思。"}</h1>
      <p>
        {speaker
          ? "讲完一段再看，大家最想问的排在最前面。"
          : "他讲他的专业，你听你的大白话。"}
      </p>
      <div className="lv-start-actions">
        <button className="lv-primary" onClick={() => startMic(speaker ? "presenter" : "listener")}>
          <Mic size={19} /> 打开麦克风，开始{speaker ? "讲" : "听"}
        </button>
        <button className="lv-secondary" onClick={actions.play}>
          <Play size={18} /> {speaker ? "播放示例" : "先看示例"}
        </button>
      </div>
      {speaker ? <OpenRoom /> : <JoinByCode />}
      <Notice />
      <MicNote />
      <Link className="lv-back lv-switch" to="/live">
        <ArrowLeft size={17} /> 你现在是{speaker ? "演讲者" : "听众"}，重新选
      </Link>
    </section>
  );
}
