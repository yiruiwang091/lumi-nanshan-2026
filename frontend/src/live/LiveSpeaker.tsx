import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { PARTS, TITLE } from "./content";
import {
  actions,
  clock,
  useLive,
  type RankedQuestion,
} from "./store";
import { MicNote, Notice, RoomCode, Start, useLeave } from "./Start";
import { startMic, stopAnyMic } from "./mic";
import { enterRoom, leaveRoom, presenterKey } from "./room";
import { bestPassage, findHits, keywords, relates, splitBy } from "./search";
import "./live.css";

export function LiveSpeaker() {
  const live = useLive();
  const leave = useLeave(live);
  const [focus, setFocus] = useState<{
    q: RankedQuestion;
    seg: string;
    words: string[];
    note?: string;
  } | null>(null);
  const [peek, setPeek] = useState(false);
  const [tab, setTab] = useState<"questions" | "transcript">("transcript");
  const rows = useRef<Record<string, HTMLElement | null>>({});

  // 有演讲者凭证才能进这个面板；只是听众的话，先离开那一场，再重新开始。
  useEffect(() => {
    if (presenterKey()) void enterRoom("presenter");
    else leaveRoom();
  }, []);

  const isMic = live.mode === "mic";
  const items = live.questions;
  const waiting = items.filter((q) => !q.done);
  const resting = live.phase !== "speaking";
  // 两种状态：正在讲时只留稿子；停下来答疑时才有问题和搜索。
  const showList = resting || peek;

  const [draft, setDraft] = useState(""); // 输入框里的字
  const [typed, setTyped] = useState(""); // 真正拿来搜的字（拼音没选完时不搜）
  const [hitId, setHitId] = useState<string | null>(null);
  const query = showList ? typed.trim() : "";
  const hits = findHits(live.visible, query);
  const current = Math.max(0, hits.indexOf(hitId ?? ""));
  const related = (list: RankedQuestion[]) =>
    query ? list.filter((q) => relates(q, query, hits)) : list;
  const shownWaiting = related(waiting);
  const shownAnswered = related(items.filter((q) => q.done));
  const script = live.visible.map((s) => s.original).join("\n");

  // 开始讲以后，上一次的搜索和定位都清掉。
  useEffect(() => {
    if (showList) return;
    setFocus(null);
    setDraft("");
    setTyped("");
    setHitId(null);
  }, [showList]);

  // 正在讲时跟着最新一句走；如果演讲者自己往上翻了，就不打扰。
  const count = live.visible.length;
  const before = live.visible[count - 2]?.id;
  const newest = live.visible[count - 1]?.id;
  useEffect(() => {
    if (showList || !before || !newest) return;
    const box = rows.current[before]?.getBoundingClientRect();
    if (box && box.bottom > 0 && box.top < window.innerHeight)
      rows.current[newest]?.scrollIntoView({ behavior: "smooth", block: "center" });
    // 只在出现新的一句时检查一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newest]);

  function search(text: string, startAt?: string) {
    setTyped(text);
    setFocus(null);
    const found = findHits(live.visible, text.trim());
    const first = startAt && found.includes(startAt) ? startAt : found[0];
    setHitId(first ?? null);
    if (first) scrollTo(first);
  }
  function step(by: number) {
    if (!hits.length) return;
    const id = hits[(current + by + hits.length) % hits.length];
    setHitId(id);
    setFocus(null);
    setTab("transcript");
    scrollTo(id);
  }
  function pick(word: string, seg: string) {
    setDraft(word);
    setTab("transcript");
    search(word, seg);
  }
  function locate(q: RankedQuestion) {
    // 针对某一段提的，直接去那一段；直接提的，用问题里的词去稿子里找。
    const words = q.direct ? keywords(q, script, live.terms) : q.term ? [q.term] : [];
    const found = q.direct ? bestPassage(live.visible, words, q.seg) : q.seg;
    const seg = found ?? q.seg;
    const text = live.visible.find((x) => x.id === seg)?.original ?? "";
    const matched = words.filter((w) => splitBy(text, [w]).some((x) => x.hit));
    setFocus({
      q,
      seg,
      words,
      note: !q.direct
        ? undefined
        : found
          ? "根据「" + matched.join("」「") + "」找到这一段"
          : "稿子里没有相同的词，这是提问时正讲到的地方",
    });
    setDraft("");
    setTyped("");
    setTab("transcript");
    scrollTo(seg);
  }
  function scrollTo(id: string) {
    // 等手机上的“文字稿”标签显示出来后再滚动。
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        rows.current[id]?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        }),
      ),
    );
  }
  function next() {
    setFocus(null);
    setPeek(false);
    setTab("transcript");
    actions.nextPart();
  }
  function question(q: RankedQuestion) {
    const done = q.done;
    const seg = live.visible.find((s) => s.id === q.seg);
    const words = q.direct ? keywords(q, script, live.terms) : [];
    return (
      <li
        key={q.id}
        className={
          "lv-q" + (done ? " done" : "") + (focus?.q.id === q.id ? " on" : "")
        }
      >
        <b className="lv-q-n" aria-hidden="true">
          +{q.people}
        </b>
        <div className="lv-q-main">
          <button className="lv-q-body" onClick={() => locate(q)}>
            <strong>{q.text}</strong>
            <span>
              {q.people} 人想问
              {q.direct ? " · 直接提问" : seg && " · 针对 " + clock(seg.at) + " 这段"}
              {q.sample && " · 示例"}
            </span>
            {!q.direct && <q>{seg?.original}</q>}
          </button>
          {words.length > 0 && (
            <div className="lv-words">
              {words.map((w) => (
                <button
                  key={w}
                  aria-label={"在文字稿里找「" + w + "」"}
                  aria-pressed={query === w}
                  onClick={() => pick(w, q.seg)}
                >
                  <Search size={13} /> {w}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          className="lv-check"
          aria-pressed={done}
          aria-label={done ? "改为未解答" : "标记为已解答"}
          onClick={() => actions.toggleDone(q.id)}
        >
          <Check size={17} />
        </button>
      </li>
    );
  }

  if (live.phase === "waiting" && !live.room)
    return (
      <main className="lv lv-speaker">
        <Start speaker />
      </main>
    );
  return (
    <main className="lv lv-speaker">
      <header className="lv-top">
        <div>
          <div className="lv-title">
            <button
              className="lv-back"
              aria-label="返回开始界面"
              onClick={() => leave(true)}
            >
              <ArrowLeft size={20} /> 返回
            </button>
            <h1>{isMic ? "现场讲解" : TITLE}</h1>
          </div>
          <span className={"lv-status " + live.phase}>
            {(isMic
                  ? live.phase === "speaking"
                    ? "正在听"
                    : live.phase === "waiting"
                      ? "还没开始"
                      : live.phase === "ended"
                        ? "已结束"
                        : "已暂停"
                  : PARTS[live.part]) +
                " · " +
                clock(live.elapsed)}
          </span>
          <span className="lv-sample">
            {isMic ? "麦克风实时内容" : "示例内容"}
          </span>
          <RoomCode />
        </div>
        <div className="lv-controls">
          {live.phase === "speaking" && (
            <button
              className="lv-secondary"
              onClick={() =>
                isMic ? stopAnyMic() : actions.pause(live.elapsed)
              }
            >
              <Pause size={17} /> 暂停
            </button>
          )}
          {(live.phase === "paused" || live.phase === "waiting") && (
            <>
              {isMic && (
                <button
                  className="lv-secondary"
                  onClick={() => {
                    setFocus(null);
                    actions.restart();
                  }}
                >
                  <RotateCcw size={17} /> 清空
                </button>
              )}
              <button
                className="lv-primary"
                onClick={isMic ? () => startMic("presenter") : actions.play}
              >
                {isMic ? <Mic size={17} /> : <Play size={17} />}{" "}
                {live.phase === "waiting" ? "开始讲" : "继续讲"}
              </button>
            </>
          )}
          {live.phase === "break" && (
            <button className="lv-primary" onClick={next}>
              <Play size={17} /> 讲下一部分
            </button>
          )}
          {live.phase === "ended" && (
            <button
              className="lv-secondary"
              onClick={() => {
                setFocus(null);
                actions.restart();
              }}
            >
              <RotateCcw size={17} /> 清空并重新开始
            </button>
          )}
        </div>
      </header>

      <div className="lv-tabs" role="group" aria-label="切换内容">
        <button
          aria-pressed={tab === "transcript"}
          onClick={() => setTab("transcript")}
        >
          文字稿
        </button>
        <button
          aria-pressed={tab === "questions"}
          onClick={() => setTab("questions")}
        >
          问题 {shownWaiting.length > 0 && shownWaiting.length}
        </button>
      </div>

      <div className={"lv-desk show-" + tab + (showList ? " answering" : "")}>
        <section className="lv-script" aria-label="文字稿">
          {isMic && (
            <div className="lv-micinfo">
              {!live.ai && (
                <p>
                  <strong>还没填阿里云密钥：</strong>
                  现在只能记录原话。填好后，大白话会显示在听众页，这里仍然只显示你的原话。
                </p>
              )}
              <Notice />
              <MicNote />
            </div>
          )}
          {isMic && live.visible.length === 0 && (
            <p className="lv-hearing">
              {live.phase === "speaking"
                ? "正在听，请开始讲…"
                : live.phase === "waiting"
                  ? "点上面的场次号，可以让听众先进来。准备好了就点“开始讲”。"
                  : live.phase === "ended"
                    ? "这一场已经结束。"
                    : "已暂停。"}
            </p>
          )}
          {live.visible.map((seg, i) => {
            const first = i === 0 || live.visible[i - 1].part !== seg.part;
            const asked = waiting.filter(
              (q) => !q.direct && q.seg === seg.id,
            ).length;
            const focused = focus?.seg === seg.id;
            const here = focused || (!focus && hits[current] === seg.id);
            const marks = query ? [query] : focused ? focus.words : [];
            return (
              <div key={seg.id}>
                {first && seg.part >= 0 && (
                  <h2 className="lv-part">{PARTS[seg.part]}</h2>
                )}
                <article
                  ref={(el) => {
                    rows.current[seg.id] = el;
                  }}
                  className={"lv-row" + (here ? " focused" : "")}
                >
                  <time>{clock(seg.at)}</time>
                  <div>
                    <p>
                      {splitBy(seg.shown, marks).map((piece, k) =>
                        piece.hit ? (
                          <mark key={k}>{piece.text}</mark>
                        ) : (
                          <span key={k}>{piece.text}</span>
                        ),
                      )}
                      {seg.typing && <i className="lv-caret" />}
                    </p>
                    {focused && focus && (
                      <p className="lv-row-q">
                        {focus.q.text}
                        {focus.note && <small>{focus.note}</small>}
                      </p>
                    )}
                    {showList && asked > 0 && (
                      <div className="lv-meta">
                        <button
                          onClick={() => {
                            const q = waiting.find(
                              (x) => !x.direct && x.seg === seg.id,
                            );
                            if (q) locate(q);
                            setTab("questions");
                          }}
                        >
                          {asked} 个问题
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              </div>
            );
          })}
        </section>

        <aside className="lv-questions" aria-label="听众的问题">
          {!showList ? (
            <div className="lv-calm">
              <strong>{waiting.length}</strong>
              <h2>{waiting.length ? "个问题已经记下" : "个问题"}</h2>
              <p>先专心讲。{isMic ? "点“暂停”后" : "这一部分讲完后"}
                ，问题会自动出现在这里。</p>
              {waiting.length > 0 && (
                <button className="lv-quiet" onClick={() => setPeek(true)}>
                  现在就看
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="lv-q-head">
                <h2>
                  {query
                    ? shownWaiting.length
                      ? `${shownWaiting.length} 个问题和「${query}」有关`
                      : `没有和「${query}」有关的问题`
                    : waiting.length
                      ? waiting.length + " 个问题等你解答"
                      : "没有待解答的问题"}
                </h2>
                {!resting && (
                  <button className="lv-quiet" onClick={() => setPeek(false)}>
                    先收起
                  </button>
                )}
              </div>
              {shownWaiting.length > 0 && (
                <p className="lv-hint">想问的人多的排在前面。点一下，就能找到对应的原话。</p>
              )}
              <ul>{shownWaiting.map(question)}</ul>
              {shownAnswered.length > 0 && (
                <details>
                  <summary>已解答 {shownAnswered.length} 个</summary>
                  <ul>{shownAnswered.map(question)}</ul>
                </details>
              )}
            </>
          )}
        </aside>
      </div>
      {showList && live.visible.length > 0 && (
        <form
          className="lv-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            step(1);
          }}
        >
          <label>
            <Search size={18} />
            <input
              value={draft}
              placeholder="输入关键词，找到你讲过的地方"
              aria-label="搜索讲过的内容"
              enterKeyHint="search"
              autoComplete="off"
              onChange={(e) => {
                setDraft(e.target.value);
                if (!(e.nativeEvent as InputEvent).isComposing)
                  search(e.target.value);
              }}
              onCompositionEnd={(e) => search(e.currentTarget.value)}
            />
            {draft && (
              <button
                type="button"
                aria-label="清除搜索"
                onClick={() => {
                  setDraft("");
                  search("");
                }}
              >
                <X size={17} />
              </button>
            )}
          </label>
          {query && (
            <div className="lv-found">
              <span role="status">
                {hits.length
                  ? `讲过 ${hits.length} 处，第 ${current + 1} 处`
                  : `还没讲到「${query}」`}
              </span>
              {hits.length > 1 && (
                <>
                  <button type="button" aria-label="上一处" onClick={() => step(-1)}>
                    <ChevronUp size={20} />
                  </button>
                  <button type="button" aria-label="下一处" onClick={() => step(1)}>
                    <ChevronDown size={20} />
                  </button>
                </>
              )}
            </div>
          )}
        </form>
      )}
    </main>
  );
}
