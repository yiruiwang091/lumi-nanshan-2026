import { useEffect, useRef, useState } from "react";
import type { Connection } from "./session";

export function encodePCM(samples: Float32Array, rate: number): ArrayBuffer {
  const size = Math.floor((samples.length * 16000) / rate);
  const result = new Int16Array(size);
  for (let i = 0; i < size; i++) {
    const from = Math.floor((i * rate) / 16000);
    const to = Math.max(from + 1, Math.floor(((i + 1) * rate) / 16000));
    let sum = 0;
    for (let j = from; j < Math.min(to, samples.length); j++) sum += samples[j];
    const value = Math.min(1, Math.max(-1, sum / (to - from)));
    result[i] = value < 0 ? value * 32768 : value * 32767;
  }
  return result.buffer;
}

export function useAudio(channel: Connection) {
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const [armed, setArmed] = useState(false);
  const [level, setLevel] = useState(0);
  const resource = useRef<{
    context?: AudioContext;
    stream?: MediaStream;
    processor?: ScriptProcessorNode;
    pending?: () => void;
    active: boolean;
    kind?: string;
  }>({ active: false });
  const stopRef = useRef<() => void>(() => {});
  const state = channel.state;

  function release(notify = true) {
    const item = resource.current;
    item.active = false;
    item.pending = undefined;
    item.processor?.disconnect();
    item.stream?.getTracks().forEach((track) => track.stop());
    if (item.context && item.context.state !== "closed")
      void item.context.close();
    resource.current = { active: false };
    if (notify && item.kind) channel.send("audio_stop");
    setStatus("idle");
    setLevel(0);
  }
  stopRef.current = () => release();
  useEffect(() => {
    resource.current.pending?.();
  }, [channel.audioReady]);
  useEffect(() => {
    if (
      channel.connection !== "connected" ||
      state?.status === "ended" ||
      state?.status === "qa" ||
      (resource.current.active &&
        state?.status === "paused" &&
        !state.audio_active)
    )
      release(false);
  }, [channel.connection, state?.status, state?.audio_active]);
  useEffect(() => () => stopRef.current(), []);
  useEffect(() => {
    if (channel.error && status === "starting") {
      release(false);
      setError(channel.error);
    }
  }, [channel.error, status]);
  useEffect(() => {
    if (
      state?.capture_requested &&
      armed &&
      status === "idle" &&
      !state.audio_active
    )
      void startMic();
  }, [state?.capture_requested, armed, status]);

  async function startMic() {
    if (resource.current.kind) return;
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "麦克风需要 HTTPS 或 localhost · Microphone needs HTTPS or localhost",
      );
      return;
    }
    setArmed(true);
    setStatus("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      const context = new AudioContext();
      await context.resume();
      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(4096, 1, 1);
      resource.current = {
        context,
        stream,
        processor,
        active: false,
        kind: "mic",
      };
      processor.onaudioprocess = (e) => {
        if (!resource.current.active) return;
        const samples = e.inputBuffer.getChannelData(0);
        const level = Math.min(
          1,
          Math.sqrt(samples.reduce((s, v) => s + v * v, 0) / samples.length) *
            5,
        );
        setLevel(level);
        channel.send("audio_level", { level });
        channel.sendAudio(encodePCM(samples, context.sampleRate));
      };
      source.connect(processor);
      const mute = context.createGain();
      mute.gain.value = 0;
      processor.connect(mute);
      mute.connect(context.destination);
      resource.current.pending = () => {
        resource.current.active = true;
        resource.current.pending = undefined;
        setStatus("mic");
      };
      if (!channel.send("audio_start", { source: "mic" }))
        throw new Error("连接断开 · Connection unavailable");
    } catch {
      release(false);
      setArmed(false);
      setError("无法访问麦克风 · Microphone unavailable or permission denied");
    }
  }

  async function playFile(file: File) {
    if (resource.current.kind) return;
    setError("");
    setProgress(0);
    setStatus("starting");
    try {
      const context = new AudioContext();
      const audio = await context.decodeAudioData(await file.arrayBuffer());
      if (audio.duration > 300) {
        await context.close();
        throw new Error(
          "请选择 5 分钟内的录音 · Select a recording under 5 min",
        );
      }
      const offline = new OfflineAudioContext(
        1,
        Math.ceil(audio.duration * 16000),
        16000,
      );
      const source = offline.createBufferSource();
      source.buffer = audio;
      source.connect(offline.destination);
      source.start();
      const pcm = new Int16Array(
        encodePCM((await offline.startRendering()).getChannelData(0), 16000),
      );
      await context.close();
      resource.current = { active: false, kind: "recorded" };
      resource.current.pending = async () => {
        const item = resource.current;
        item.active = true;
        item.pending = undefined;
        setStatus("recorded");
        const started = performance.now();
        for (
          let offset = 0;
          offset < pcm.length && item.active;
          offset += 1600
        ) {
          const chunk = pcm.slice(offset, offset + 1600).buffer;
          const frames = new Int16Array(chunk);
          const level = Math.min(
            1,
            Math.sqrt(
              frames.reduce((sum, v) => sum + (v / 32768) ** 2, 0) /
                frames.length,
            ) * 5,
          );
          channel.send("audio_level", { level });
          if (!channel.sendAudio(chunk)) {
            setError("音频连接中断 · Audio connection interrupted");
            break;
          }
          setProgress(Math.min(100, (offset / pcm.length) * 100));
          const delay = started + (offset + 1600) / 16 - performance.now();
          if (delay > 0)
            await new Promise((resolve) => setTimeout(resolve, delay));
        }
        if (item.active) {
          setProgress(100);
          release();
        }
      };
      if (!channel.send("audio_start", { source: "recorded" }))
        throw new Error("连接断开 · Connection unavailable");
    } catch (e) {
      release(false);
      setError(
        e instanceof Error ? e.message : "无法读取音频 · Cannot decode audio",
      );
    }
  }
  return {
    status,
    error,
    progress,
    level,
    armed,
    startMic,
    playFile,
    stop: () => {
      setArmed(false);
      release();
    },
  };
}
