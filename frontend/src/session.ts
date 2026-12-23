import { useCallback, useEffect, useRef, useState } from "react";

export type Role = "presenter" | "display" | "listener";
export type Concept = {
  id: string;
  term_zh: string;
  term_en: string;
  description: string;
  box?: number[];
  source?: string;
  original_phrase?: string;
};
export type Card = {
  concept_id: string;
  concept_zh: string;
  concept_en: string;
  explanation_zh: string;
  explanation_en: string;
  analogy_limitation_zh: string;
  analogy_limitation_en: string;
  needs_verification: boolean;
  major: string;
  speaker_words: string;
  reference: string;
  mode: string;
};
export type SessionState = {
  id: string;
  title: string;
  language: string;
  status: string;
  source: string;
  development: boolean;
  slide: number;
  pointer: { x: number; y: number } | null;
  spotlight: boolean;
  selected: Concept | null;
  selected_manual: boolean;
  listener_count: number;
  presenter_connected: boolean;
  transcript: string[];
  partial: string;
  capture_requested: boolean;
  audio_active: boolean;
  audio_level: number;
  feedback: Record<string, number>;
};
export type Comparison = { original: Card; alternative: Card };
export type Question = {
  question_zh: string;
  question_en: string;
  mode: string;
};
export type Connection = ReturnType<typeof useSession>;
export const MAJORS = [
  { id: "media", zh: "传媒与设计", en: "Media & Design" },
  { id: "math", zh: "数学与数据科学", en: "Mathematics & Data Science" },
  { id: "engineering", zh: "计算机与工程", en: "Computing & Engineering" },
  { id: "business", zh: "商业与金融", en: "Business & Finance" },
  {
    id: "humanities",
    zh: "人文与社会科学",
    en: "Humanities & Social Sciences",
  },
  { id: "general", zh: "通识入门", en: "General Beginner" },
];
export const majorName = (id: string) =>
  MAJORS.find((m) => m.id === id) ?? MAJORS[5];
export async function api<T>(path: string, data?: unknown): Promise<T> {
  const result = await fetch(
    "/api/v1" + path,
    data === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
  );
  const body = await result.json();
  if (!result.ok)
    throw new Error(
      typeof body.detail === "string"
        ? body.detail
        : "请求失败 · Request failed",
    );
  return body;
}
export const tokenKey = (id: string, role: Role) => "lumi:" + id + ":" + role;
export function readToken(id: string, role: Role) {
  const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
  if (token) {
    sessionStorage.setItem(tokenKey(id, role), token);
    return token;
  }
  return sessionStorage.getItem(tokenKey(id, role)) || "";
}
export function useLanOrigin() {
  const [origin, setOrigin] = useState(window.location.origin);
  useEffect(() => {
    if (!["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname))
      return;
    api<{ lan_ip: string }>("/network")
      .then(({ lan_ip }) => {
        if (lan_ip && lan_ip !== "127.0.0.1") {
          const url = new URL(window.location.origin);
          url.hostname = lan_ip;
          setOrigin(url.origin);
        }
      })
      .catch(() => {});
  }, []);
  return origin;
}
export function useSession(id: string, role: Role, token: string) {
  const socket = useRef<WebSocket | null>(null);
  const [state, setState] = useState<SessionState | null>(null);
  const [connection, setConnection] = useState<
    "connecting" | "connected" | "reconnecting" | "failed"
  >("connecting");
  const [authorized, setAuthorized] = useState(false);
  const [major, setMajor] = useState("");
  const [card, setCard] = useState<Card | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [audioReady, setAudioReady] = useState(0);
  const [reconnect, setReconnect] = useState(0);
  const seq = useRef(0);
  useEffect(() => {
    let closed = false,
      timer: ReturnType<typeof setTimeout> | undefined,
      attempts = 0;
    function open() {
      const protocol = location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(protocol + "//" + location.host + "/ws/" + id);
      socket.current = ws;
      ws.onopen = () => ws.send(JSON.stringify({ type: "hello", role, token }));
      ws.onmessage = (e) => {
        let msg;
        try {
          msg = JSON.parse(e.data);
        } catch {
          return;
        }
        if (msg.state) setState(msg.state);
        switch (msg.type) {
          case "session_joined":
            attempts = 0;
            setConnection("connected");
            setAuthorized(msg.authorized);
            setError("");
            break;
          case "private_state":
            setMajor(msg.major);
            setCard(msg.card);
            setComparison(msg.comparison);
            setQuestion(msg.question);
            setPending(false);
            break;
          case "explanation_pending":
            setPending(true);
            setError("");
            setComparison(null);
            setQuestion(null);
            break;
          case "card_ready":
            setCard(msg.card);
            setPending(false);
            break;
          case "comparison_ready":
            setComparison(msg.comparison);
            setPending(false);
            break;
          case "question_ready":
            setQuestion(msg.question);
            setPending(false);
            break;
          case "audio_ready":
            setAudioReady((v) => v + 1);
            break;
          case "error":
            setError(msg.message);
            setPending(false);
            break;
          case "session_ended":
            setPending(false);
            break;
        }
      };
      ws.onclose = (e) => {
        if (closed) return;
        if (e.code === 4003 || e.code === 4004) {
          setConnection("failed");
          setError(
            e.code === 4003
              ? "无访问权限 · Access denied"
              : "讲解不存在 · Session not found",
          );
          return;
        }
        setConnection("reconnecting");
        timer = setTimeout(open, Math.min(5000, 400 * 2 ** attempts++));
      };
      ws.onerror = () => ws.close();
    }
    open();
    const ping = setInterval(() => {
      if (socket.current?.readyState === WebSocket.OPEN)
        socket.current.send(JSON.stringify({ type: "ping" }));
    }, 15000);
    return () => {
      closed = true;
      clearInterval(ping);
      clearTimeout(timer);
      socket.current?.close();
      socket.current = null;
    };
  }, [id, role, token, reconnect]);
  const send = useCallback(
    (type: string, payload: Record<string, unknown> = {}) => {
      if (socket.current?.readyState !== WebSocket.OPEN) return false;
      socket.current.send(
        JSON.stringify({ type, payload, id: Date.now() + "-" + ++seq.current }),
      );
      if (
        ["switch_major", "smart_question", "retry_explanation"].includes(type)
      ) {
        setPending(true);
        setError("");
      }
      return true;
    },
    [],
  );
  const sendAudio = useCallback((buffer: ArrayBuffer) => {
    const ws = socket.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > 640000)
      return false;
    ws.send(buffer);
    return true;
  }, []);
  return {
    state,
    connection,
    authorized,
    major,
    card,
    comparison,
    question,
    pending,
    error,
    audioReady,
    send,
    sendAudio,
    clearError: () => setError(""),
    retry: () => {
      setError("");
      setConnection("connecting");
      setReconnect((v) => v + 1);
    },
  };
}
