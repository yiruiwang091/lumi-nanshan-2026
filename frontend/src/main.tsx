import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  Route,
  Routes,
  useNavigate,
  useParams,
} from "react-router-dom";
import {
  ArrowRight,
  ArrowLeft,
  ArrowUpRight,
  Mic,
  MicOff,
  Radio,
  Users,
  ScanLine,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Sparkles,
  CircleHelp,
  Square,
  Play,
  Pause,
  Monitor,
  Smartphone,
  Headphones,
  Check,
  Copy,
  Wifi,
  RefreshCw,
  Pin,
  BookOpen,
  Languages,
  ChartNoAxesCombined,
  Code2,
  Fingerprint,
  Palette,
  GraduationCap,
  BriefcaseBusiness,
  Upload,
  X,
  Menu,
  CircleDot,
  ExternalLink,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  api,
  useSession,
  readToken,
  tokenKey,
  useLanOrigin,
  MAJORS,
  majorName,
  type Card,
  type Connection,
  type Role,
  type SessionState,
} from "./session";
import { useAudio } from "./audio";
import { Orb, slides, SlideVisual } from "./visuals";
import { LiveHome } from "./live/Start";
import { LiveListener } from "./live/LiveListener";
import { LiveSpeaker } from "./live/LiveSpeaker";
import "./styles.css";

const TITLE = "探索 LED 显示技术 · Exploring LED Display Technology";
const majorIcons = [
  Palette,
  ChartNoAxesCombined,
  Code2,
  BriefcaseBusiness,
  BookOpen,
  GraduationCap,
];
type Created = SessionState & { presenter_token: string };

