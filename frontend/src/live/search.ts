// 演讲者页的搜索：在讲过的话里找关键词，并从听众的问题里挑出可以点的词。
import type { Glossary } from "./content";
import type { LiveSegment, RankedQuestion } from "./store";

const has = (text: string | null | undefined, query: string) =>
  !!text && !!query && text.toLowerCase().includes(query.toLowerCase());

export const findHits = (visible: LiveSegment[], query: string) =>
  visible.filter((s) => has(s.shown, query)).map((s) => s.id);
export const relates = (q: RankedQuestion, query: string, hits: string[]) =>
  has(q.text, query) || has(q.term, query) || (!q.direct && hits.includes(q.seg));

// 直接提的问题没有指定段落：找出含有最多关键词的一段；一样多时，取离提问时最近的。
export function bestPassage(visible: LiveSegment[], words: string[], askedAt: string) {
  const from = visible.findIndex((s) => s.id === askedAt);
  return visible
    .map((s, i) => ({
      id: s.id,
      score: words.filter((w) => has(s.shown, w)).length,
      far: Math.abs(i - from),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.far - b.far)[0]?.id;
}

// 把一段话按关键词切开，方便标亮；不区分英文大小写。
export function splitBy(text: string, words: string[]) {
  const keys = words.filter(Boolean).sort((a, b) => b.length - a.length);
  if (!keys.length) return [{ text, hit: false }];
  const escaped = keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return text
    .split(new RegExp("(" + escaped.join("|") + ")", "gi"))
    .map((piece, i) => ({ text: piece, hit: i % 2 === 1 }))
    .filter((piece) => piece.text);
}

const COMMON = new Set(
  "什么 怎么 为什么 是不是 不是 就是 还是 还有 可以 可能 能够 一个 一种 一些 这个 那个 这些 那些 我们 你们 他们 它们 现在 时候 如果 因为 所以 但是 没有 知道 需要 应该 同时 只是 只能 多少 哪些 哪个 这样 那样 自己 以及 其他 the and for are was what why how can does this that with from you not".split(
    " ",
  ),
);
const segmenter =
  "Segmenter" in Intl ? new Intl.Segmenter("zh", { granularity: "word" }) : null;

// 难词优先，其次是问题里出现、演讲者也确实讲过的词。最多三个。
export function keywords(q: RankedQuestion, script: string, terms: Glossary): string[] {
  const words = [
    ...(q.term ? [q.term] : []),
    ...terms.split(q.text).filter((w) => terms.byName.has(w)),
    ...(segmenter
      ? [...segmenter.segment(q.text)].filter((w) => w.isWordLike).map((w) => w.segment)
      : []),
  ];
  const picked: string[] = [];
  for (const w of words)
    if (
      w.length > 1 &&
      !COMMON.has(w.toLowerCase()) &&
      has(script, w) &&
      !picked.some((p) => has(p, w))
    )
      picked.push(w);
  return picked.slice(0, 3);
}
