import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Heart,
  Mic,
  MessageCircleQuestion,
  NotebookPen,
  Pause,
  Play,
  ThumbsUp,
  X,
} from "lucide-react";
import { MAJORS } from "../session";
import { useSearchParams } from "react-router-dom";
import { PARTS, TITLE, type Glossary } from "./content";
import {
  ME,
  actions,
  notes,
  useLive,
  useNotes,
  type LiveSegment,
  type RankedQuestion,
  type Reaction,
} from "./store";
import { MicNote, Notice, Start, useLeave } from "./Start";
import { startMic, stopMic, useMicHere } from "./mic";
import { enterRoom, joinRoom } from "./room";
import "./live.css";

type Mode = "ask" | "note";
const majorName = (id: string) => MAJORS.find((m) => m.id === id)?.zh ?? id;
type Open = { seg: string; term: string } | null;

function Original({
  seg,
  terms,
  open,
  onTerm,
}: {
  seg: LiveSegment;
  terms: Glossary;
  open: Open;
  onTerm: (term: string) => void;
}) {
  return (
    <p className="lv-original">
      {terms.split(seg.shown).map((piece, i) =>
        terms.byName.has(piece) ? (
          <button
            key={i}
            className={
              "lv-term" +
              (open?.seg === seg.id && open.term === piece ? " open" : "")
            }
            aria-label={"解释：" + piece}
            onClick={() => onTerm(piece)}
          >
            {piece}
          </button>
        ) : (
          <span key={i}>{piece}</span>
        ),
      )}
      {seg.typing && <i className="lv-caret" />}
    </p>
  );
}