function Wordmark() {
  return (
    <Link className="wordmark" to="/">
      <span className="brand-mark">
        <i />
        <i />
        <i />
      </span>
      <strong>
        LUMI<span> 灵犀</span>
      </strong>
    </Link>
  );
}
function Status({ channel }: { channel: Connection }) {
  return (
    <span className={"status " + channel.connection}>
      <span className="status-dot" />
      {channel.connection === "connected"
        ? "已连接 · Connected"
        : channel.connection === "failed"
          ? "连接失败 · Offline"
          : "重新连接中 · Reconnecting"}
    </span>
  );
}
function Mode({ state }: { state?: SessionState | null }) {
  const names: Record<string, string> = {
    idle: "准备就绪 · Ready",
    mic: "实时聆听 · Live",
    recorded: "录音输入 · Live AI",
    saved: "已保存演示 · Saved Demo",
    development: "开发模式 · Development",
  };
  return (
    <span className={"mode " + (state?.source === "mic" ? "live" : "")}>
      {state?.source === "saved"
        ? "已保存演示 · Saved Demo"
        : state?.development
          ? "开发模式 · Development"
          : names[state?.source ?? "idle"]}
    </span>
  );
}
function ErrorNotice({
  message,
  retry,
  dismiss,
}: {
  message: string;
  retry?: () => void;
  dismiss?: () => void;
}) {
  return message ? (
    <div className="notice" role="alert">
      <span>{message}</span>
      {retry && (
        <button className="text-button" onClick={retry}>
          <RefreshCw size={14} /> 重试
        </button>
      )}
      {dismiss && (
        <button className="icon-btn" aria-label="Dismiss" onClick={dismiss}>
          <X size={16} />
        </button>
      )}
    </div>
  ) : null;
}
function Loading({ channel }: { channel: Connection }) {
  return (
    <div className="loading">
      <Orb state={channel.connection === "failed" ? "failure" : "idle"} small />
      <h2>{channel.connection === "failed" ? "无法连接" : "正在连接 Lumi"}</h2>
      <p>{channel.error || "Connecting to your session"}</p>
      <button className="button compact" onClick={channel.retry}>
        重新连接 · Retry
      </button>
      <Link to="/">返回首页</Link>
    </div>
  );
}
function SectionTag({ children }: { children: React.ReactNode }) {
  return (
    <div className="eyebrow">
      <span className="tiny-line" />
      {children}
    </div>
  );
}
function MajorGrid({
  value,
  onChange,
  compact = false,
}: {
  value: string;
  onChange: (v: string) => void;
  compact?: boolean;
}) {
  return (
    <div className={"major-grid " + (compact ? "major-compact" : "")}>
      {MAJORS.map((major, i) => {
        const Icon = majorIcons[i];
        return (
          <button
            key={major.id}
            className={"major-option " + (major.id === value ? "chosen" : "")}
            onClick={() => onChange(major.id)}
            type="button"
            aria-label={major.en}
            aria-pressed={major.id === value}
          >
            <Icon size={22} />
            <span>
              <strong>{major.zh}</strong>
              <small>{major.en}</small>
            </span>
            {major.id === value && (
              <Check className="selected-check" size={17} />
            )}
          </button>
        );
      })}
    </div>
  );
}
function Landing() {
  return (
    <main className="landing">
      <header className="landing-nav">
        <Wordmark />
        <Link className="quiet-link" to="/demo">
          <Monitor size={17} /> 产品演示 <ArrowUpRight size={15} />
        </Link>
      </header>
      <div className="landing-grid">
        <div className="hero-copy">
          <SectionTag>REAL-TIME AI COMPREHENSION</SectionTag>
          <h1>
            听见，<span>更听懂。</span>
            <br />
            <em>
              Hear it.
              <br />
              Get it.
            </em>
          </h1>
          <p className="hero-desc">
            让每个人，用自己的方式理解世界。
            <br />
            <span>Understand the world through your own perspective.</span>
          </p>
          <div className="hero-actions">
            <Link to="/create" className="button primary">
              <Radio size={20} />
              <span>
                我是讲解者 <small>I'm Presenting</small>
              </span>
              <ArrowRight size={20} />
            </Link>
            <Link to="/join" className="button secondary">
              <Headphones size={20} />
              <span>
                我是听众 <small>I'm Listening</small>
              </span>
              <ArrowRight size={20} />
            </Link>
          </div>
          <div className="hero-link">
            <Link className="quiet-link" to="/join">
              加入已有讲解 · Join a session <ArrowUpRight size={14} />
            </Link>
          </div>
        </div>
        <div className="hero-visual">
          <div className="hero-grid" />
          <Orb />
          <div className="orb-caption">
            <span className="status-dot" />
            <span>
              理解，正在发生
              <br />
              <small>UNDERSTANDING IN MOTION</small>
            </span>
          </div>
        </div>
      </div>
      <footer className="landing-footer">
        <span>一场讲解，千人千解。</span>
        <span>THREE PERSPECTIVES. ONE SHARED MOMENT.</span>
      </footer>
    </main>
  );
}
function PageShell({
  children,
  tag = "LUMI SESSION",
}: {
  children: React.ReactNode;
  tag?: string;
}) {
  return (
    <main className="setup-page">
      <header className="page-nav">
        <Wordmark />
        <span className="eyebrow">{tag}</span>
        <Link className="quiet-link" to="/demo">
          Demo <ArrowUpRight size={14} />
        </Link>
      </header>
      <div className="setup-wrap">{children}</div>
    </main>
  );
}
function Create() {
  const [title, setTitle] = useState(TITLE),
    [language, setLanguage] = useState("auto"),
    [topic, setTopic] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [created, setCreated] = useState<Created | null>(null);
  const origin = useLanOrigin();
  const [copied, setCopied] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const value = await api<Created>("/sessions", { title, language, topic });
      sessionStorage.setItem(
        tokenKey(value.id, "presenter"),
        value.presenter_token,
      );
      sessionStorage.setItem(
        tokenKey(value.id, "display"),
        value.presenter_token,
      );
      setCreated(value);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <PageShell tag="PRESENTER · 讲解者">
      {!created ? (
        <div className="setup-card">
          <SectionTag>01 / CREATE SESSION</SectionTag>
          <h1>
            开始一场
            <br />
            <span className="accent">新的理解。</span>
          </h1>
          <p className="subheading">Create a session for your audience.</p>
          <form onSubmit={submit} className="form">
            <label>
              讲解标题 <small>Presentation title</small>
              <input
                required
                value={title}
                maxLength={120}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label>
              讲解语言 <small>Presentation language</small>
            </label>
            <div className="segmented">
              {[
                ["auto", "自动识别 Auto"],
                ["zh", "中文 Chinese"],
                ["en", "English"],
              ].map(([v, label]) => (
                <button
                  type="button"
                  className={v === language ? "selected" : ""}
                  onClick={() => setLanguage(v)}
                  key={v}
                >
                  {label}
                </button>
              ))}
            </div>
            <label>
              主题描述 <small>Optional context</small>
              <textarea
                placeholder="例如：LED 显示原理"
                value={topic}
                maxLength={500}
                onChange={(e) => setTopic(e.target.value)}
              />
            </label>
            <ErrorNotice message={error} />
            <button className="button primary" disabled={busy}>
              {busy ? "正在创建…" : "创建讲解 · Create session"}
              <ArrowRight size={20} />
            </button>
          </form>
        </div>
      ) : (
        <div className="setup-card created">
          <SectionTag>SESSION READY · 连接就绪</SectionTag>
          <h1>邀请听众</h1>
          <p className="subheading">{created.title}</p>
          <div className="invite-grid">
            <div className="qr-box">
              <QRCodeSVG
                value={origin + "/join/" + created.id}
                size={160}
                level="M"
              />
            </div>
            <div>
              <small>六位连接码 · SESSION CODE</small>
              <div className="session-code">{created.id}</div>
              <button
                className="button compact secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      origin + "/join/" + created.id,
                    );
                    setCopied(true);
                  } catch {
                    setCopied(false);
                  }
                }}
              >
                <Copy size={16} />
                {copied ? "已复制" : "复制链接 · Copy link"}
              </button>
            </div>
          </div>
          <p className="muted">同一 Wi-Fi · Same local network</p>
          <div className="link-list">
            <a
              className="button secondary"
              href={
                origin +
                "/presenter/" +
                created.id +
                "#token=" +
                created.presenter_token
              }
              target="_blank"
              rel="noreferrer"
            >
              <Smartphone /> 私密讲解遥控器 <ExternalLink size={18} />
            </a>
            <a
              className="button secondary"
              href={
                origin +
                "/display/" +
                created.id +
                "#token=" +
                created.presenter_token
              }
              target="_blank"
              rel="noreferrer"
            >
              <Monitor /> 共享大屏 <ExternalLink size={18} />
            </a>
            <Link className="button primary" to={"/presenter/" + created.id}>
              打开遥控器 · Open remote <ArrowRight />
            </Link>
          </div>
        </div>
      )}
    </PageShell>
  );
}
function Join() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const [code, setCode] = useState(sessionId || ""),
    [session, setSession] = useState<SessionState | null>(null),
    [major, setMajor] = useState(""),
    [background, setBackground] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (sessionId) {
      setBusy(true);
      api<SessionState>("/sessions/" + sessionId)
        .then(setSession)
        .catch((e) => setError(e.message))
        .finally(() => setBusy(false));
    }
  }, [sessionId]);
  async function join() {
    if (!major) return;
    setBusy(true);
    try {
      const credentials = await api<{ listener_token: string }>(
        "/sessions/" + sessionId + "/join",
        { major, background },
      );
      sessionStorage.setItem(
        tokenKey(sessionId!, "listener"),
        credentials.listener_token,
      );
      navigate("/listener/" + sessionId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <PageShell tag="LISTENER · 听众">
      {!sessionId ? (
        <div className="setup-card">
          <SectionTag>JOIN SESSION</SectionTag>
          <h1>一起听懂。</h1>
          <p className="subheading">
            Enter the six-digit code shared by your presenter.
          </p>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              navigate("/join/" + code);
            }}
          >
            <label>
              连接码 · Session code
              <input
                className="code-input"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                placeholder="000000"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
            </label>
            <button className="button primary">
              加入讲解 · Join <ArrowRight />
            </button>
          </form>
        </div>
      ) : (
        <div className="setup-card onboarding">
          <SectionTag>
            {sessionId} · {session?.status === "ended" ? "ENDED" : "AUDIENCE"}
          </SectionTag>
          <h1>
            你希望我用什么
            <br />
            方式解释？
          </h1>
          <p className="subheading">How would you like me to explain things?</p>
          {session && (
            <div className="session-banner">
              <CircleDot size={16} />
              <span>{session.title}</span>
              <span className="status-dot" />
            </div>
          )}
          <MajorGrid value={major} onChange={setMajor} />
          <label className="background-input">
            还有什么想让我了解你的？ <small>Optional personal context</small>
            <textarea
              maxLength={120}
              placeholder="例如：我熟悉视频剪辑，但没有物理基础。"
              value={background}
              onChange={(e) => setBackground(e.target.value)}
            />
            <span>{background.length}/120</span>
          </label>
          <ErrorNotice message={error} />
          <button
            className="button primary"
            onClick={join}
            disabled={busy || !major || !session || session.status === "ended"}
          >
            开始陪听 · Start Listening <ArrowRight />
          </button>
        </div>
      )}
    </PageShell>
  );
}
function localPoint(e: React.MouseEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
    y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
  };
}
function selectAt(
  point: { x: number; y: number },
  state: SessionState,
  channel: Connection,
) {
  const selected = slides[state.slide].concepts.find((c) => {
    const [x, y, w, h] = c.box;
    return point.x >= x && point.x <= x + w && point.y >= y && point.y <= y + h;
  });
  if (selected) channel.send("select", { concept_id: selected.id });
}
function Presenter({
  id,
  token,
  embedded = false,
}: {
  id: string;
  token: string;
  embedded?: boolean;
}) {
  const channel = useSession(id, "presenter", token);
  const state = channel.state;
  const [position, setPosition] = useState({ x: 0.5, y: 0.5 });
  const [endConfirm, setEndConfirm] = useState(false);
  const last = useRef(0);
  const origin = useLanOrigin();
  if (!state) return <Loading channel={channel} />;
  const slide = slides[state.slide],
    ended = state.status === "ended";
  function move(e: React.PointerEvent<HTMLElement>) {
    const p = localPoint(e);
    setPosition(p);
    if (performance.now() - last.current >= 33) {
      last.current = performance.now();
      channel.send("pointer", p);
    }
  }
  return (
    <section
      className={"role-shell remote-shell " + (embedded ? "embedded" : "")}
      aria-label="Presenter remote"
    >
      <header className="role-top">
        <Wordmark />
        <span className="role-label">REMOTE</span>
        <Status channel={channel} />
      </header>
      <div className="remote-summary">
        <div>
          <small>讲解 · SESSION</small>
          <strong>{id}</strong>
        </div>
        <div className="audience-stat">
          <Users size={20} />
          <b>{state.listener_count}</b>
          <small>听众</small>
        </div>
        <div className="slide-number">
          <span>{String(state.slide + 1).padStart(2, "0")}</span>
          <small>/ {slides.length}</small>
        </div>
      </div>
      <div className="preview">
        <div className="preview-visual">
          <SlideVisual index={state.slide} compact />
        </div>
        <div>
          <small>CURRENT SLIDE</small>
          <strong>{slide.title_zh}</strong>
          <span>{slide.title_en}</span>
        </div>
        <a
          className="icon-btn"
          href={origin + "/display/" + id + "#token=" + token}
          target="_blank"
          rel="noreferrer"
          aria-label="Open shared display"
        >
          <ExternalLink size={18} />
        </a>
      </div>
      <div className="touchpad-wrap">
        <div
          className="touchpad"
          aria-label="Digital pointer touchpad"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            move(e);
          }}
          onPointerMove={move}
          onPointerUp={(e) => selectAt(localPoint(e), state, channel)}
          style={{ touchAction: "none" }}
        >
          <div className="touch-grid" />
          <span className="touch-corner top-left" />
          <span className="touch-corner bottom-right" />
          <span className="touch-label">
            DIGITAL POINTER <Crosshair size={13} />
          </span>
          <div
            className={"touch-cursor " + (state.spotlight ? "spot-on" : "")}
            style={{
              left: position.x * 100 + "%",
              top: position.y * 100 + "%",
            }}
          >
            <span />
          </div>
          <span className="touch-hint">滑动定位 · Tap to select</span>
        </div>
      </div>
      <div className="slide-controls">
        <button
          className="control large"
          disabled={state.slide === 0 || ended}
          onClick={() => channel.send("slide", { delta: -1 })}
          aria-label="Previous slide"
        >
          <ChevronLeft size={27} /> 上一页
        </button>
        <button
          className="control large"
          disabled={state.slide === slides.length - 1 || ended}
          onClick={() => channel.send("slide", { delta: 1 })}
          aria-label="Next slide"
        >
          下一页 <ChevronRight size={27} />
        </button>
      </div>
      <div className="selected-line">
        <span>
          <Crosshair size={15} /> {state.selected?.term_zh || "尚未选择重点"}
        </span>
        <small>
          {state.selected?.term_en || "Select a highlighted region"}
        </small>
      </div>
      <div className="remote-controls">
        <button
          className={"control " + (state.spotlight ? "active" : "")}
          onClick={() => channel.send("spotlight")}
          disabled={ended}
        >
          <ScanLine size={22} />
          <span>
            聚光 <small>Spotlight</small>
          </span>
        </button>
        <button
          className={"control " + (state.selected ? "active" : "")}
          onClick={() =>
            channel.send("select", { concept_id: slide.concepts[0].id })
          }
          disabled={ended}
        >
          <Crosshair size={22} />
          <span>
            选择 <small>Highlight</small>
          </span>
        </button>
        <button
          className="control cyan explain-control"
          onClick={() => channel.send("explain")}
          disabled={!state.selected || ended}
        >
          <Sparkles size={24} />
          <span>
            AI 解读 <small>Explain</small>
          </span>
        </button>
        <button
          className={
            "control " +
            (state.audio_active || state.capture_requested ? "active" : "")
          }
          onClick={() => channel.send("listen")}
          disabled={ended}
        >
          {state.audio_active || state.capture_requested ? (
            <Pause size={22} />
          ) : (
            <Mic size={22} />
          )}
          <span>
            {state.audio_active || state.capture_requested
              ? "暂停聆听"
              : "开始聆听"}
            <small>{state.audio_active ? "Listening" : "Listen"}</small>
          </span>
        </button>
        <button
          className={"control " + (state.status === "qa" ? "active" : "")}
          disabled={ended}
          onClick={() => channel.send("qa")}
        >
          <CircleHelp size={22} />
          <span>
            答疑 <small>Q&A</small>
          </span>
        </button>
        <button
          className="control danger"
          onClick={() => setEndConfirm(true)}
          disabled={ended}
        >
          <Square size={20} />
          <span>
            结束 <small>End</small>
          </span>
        </button>
      </div>
      <div className="remote-foot">
        <Mode state={state} />
        {state.selected && (
          <span className="muted">
            未听懂 {state.feedback[state.selected.id] || 0}
          </span>
        )}
      </div>
      {state.capture_requested && !state.audio_active && (
        <div className="mini-note">
          请在共享屏幕授权麦克风 · Authorize microphone on the display
        </div>
      )}
      {endConfirm && (
        <div className="confirm-panel">
          <p>结束本次讲解？ End this session?</p>
          <button
            className="button compact secondary"
            onClick={() => setEndConfirm(false)}
          >
            取消
          </button>
          <button
            className="button compact danger"
            onClick={() => {
              channel.send("end");
              setEndConfirm(false);
            }}
          >
            结束讲解
          </button>
        </div>
      )}
      <ErrorNotice message={channel.error} dismiss={channel.clearError} />
    </section>
  );
}
function Display({
  id,
  token,
  embedded = false,
}: {
  id: string;
  token: string;
  embedded?: boolean;
}) {
  const channel = useSession(id, "display", token),
    state = channel.state;
  const audio = useAudio(channel);
  const origin = useLanOrigin();
  const [qr, setQr] = useState(!embedded),
    [subtitles, setSubtitles] = useState(true);
  const last = useRef(0);
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if (
        !channel.authorized ||
        embedded ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLButtonElement
      )
        return;
      const types: Record<string, [string, Record<string, unknown>?]> = {
        ArrowLeft: ["slide", { delta: -1 }],
        ArrowRight: ["slide", { delta: 1 }],
        " ": ["spotlight"],
        Enter: ["explain"],
        Escape: ["clear"],
      };
      const action = types[e.key];
      if (action) {
        e.preventDefault();
        channel.send(action[0], action[1]);
      }
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [channel.authorized, channel.send, embedded]);
  if (!state) return <Loading channel={channel} />;
  const slide = slides[state.slide],
    selected = state.selected?.id === slide.concepts[0].id,
    p = state.pointer;
  return (
    <section
      className={"role-shell display-shell " + (embedded ? "embedded" : "")}
      aria-label="Shared display"
    >
      <header className="role-top display-top">
        <Wordmark />
        <span className="display-session">{state.title}</span>
        <div className="header-status">
          <Status channel={channel} />
          <span className="audience-pill">
            <Users size={17} />
            {state.listener_count}
          </span>
        </div>
      </header>
      <div className="display-heading">
        <div>
          <SectionTag>
            LED TECHNOLOGY · {String(state.slide + 1).padStart(2, "0")} / 03
          </SectionTag>
          <h1>{slide.title_zh}</h1>
          <h2>{slide.title_en}</h2>
        </div>
        <span className="display-caption">
          {slide.subtitle_zh}
          <small>{slide.subtitle_en}</small>
        </span>
      </div>
      <div className="display-content">
        <div
          className="slide-stage"
          onPointerMove={(e) => {
            if (channel.authorized && performance.now() - last.current >= 33) {
              last.current = performance.now();
              channel.send("pointer", localPoint(e));
            }
          }}
          onClick={(e) => {
            if (channel.authorized) selectAt(localPoint(e), state, channel);
          }}
          aria-label="Interactive LED slide"
        >
          <SlideVisual index={state.slide} selected={selected} />
          {selected && (
            <div
              className="region-highlight"
              style={{
                left: slide.concepts[0].box[0] * 100 + "%",
                top: slide.concepts[0].box[1] * 100 + "%",
                width: slide.concepts[0].box[2] * 100 + "%",
                height: slide.concepts[0].box[3] * 100 + "%",
              }}
            />
          )}
          {state.spotlight && p && (
            <div
              className="spotlight-mask"
              style={
                {
                  "--px": p.x * 100 + "%",
                  "--py": p.y * 100 + "%",
                } as React.CSSProperties
              }
            />
          )}
          {p && (
            <div
              className="digital-pointer"
              style={{ left: p.x * 100 + "%", top: p.y * 100 + "%" }}
            />
          )}
          {state.status === "ended" && (
            <div className="ended-overlay">
              <Orb small />
              <h2>讲解已结束</h2>
              <p>Session complete</p>
            </div>
          )}
        </div>
        {qr && (
          <aside className="display-qr">
            <div className="qr-box">
              <QRCodeSVG value={origin + "/join/" + id} size={118} />
            </div>
            <small>扫码加入 · JOIN</small>
            <b>{id}</b>
            <button className="text-button" onClick={() => setQr(false)}>
              收起 <X size={13} />
            </button>
          </aside>
        )}
      </div>
      <div className="display-bottom">
        <Mode state={state} />
        <div className="progress-segments">
          {slides.map((s, i) => (
            <span key={s.id} className={i <= state.slide ? "filled" : ""} />
          ))}
        </div>
        <div className="display-tools">
          <button
            className="icon-btn"
            aria-label="Toggle QR"
            onClick={() => setQr((v) => !v)}
          >
            <ScanLine size={18} />
          </button>
          <button
            className="icon-btn"
            aria-label="Toggle subtitles"
            onClick={() => setSubtitles((v) => !v)}
          >
            <Languages size={18} />
          </button>
        </div>
      </div>
      {subtitles && (state.partial || state.transcript.length > 0) && (
        <div className="subtitle-strip">
          <Radio size={16} />
          <span>{state.partial || state.transcript.at(-1)}</span>
        </div>
      )}
      {channel.authorized && state.status !== "ended" && (
        <div className="audio-dock">
          {state.capture_requested && !state.audio_active && (
            <span className="mic-request">遥控器请求聆听</span>
          )}
          <button
            className="button compact secondary"
            onClick={() =>
              audio.status !== "idle" ? audio.stop() : audio.startMic()
            }
          >
            {audio.status === "idle" ? <Mic size={16} /> : <MicOff size={16} />}{" "}
            {audio.status === "idle" ? "授权麦克风" : "停止音频"}
          </button>
          <label
            className={
              "button compact secondary upload " +
              (audio.status !== "idle" ? "disabled" : "")
            }
          >
            <Upload size={15} /> 录音文件
            <input
              type="file"
              accept="audio/*"
              disabled={audio.status !== "idle"}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void audio.playFile(file);
                e.target.value = "";
              }}
            />
          </label>
          <button
            className="button compact secondary"
            onClick={() => channel.send("saved")}
            disabled={state.audio_active}
          >
            <Play size={15} /> 保存演示
          </button>
          <button
            className="button compact secondary"
            onClick={() => channel.send("explain")}
            disabled={!state.selected}
          >
            <Sparkles size={15} /> 解读
          </button>
          {audio.status === "recorded" && (
            <span className="muted">{Math.round(audio.progress)}%</span>
          )}
          {audio.status === "starting" && (
            <span className="muted">Connecting ASR…</span>
          )}
          <span className="privacy-note">
            麦克风需本机授权 · Audio not stored
          </span>
        </div>
      )}
      <ErrorNotice
        message={audio.error || channel.error}
        dismiss={channel.clearError}
      />
    </section>
  );
}
function Highlighted({ text, term }: { text: string; term?: string }) {
  if (!term) return <>{text}</>;
  const i = text.toLowerCase().indexOf(term.toLowerCase());
  return i < 0 ? (
    <>{text}</>
  ) : (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + term.length)}</mark>
      {text.slice(i + term.length)}
    </>
  );
}
function ExplanationCard({ card, heading }: { card: Card; heading?: string }) {
  const major = majorName(card.major);
  return (
    <article className="explanation-card" key={card.concept_id + card.major}>
      <div className="card-top">
        <span className="eyebrow">
          <Sparkles size={15} /> {heading || "AI 辅助理解"}
        </span>
        <span className="major-badge">{major.zh}</span>
      </div>
      <h2>{card.concept_zh}</h2>
      <h3>{card.concept_en}</h3>
      <div className="card-rule" />
      <p className="explain-chinese">{card.explanation_zh}</p>
      <p className="explain-english">{card.explanation_en}</p>
      {(card.analogy_limitation_zh || card.needs_verification) && (
        <div className="limitation">
          {card.analogy_limitation_zh || "需核实 · Needs verification"}
          <small>{card.analogy_limitation_en}</small>
        </div>
      )}
      {card.speaker_words && (
        <blockquote>
          <small>讲解原文 · Speaker's words</small>
          {card.speaker_words}
        </blockquote>
      )}
      <div className="card-source">
        {card.mode === "development"
          ? "开发示例 · Development fixture"
          : "AI EXPLANATION · " + major.en}
      </div>
    </article>
  );
}
function Listener({
  id,
  token,
  embedded = false,
}: {
  id: string;
  token: string;
  embedded?: boolean;
}) {
  const channel = useSession(id, "listener", token);
  const state = channel.state;
  const [pinned, setPinned] = useState<Card | null>(null),
    [switching, setSwitching] = useState(false),
    [target, setTarget] = useState("");
  const transcriptRef = useRef<HTMLDivElement>(null);
  const displayed = pinned || channel.card;
  useEffect(() => {
    if (state?.status === "ended") {
      setPinned(null);
      setSwitching(false);
    }
  }, [state?.status]);
  if (!state) return <Loading channel={channel} />;
  const name = majorName(channel.major);
  return (
    <section
      className={"role-shell listener-shell " + (embedded ? "embedded" : "")}
      aria-label="Listener portal"
    >
      <header className="role-top">
        <Wordmark />
        <span className="role-label">LIVE</span>
        <Status channel={channel} />
      </header>
      <div className="listener-head">
        <div>
          <SectionTag>SESSION {id}</SectionTag>
          <h2>{state.title.split(" · ")[0]}</h2>
          <span className="muted">
            {name.zh} · {name.en}
          </span>
        </div>
        <Orb
          small
          level={state.audio_level}
          state={
            channel.connection !== "connected"
              ? "failure"
              : channel.pending
                ? "analysing"
                : state.status === "listening"
                  ? "listening"
                  : displayed
                    ? "responding"
                    : "idle"
          }
        />
      </div>
      <Mode state={state} />
      <div className="transcript-box">
        <div className="section-line">
          <span>
            <Radio size={15} /> 现场字幕
          </span>
          <small>LIVE TRANSCRIPT</small>
        </div>
        <div ref={transcriptRef} className="transcript-text" aria-live="polite">
          {state.transcript.length === 0 && !state.partial ? (
            <p className="muted">
              等待讲解开始…
              <br />
              Waiting for the presenter.
            </p>
          ) : (
            <>
              {state.transcript.slice(-3).map((t, i) => (
                <p key={i}>
                  <Highlighted text={t} term={state.selected?.term_en} />
                </p>
              ))}
              {state.partial && (
                <p className="partial">
                  <Highlighted
                    text={state.partial}
                    term={state.selected?.term_en}
                  />
                  <span className="typing-dot" />
                </p>
              )}
            </>
          )}
        </div>
      </div>
      {state.selected && (
        <div className="focus-line">
          <Crosshair size={16} />
          <div>
            <small>
              {state.selected_manual
                ? "讲解者重点 · Presenter Highlight"
                : "检测到概念 · Detected concept"}
            </small>
            <strong>
              {state.selected.term_zh} <span>{state.selected.term_en}</span>
            </strong>
          </div>
        </div>
      )}
      {state.status === "ended" ? (
        <div className="empty-card">
          <Check size={28} />
          <h2>讲解已结束</h2>
          <p>Session complete</p>
          <Link to="/join" className="button secondary">
            加入新讲解
          </Link>
        </div>
      ) : (
        <>
          <div className="card-area">
            {displayed ? (
              <>
                <ExplanationCard card={displayed} />
                <button
                  className={"pin-button " + (pinned ? "pinned" : "")}
                  onClick={() => setPinned(pinned ? null : displayed)}
                  aria-label={pinned ? "Return to live" : "Pin current card"}
                >
                  <Pin size={16} />
                  {pinned ? "返回实时 · Return to live" : "固定 · Pin"}
                </button>
              </>
            ) : (
              <div className="empty-card">
                <Sparkles size={28} />
                <h3>{channel.pending ? "正在理解…" : "跟上你的思路"}</h3>
                <p>
                  {channel.pending
                    ? "Lumi is adapting the explanation."
                    : "Personalized explanations appear here."}
                </p>
                <div className="empty-dots">
                  <i />
                  <i />
                  <i />
                </div>
              </div>
            )}
          </div>
          {channel.pending && displayed && (
            <div className="generating">
              <span className="pulse-dot" /> 正在生成新的解释 · Generating
            </div>
          )}
          <div className="listener-actions">
            <button
              className="control"
              disabled={!channel.card}
              onClick={() => {
                setSwitching((v) => !v);
                setTarget("");
              }}
            >
              <Languages size={21} />
              <span>
                切换专业<small>Switch Major</small>
              </span>
            </button>
            <button
              className="control"
              disabled={!state.selected}
              onClick={() => channel.send("smart_question")}
            >
              <CircleHelp size={21} />
              <span>
                智能提问<small>Smart Question</small>
              </span>
            </button>
            <button
              className="control"
              disabled={!state.selected}
              onClick={() => channel.send("feedback")}
            >
              <CircleDot size={21} />
              <span>
                还是没懂<small>I'm Lost</small>
              </span>
            </button>
          </div>
          {switching && (
            <div className="switch-panel">
              <div className="section-line">
                <span>换一个角度 · Another perspective</span>
                <button
                  className="icon-btn"
                  onClick={() => setSwitching(false)}
                >
                  <X size={17} />
                </button>
              </div>
              <MajorGrid compact value={target} onChange={setTarget} />
              <button
                className="button primary compact"
                disabled={
                  !target || target === channel.major || channel.pending
                }
                onClick={() => {
                  channel.send("switch_major", { major: target });
                  setSwitching(false);
                }}
              >
                比较解释 · Compare <ArrowRight size={16} />
              </button>
            </div>
          )}
          {channel.comparison && (
            <div className="comparison">
              <SectionTag>SAME CONCEPT · NEW PERSPECTIVE</SectionTag>
              <div className="comparison-grid">
                <ExplanationCard
                  card={channel.comparison.original}
                  heading="原专业 · Original"
                />
                <ExplanationCard
                  card={channel.comparison.alternative}
                  heading="新视角 · Alternative"
                />
              </div>
              <button
                className="button compact secondary"
                style={{ marginTop: 12, width: "100%" }}
                onClick={() => {
                  setPinned(null);
                  channel.send("adopt_major");
                }}
              >
                应用新专业 · Use this major <Check size={16} />
              </button>
            </div>
          )}
          {(state.status === "qa" || channel.question) && (
            <div className="question-panel">
              <SectionTag>Q&A · 轮到你提问了</SectionTag>
              {channel.question ? (
                <>
                  <h3>{channel.question.question_zh}</h3>
                  <p>{channel.question.question_en}</p>
                  <small>
                    {channel.question.mode === "development"
                      ? "Development fixture"
                      : "AI-assisted question"}
                  </small>
                </>
              ) : (
                <>
                  <p>Ready to ask a question?</p>
                  <button
                    className="button compact primary"
                    disabled={!state.selected || channel.pending}
                    onClick={() => channel.send("smart_question")}
                  >
                    帮我提一个好问题 <Sparkles size={17} />
                  </button>
                </>
              )}
            </div>
          )}
        </>
      )}
      <ErrorNotice
        message={channel.error}
        retry={() => channel.send("retry_explanation")}
        dismiss={channel.clearError}
      />
    </section>
  );
}
function SessionRoute({ role }: { role: Role }) {
  const { sessionId } = useParams();
  const id = sessionId!;
  const token = readToken(id, role);
  if (role === "listener" && !token)
    return (
      <PageShell>
        <div className="setup-card">
          <h1>准备陪听</h1>
          <Link className="button primary" to={"/join/" + id}>
            选择你的专业
          </Link>
        </div>
      </PageShell>
    );
  return role === "presenter" ? (
    <Presenter key={id} id={id} token={token} />
  ) : role === "display" ? (
    <Display key={id} id={id} token={token} />
  ) : (
    <Listener key={id} id={id} token={token} />
  );
}
function Demo() {
  const [session, setSession] = useState<Created | null>(null),
    [tokens, setTokens] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [development, setDevelopment] = useState(false);
  const origin = useLanOrigin();
  async function setup() {
    setBusy(true);
    setError("");
    try {
      const result = await api<Created>("/sessions", {
        title: TITLE,
        language: "auto",
        development,
      });
      const a = await api<{ listener_token: string }>(
        "/sessions/" + result.id + "/join",
        { major: "media", background: "I understand video editing." },
      );
      const b = await api<{ listener_token: string }>(
        "/sessions/" + result.id + "/join",
        { major: "math", background: "" },
      );
      setTokens([a.listener_token, b.listener_token]);
      setSession(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="demo-page">
      <header className="page-nav">
        <Wordmark />
        <SectionTag>LIVE PRODUCT EXPERIENCE</SectionTag>
        <Link className="quiet-link" to="/">
          首页 <ArrowUpRight size={14} />
        </Link>
      </header>
      {!session ? (
        <div className="demo-launch">
          <div>
            <SectionTag>ONE PRESENTATION · TWO PERSPECTIVES</SectionTag>
            <h1>
              一场讲解，
              <br />
              <span className="accent">千人千解。</span>
            </h1>
            <p>One presenter. One shared display. Two independent listeners.</p>
            <label className="check-row">
              <input
                type="checkbox"
                checked={development}
                onChange={(e) => setDevelopment(e.target.checked)}
              />{" "}
              开发模式 · Offline development fixtures
            </label>
            <button className="button primary" onClick={setup} disabled={busy}>
              {busy ? "Connecting…" : "启动产品演示 · Launch demo"}
              <ArrowRight />
            </button>
            <ErrorNotice message={error} />
          </div>
          <div className="demo-launch-visual">
            <Orb />
          </div>
        </div>
      ) : (
        <>
          <div className="demo-toolbar">
            <div>
              <h2>
                演示台 <span>Demo studio</span>
              </h2>
              <span className="muted">
                Session {session.id} · Separate devices, shared session
              </span>
            </div>
            <div className="demo-links">
              <a
                href={
                  origin +
                  "/presenter/" +
                  session.id +
                  "#token=" +
                  session.presenter_token
                }
                target="_blank"
                rel="noreferrer"
              >
                <Smartphone size={16} /> Remote <ArrowUpRight size={13} />
              </a>
              <a
                href={
                  origin +
                  "/display/" +
                  session.id +
                  "#token=" +
                  session.presenter_token
                }
                target="_blank"
                rel="noreferrer"
              >
                <Monitor size={16} /> Display <ArrowUpRight size={13} />
              </a>
              <a
                href={origin + "/join/" + session.id}
                target="_blank"
                rel="noreferrer"
              >
                <Users size={16} /> Join <ArrowUpRight size={13} />
              </a>
              {tokens.map((token, i) => (
                <a
                  key={i}
                  href={origin + "/listener/" + session.id + "#token=" + token}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Headphones size={16} /> Listener {i + 1} <ArrowUpRight size={13} />
                </a>
              ))}
            </div>
          </div>
          <div className="demo-layout">
            <div className="demo-remote">
              <Presenter
                id={session.id}
                token={session.presenter_token}
                embedded
              />
            </div>
            <div className="demo-display">
              <Display
                id={session.id}
                token={session.presenter_token}
                embedded
              />
            </div>
            <div className="demo-listeners">
              <Listener id={session.id} token={tokens[0]} embedded />
              <Listener id={session.id} token={tokens[1]} embedded />
            </div>
          </div>
        </>
      )}
    </main>
  );
}
function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/create" element={<Create />} />
        <Route path="/join" element={<Join />} />
        <Route path="/join/:sessionId" element={<Join />} />
        <Route
          path="/presenter/:sessionId"
          element={<SessionRoute role="presenter" />}
        />
        <Route
          path="/display/:sessionId"
          element={<SessionRoute role="display" />}
        />
        <Route
          path="/listener/:sessionId"
          element={<SessionRoute role="listener" />}
        />
        <Route path="/demo" element={<Demo />} />
        <Route path="/live" element={<LiveHome />} />
        <Route path="/live/listener" element={<LiveListener />} />
        <Route path="/live/speaker" element={<LiveSpeaker />} />
        <Route path="*" element={<Landing />} />
      </Routes>
    </BrowserRouter>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
