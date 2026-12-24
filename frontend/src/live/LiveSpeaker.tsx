import { useRef, useState } from "react";
import { ArrowLeft, Check, Heart, Mic, Pause, Play, RotateCcw, ThumbsUp } from "lucide-react";
import {
  PARTS,
  SAMPLE_LIKES,
  SAMPLE_TAPS,
  TITLE,
  splitTerms,
  termByName,
} from "./content";
import {
  ME,
  actions,
  clock,
  rankQuestions,
  useLive,
  type RankedQuestion,
} from "./store";
import { MicNote, Start, useHome } from "./Start";
import { startMic, stopMic } from "./mic";
import "./live.css";

export function LiveSpeaker() {
  const live = useLive();
  const { showStart, leave, enter } = useHome(live);
  const [focus, setFocus] = useState<RankedQuestion | null>(null);
  const [peek, setPeek] = useState(false);
  const [tab, setTab] = useState<"questions" | "transcript">("transcript");
  const rows = useRef<Record<string, HTMLElement | null>>({});

  const isMic = live.mode === "mic";
  const items = rankQuestions(live);
  const waiting = items.filter((q) => !q.done);
  const answered = items.filter((q) => q.done);
  const resting = live.phase !== "speaking";
  const showList = resting || peek;

  function locate(q: RankedQuestion) {
    setFocus(q);
    setTab("transcript");
    // 等手机上的“文字稿”标签显示出来后再滚动。
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        rows.current[q.seg]?.scrollIntoView({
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
    return (
      <li
        key={q.id}
        className={
          "lv-q" + (done ? " done" : "") + (focus?.id === q.id ? " on" : "")
        }
      >
        <b className="lv-q-n" aria-hidden="true">
          +{q.people}
        </b>
        <button className="lv-q-body" onClick={() => locate(q)}>
          <strong>{q.text}</strong>
          <span>
            {q.people} 人想问
            {q.term && " · " + q.term}
            {q.sample && " · 示例"}
          </span>
          <q>{live.visible.find((s) => s.id === q.seg)?.original}</q>
        </button>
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

  if (showStart)
    return (
      <main className="lv lv-speaker">
        <Start live={live} speaker onEnter={enter} />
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
                    : "已暂停"
                  : PARTS[live.part]) +
                " · " +
                clock(live.elapsed)}
          </span>
          <span className="lv-sample">
            {isMic ? "麦克风实时内容" : "示例内容"}
          </span>
        </div>
        <div className="lv-controls">
          {live.phase === "speaking" && (
            <button
              className="lv-secondary"
              onClick={() =>
                !isMic
                  ? actions.pause(live.elapsed)
                  : live.mic === ME
                    ? stopMic()
                    : actions.stopAnyMic()
              }
            >
              <Pause size={17} /> 暂停
            </button>
          )}
          {live.phase === "paused" && (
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
                onClick={isMic ? startMic : actions.play}
              >
                {isMic ? <Mic size={17} /> : <Play size={17} />} 继续讲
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
          问题 {waiting.length > 0 && waiting.length}
        </button>
      </div>

      <div className={"lv-desk show-" + tab}>
        <section className="lv-script" aria-label="文字稿">
          {isMic && (
            <div className="lv-micinfo">
              <p>
                <strong>还没接上 AI：</strong>
                现在只能记录原话。接上后，大白话会显示在听众页，这里仍然只显示你的原话。
              </p>
              <MicNote />
            </div>
          )}
          {isMic && live.visible.length === 0 && (
            <p className="lv-hearing">
              {live.phase === "speaking" ? "正在听，请开始讲…" : "已暂停。"}
            </p>
          )}
          {live.visible.map((seg, i) => {
            const first = i === 0 || live.visible[i - 1].part !== seg.part;
            const count = waiting.filter((q) => q.seg === seg.id).length;
            const focused = focus?.seg === seg.id;
            const [likes, hearts] = (["like", "heart"] as const).map(
              (kind, k) =>
                (live.reactions[seg.id + ":" + kind]?.length ?? 0) +
                (seg.ready ? (SAMPLE_LIKES[seg.id]?.[k] ?? 0) : 0),
            );
            const taps = [...termByName.keys()]
              .map((name) => {
                const key = seg.id + ":" + name;
                return {
                  name,
                  n:
                    (live.taps[key]?.length ?? 0) +
                    (seg.ready ? (SAMPLE_TAPS[key] ?? 0) : 0),
                };
              })
              .filter((t) => t.n > 0)
              .sort((a, b) => b.n - a.n)[0];
            return (
              <div key={seg.id}>
                {first && seg.part >= 0 && (
                  <h2 className="lv-part">{PARTS[seg.part]}</h2>
                )}
                <article
                  ref={(el) => {
                    rows.current[seg.id] = el;
                  }}
                  className={"lv-row" + (focused ? " focused" : "")}
                >
                  <time>{clock(seg.at)}</time>
                  <div>
                    <p>
                      {splitTerms(seg.shown).map((piece, k) =>
                        focused && focus?.term === piece ? (
                          <mark key={k}>{piece}</mark>
                        ) : (
                          <span key={k}>{piece}</span>
                        ),
                      )}
                      {seg.typing && <i className="lv-caret" />}
                    </p>
                    {focused && focus && (
                      <p className="lv-row-q">{focus.text}</p>
                    )}
                    <div className="lv-meta">
                      {count > 0 && (
                        <button
                          onClick={() => {
                            const q = waiting.find((x) => x.seg === seg.id);
                            if (q) setFocus(q);
                            setPeek(true);
                            setTab("questions");
                          }}
                        >
                          {count} 个问题
                        </button>
                      )}
                      {taps && (
                        <span>
                          {taps.n} 人点开「{taps.name}」
                        </span>
                      )}
                      {likes > 0 && (
                        <span aria-label={likes + " 个赞"}>
                          <ThumbsUp size={14} /> {likes}
                        </span>
                      )}
                      {hearts > 0 && (
                        <span aria-label={hearts + " 个比心"}>
                          <Heart size={14} /> {hearts}
                        </span>
                      )}
                    </div>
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
                  {waiting.length
                    ? waiting.length + " 个问题等你解答"
                    : "没有待解答的问题"}
                </h2>
                {!resting && (
                  <button className="lv-quiet" onClick={() => setPeek(false)}>
                    先收起
                  </button>
                )}
              </div>
              {waiting.length > 0 && (
                <p className="lv-hint">按想问的人数排序，点问题会定位到原话。</p>
              )}
              <ul>{waiting.map(question)}</ul>
              {answered.length > 0 && (
                <details>
                  <summary>已解答 {answered.length} 个</summary>
                  <ul>{answered.map(question)}</ul>
                </details>
              )}
            </>
          )}
        </aside>
      </div>
    </main>
  );
}