function QuestionList({
  questions,
  onWithdraw,
}: {
  questions: RankedQuestion[];
  onWithdraw: (q: RankedQuestion) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? questions : questions.slice(0, 3);
  return (
    <ul className="lv-asks">
      {shown.map((q) => (
        <li key={q.id} className={q.done ? "done" : ""}>
          <div>
            <p>{q.text}</p>
            <span>
              {[q.mine && "我问的", q.sample && "示例", q.done && "已解答"]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          {q.mine && (
            <button className="lv-withdraw" onClick={() => onWithdraw(q)}>
              撤回
            </button>
          )}
          <button
            className="lv-plus"
            aria-pressed={q.voted}
            aria-label={
              q.people + " 人想问" + (q.voted ? "，你已加一" : "，我也想问")
            }
            title={q.mine ? "你提的问题，已经算你 1 个" : "我也想问"}
            disabled={q.mine || q.done}
            onClick={() => actions.toggleVote(q.id)}
          >
            +{q.people}
          </button>
        </li>
      ))}
      {questions.length > 3 && (
        <li>
          <button className="lv-quiet" onClick={() => setAll(!all)}>
            {all ? "收起" : "再看 " + (questions.length - 3) + " 个问题"}
          </button>
        </li>
      )}
    </ul>
  );
}

export function LiveListener() {
  const live = useLive();
  const leave = useLeave(live);
  const micHere = useMicHere();
  const showStart = live.phase === "waiting" && !live.room;
  const ranked = live.questions;
  const [params, setParams] = useSearchParams();
  const myNotes = useNotes();
  const [major, setMajor] = useState(
    () => localStorage.getItem("lumi.live.major") ?? "general",
  );
  const [open, setOpen] = useState<Open>(null);
  const [mode, setMode] = useState<Mode>("ask");
  const [target, setTarget] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [toast, setToast] = useState("");
  const [follow, setFollow] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  const lastY = useRef(0);
  const latest = live.visible.at(-1);
  const segId = open?.seg ?? target ?? latest?.id;
  const targetSeg = live.visible.find((s) => s.id === segId);
  const term = open ? live.terms.byName.get(open.term) : undefined;

  const byMajor =
    term && (term.byMajor?.[major] ?? (term.major === major ? term.note : ""));

  // 扫码进来时网址里带着场次号；进场后去掉，刷新时靠凭证回到同一场。
  useEffect(() => {
    const code = params.get("room");
    if (!code) void enterRoom("listener");
    else void joinRoom(code).then(() => setParams({}, { replace: true }));
    // 只在打开页面时做一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 自动跟随最新内容；往上翻时停下来，不打断阅读。
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const bottom =
        document.documentElement.scrollHeight - window.innerHeight - y;
      if (bottom < 40) setFollow(true);
      else if (y < lastY.current - 2) setFollow(false);
      lastY.current = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (showStart) window.scrollTo(0, 0);
    else if (follow)
      window.scrollTo(0, document.documentElement.scrollHeight);
  }, [follow, live.elapsed, live.phase, showStart]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function write(seg: string, next: Mode) {
    setTarget(seg);
    setMode(next);
    setOpen(null);
    input.current?.focus();
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value || !segId) return;
    if (mode === "ask") {
      if (!actions.ask(segId, value, open?.term, !open && !target)) return;
      setToast("已经记下，不显示名字，别人也能 +1");
    } else {
      notes.add(segId, value);
      setToast("笔记已保存，只有你能看到");
    }
    setText("");
    setTarget(null);
  }
  function withdraw(q: RankedQuestion) {
    if (!actions.toggleVote(q.id)) return;
    setToast(
      q.people > 1 ? "已撤回。还有别人想问，所以问题会保留" : "提问已撤回",
    );
  }
  function reaction(seg: string, kind: Reaction) {
    const { count, mine } = live.reactions(seg)[kind];
    const Icon = kind === "like" ? ThumbsUp : Heart;
    return (
      <button
        className={"lv-act " + kind + (mine ? " on" : "")}
        aria-pressed={mine}
        aria-label={kind === "like" ? "点赞" : "比心"}
        onClick={() => actions.react(seg, kind)}
      >
        <Icon size={17} />
        {count > 0 && <span>{count}</span>}
      </button>
    );
  }

  const status = {
    waiting: "还没开始",
    speaking: live.mode === "mic" ? "正在听" : "正在讲",
    paused: "已暂停",
    break: "答疑中",
    ended: "已结束",
  }[live.phase];

  const isMic = live.mode === "mic";
  if (showStart)
    return (
      <main className="lv lv-listener">
        <Start />
      </main>
    );
  return (
    <main className="lv lv-listener">
      <header className="lv-top lv-top-listener">
        <div className="lv-title">
          <button
            className="lv-back"
            aria-label="返回开始界面"
            onClick={() => {
              setOpen(null);
              leave(false);
            }}
          >
            <ArrowLeft size={20} /> 返回
          </button>
          <h1>{isMic ? "现场讲解" : TITLE}</h1>
        </div>
        {/* 演讲者那边在收音时，听众不能替 TA 停掉。 */}
        {live.phase === "speaking" && (!isMic || micHere) && (
          <button
            className="lv-secondary"
            onClick={() => (isMic ? stopMic() : actions.pause(live.elapsed))}
          >
            <Pause size={17} /> 暂停
          </button>
        )}
        {live.phase === "paused" && (!isMic || live.room?.canSpeak) && (
          <button
            className="lv-primary"
            onClick={isMic ? () => startMic("listener") : actions.play}
          >
            {isMic ? <Mic size={17} /> : <Play size={17} />} 继续
          </button>
        )}
        <div className="lv-where">
          <span className={"lv-status " + live.phase}>{status}</span>
          <span className="lv-sample">
            {isMic ? "麦克风实时内容" : "示例内容"}
          </span>
        </div>
        <label className="lv-major">
          <span>我的专业</span>
          <select
            value={major}
            onChange={(e) => {
              setMajor(e.target.value);
              actions.setMajor(e.target.value);
            }}
          >
            {MAJORS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.zh}
              </option>
            ))}
          </select>
        </label>
      </header>

      {isMic && (
        <section className="lv-micinfo">
          {!live.ai && live.room?.loaded && (
            <p>
              <strong>还没填阿里云密钥：</strong>
              现在只能把听到的话写成文字，不会变成大白话。发光的词也只认识提前准备好的量子计算词汇。
            </p>
          )}
          <Notice />
          {live.room?.canSpeak && <MicNote />}
          {live.visible.length === 0 && (
            <p className="lv-hearing">
              {!live.room?.loaded
                ? "正在进入…"
                : live.phase === "speaking"
                  ? "正在听…"
                  : live.phase === "waiting"
                    ? "已进入场次 " + live.room.code + "，演讲者还没开始。"
                    : live.phase === "ended"
                      ? "这场讲解已经结束。"
                      : "已暂停。"}
            </p>
          )}
        </section>
      )}

      <ol className="lv-feed">
        {live.visible.map((seg, i) => {
          const first = i === 0 || live.visible[i - 1].part !== seg.part;
          const questions = ranked.filter((q) => q.seg === seg.id);
          return (
            <li key={seg.id}>
              {first && seg.part >= 0 && (
                <h2 className="lv-part">{PARTS[seg.part]}</h2>
              )}
              <article
                className={
                  "lv-seg" +
                  (seg.id === latest?.id ? " latest" : "") +
                  (seg.id === target ? " target" : "")
                }
              >
                <h3 className="lv-tag">演讲者原话</h3>
                <Original
                  seg={seg}
                  terms={live.terms}
                  open={open}
                  onTerm={(name) => {
                    setOpen({ seg: seg.id, term: name });
                    actions.tapTerm(seg.id, name);
                  }}
                />
                {/* 没有实际内容的话（比如“我们看下一页”），AI 返回空，就不显示。 */}
                {live.ai && !(seg.state === "ready" && !seg.plain) && (
                  <div className="lv-box">
                    <h3 className="lv-tag plain">
                      大白话
                      {seg.state === "ready" && seg.major && " · " + majorName(seg.major)}
                    </h3>
                    <p
                      className={
                        "lv-plain" + (seg.state === "ready" ? "" : " pending")
                      }
                    >
                      {seg.state === "ready"
                        ? seg.plain
                        : seg.state === "typing"
                          ? "等这句说完…"
                          : seg.state === "failed"
                            ? "AI 这次没有成功，请先看上面的原话。"
                            : "正在变成大白话…"}
                    </p>
                    {seg.state === "ready" && seg.link && seg.major === major && (
                      <p className="lv-bymajor">
                        <b>结合你的专业</b>
                        {seg.link}
                      </p>
                    )}
                    {seg.state === "ready" && seg.major && seg.major !== major && (
                      <p className="lv-corrected">
                        {seg.rewriting ? (
                          "正在换成你的专业…"
                        ) : (
                          <button className="lv-quiet" onClick={() => actions.rewrite(seg.id)}>
                            换成我的专业
                          </button>
                        )}
                      </p>
                    )}
                    {seg.state === "ready" && seg.corrected && (
                      <p className="lv-corrected">
                        演讲者中途改口，这里只写最后的意思
                      </p>
                    )}
                    {seg.state === "ready" && seg.unsure && (
                      <p className="lv-corrected">
                        这里可能需要跟演讲者确认：{seg.unsure}
                      </p>
                    )}
                  </div>
                )}
                {!live.ai && seg.id === latest?.id && (
                  <div className="lv-box">
                    <h3 className="lv-tag plain">大白话</h3>
                    <p className="lv-plain pending">
                      还没填阿里云密钥，所以这里暂时是空的。不是出错了，上面的原话仍会照常记录。
                    </p>
                  </div>
                )}
                {seg.ready && (
                  <div className="lv-acts">
                    {reaction(seg.id, "like")}
                    {reaction(seg.id, "heart")}
                    <button
                      className="lv-act"
                      onClick={() => write(seg.id, "note")}
                    >
                      <NotebookPen size={17} /> 笔记
                    </button>
                    <button
                      className="lv-act"
                      onClick={() => write(seg.id, "ask")}
                    >
                      <MessageCircleQuestion size={17} /> 提问
                    </button>
                  </div>
                )}
                {questions.length > 0 && (
                  <QuestionList questions={questions} onWithdraw={withdraw} />
                )}
                {myNotes
                  .filter((n) => n.seg === seg.id && (n.from ?? ME) === ME)
                  .map((n) => (
                    <p className="lv-mine note" key={n.id}>
                      <b>笔记</b>
                      <span>{n.text}</span>
                      <button
                        aria-label="删除笔记"
                        onClick={() => notes.remove(n.id)}
                      >
                        <X size={15} />
                      </button>
                    </p>
                  ))}
              </article>
            </li>
          );
        })}
      </ol>

      {live.phase !== "speaking" && ranked.length > 0 && (
        <section className="lv-ranking">
          <h2>大家最想问的</h2>
          <QuestionList questions={ranked} onWithdraw={withdraw} />
        </section>
      )}
      {live.phase === "break" && (
        <section className="lv-break">
          <p>这一部分讲完了，演讲者正在看大家的问题。</p>
          <button className="lv-quiet" onClick={actions.nextPart}>
            示例：继续播放下一部分
          </button>
        </section>
      )}
      {isMic && live.phase === "paused" && (
        <section className="lv-break">
          <button className="lv-quiet" onClick={actions.restart}>
            {live.room?.canSpeak ? "清空内容，回到开始界面" : "离开这场讲解"}
          </button>
        </section>
      )}
      {live.phase === "ended" && (
        <section className="lv-break">
          <p>讲解结束了。你可以往上翻，回看内容和自己的笔记。</p>
          <button className="lv-quiet" onClick={actions.restart}>
            {isMic ? "回到开始界面" : "示例：清空并重新开始"}
          </button>
        </section>
      )}

      <div className="lv-dock">
        {!follow && !open && (
          <button className="lv-latest" onClick={() => setFollow(true)}>
            <ArrowDown size={16} /> 回到最新
          </button>
        )}
        {toast && (
          <p className="lv-toast" role="status">
            {toast}
          </p>
        )}
        {term && (
          <section className="lv-sheet" role="dialog" aria-label={term.name}>
            <button
              className="lv-close"
              aria-label="关闭解释"
              onClick={() => setOpen(null)}
            >
              <X size={20} />
            </button>
            <h2>
              {term.name} <small>{term.en}</small>
            </h2>
            <p className="lv-explain">{term.plain}</p>
            {byMajor && (
              <p className="lv-bymajor">
                <b>结合你的专业</b>
                {byMajor}
              </p>
            )}
            {term.precise && (
              <details key={term.name}>
                <summary>想再准确一点</summary>
                <p>{term.precise}</p>
              </details>
            )}
          </section>
        )}
          <form className="lv-composer" onSubmit={submit}>
            <div className="lv-context">
              <div className="lv-modes" role="group" aria-label="输入类型">
                <button
                  type="button"
                  aria-pressed={mode === "ask"}
                  onClick={() => setMode("ask")}
                >
                  提问
                </button>
                <button
                  type="button"
                  aria-pressed={mode === "note"}
                  onClick={() => setMode("note")}
                >
                  笔记
                </button>
              </div>
              <span className="lv-about">
                {open
                  ? "关于「" + open.term + "」"
                  : target
                    ? "关于：" + targetSeg?.original
                    : "关于刚讲的这一段"}
              </span>
              {target && !open && (
                <button
                  type="button"
                  className="lv-clear"
                  aria-label="改回刚讲的这一段"
                  onClick={() => setTarget(null)}
                >
                  <X size={15} />
                </button>
              )}
            </div>
            <div className="lv-line">
              <input
                ref={input}
                value={text}
                maxLength={200}
                aria-label={mode === "ask" ? "向演讲者提问" : "写笔记"}
                placeholder={
                  mode === "ask"
                    ? "哪里没听懂？问演讲者"
                    : "记一笔，只有自己能看到"
                }
                onChange={(e) => setText(e.target.value)}
              />
              <button aria-label="发送" disabled={!text.trim() || !segId}>
                <ArrowUp size={20} />
              </button>
            </div>
          </form>
      </div>
    </main>
  );
}
