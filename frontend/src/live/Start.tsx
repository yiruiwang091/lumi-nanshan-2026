import { useState } from "react";
import { ArrowRight, Mic, Play, RotateCcw } from "lucide-react";
import { Orb } from "../visuals";
import { ME, actions, type Live } from "./store";
import { startMic, stopMic, useMicError, vendor } from "./mic";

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
  return error ? (
    <p className="lv-error" role="alert">
      {error}
    </p>
  ) : (
    <p className="lv-privacy">
      用麦克风时，声音会发给{vendor}的语音服务转成文字，Lumi 不保存录音。
    </p>
  );
}

// 返回只是离开当前画面：先暂停，内容、提问和笔记都留着。
export function useHome(live: Live) {
  const [home, setHome] = useState(false);
  return {
    showStart: home || live.phase === "waiting",
    leave: (canStopOthers: boolean) => {
      if (live.phase === "speaking") {
        if (live.mode === "sample") actions.pause(live.elapsed);
        else if (live.mic === ME) stopMic();
        else if (canStopOthers) actions.stopAnyMic();
      }
      setHome(true);
      window.scrollTo(0, 0);
    },
    enter: () => setHome(false),
  };
}

export function Start({
  live,
  speaker = false,
  onEnter,
}: {
  live: Live;
  speaker?: boolean;
  onEnter: () => void;
}) {
  const begin = (action: () => void) => () => {
    onEnter();
    action();
  };
  return (
    <section className="lv-start">
      <strong className="lv-brand">Lumi 灵犀</strong>
      <div className="lv-scene">
        <Orb />
        <ul className="lv-voices">
          {VOICES.map((v) => (
            <li key={v}>{v}</li>
          ))}
        </ul>
      </div>
      <h1>{speaker ? "你放心讲，问题先帮你记着。" : "哦，原来是这个意思。"}</h1>
      <p>
        {speaker
          ? "讲完一段再看，大家最想问的排在最前面。"
          : "他讲他的专业，你听你的大白话。"}
      </p>
      <div className="lv-start-actions">
        {live.phase === "waiting" ? (
          <>
            <button className="lv-primary" onClick={begin(startMic)}>
              <Mic size={19} /> 打开麦克风，开始{speaker ? "讲" : "听"}
            </button>
            <button className="lv-secondary" onClick={begin(actions.play)}>
              <Play size={18} /> {speaker ? "播放示例" : "先看示例"}
            </button>
          </>
        ) : (
          <>
            <button className="lv-primary" onClick={onEnter}>
              回到刚才的内容 <ArrowRight size={19} />
            </button>
            {live.phase !== "speaking" && (
              <button className="lv-secondary" onClick={actions.restart}>
                <RotateCcw size={18} /> 清空，重新开始
              </button>
            )}
          </>
        )}
      </div>
      <MicNote />
    </section>
  );
}
