// 示例讲解内容。现场讲解的内容来自后端（见 room.ts），不会用到这里的大白话。
export type Term = {
  name: string;
  en: string;
  plain: string;
  precise: string;
  byMajor?: Record<string, string>;
  major?: string; // 现场讲解：这条解释是写给哪个专业的
  note?: string; // 现场讲解：和这个专业的联系，没有贴切的就是空的
};
export type Segment = {
  id: string;
  part: number;
  original: string;
  plain: string;
  corrected?: boolean; // 演讲者中途改口，大白话只写最后的意思
};
export type SampleQuestion = {
  id: string;
  seg: string;
  text: string;
  people: number;
  direct?: boolean;
  term?: string;
};

export const TITLE = "量子计算入门";
export const PARTS = ["量子计算是什么", "它为什么可能更快", "现在难在哪里"];

export const SEGMENTS: Segment[] = [
  {
    id: "s1",
    part: 0,
    original: "量子计算依托量子力学原理搭建量子系统，使用量子比特处理信息。",
    plain:
      "量子计算是一种新的计算方式：它利用微观世界特有的规律来处理信息，和普通电脑的原理不一样。",
  },
  {
    id: "s2",
    part: 0,
    original:
      "经典计算机以比特为基本单位，每个比特在任一时刻只能取 0 或 1；量子比特则可以处于叠加态，同时带有 0 和 1 两种成分。",
    plain:
      "普通电脑的最小单位像开关，只有“开”和“关”。量子计算的最小单位，在被查看之前，两种可能可以同时存在。",
  },
  {
    id: "s3",
    part: 0,
    original:
      "对量子比特进行测量时，叠加态会坍缩，我们只能得到 0 或 1 中的一个结果。",
    plain: "但只要去看结果，它就会定下来。每次只能看到 0 或 1，看不到中间状态。",
  },
  {
    id: "s3b",
    part: 0,
    original:
      "也就是说，两个量子比特测量一次，能同时读出四种结果，呃，不对，说错了，是从四种可能里只读出一种。",
    plain: "两个最小单位合起来有四种可能，但查看一次，只能得到其中一种。",
    corrected: true,
  },
  {
    id: "s4",
    part: 1,
    original:
      "多个量子比特之间可以形成量子纠缠，它们的状态必须作为一个整体来描述，不能拆开单独描述。",
    plain: "几个最小单位可以紧紧关联成一个整体，不能再一个一个分开看。",
  },
  {
    id: "s5",
    part: 1,
    original:
      "量子算法利用量子干涉，让错误答案的概率幅相互抵消，让正确答案的概率幅得到增强。",
    plain:
      "它变快的诀窍不是“同时试完所有答案”，而是让错的答案互相抵消，让对的答案更容易出现。",
  },
  {
    id: "s6",
    part: 1,
    original:
      "因此，量子计算机只在部分问题上具有优势，例如大数分解和分子模拟，并不能在所有任务上取代经典计算机。",
    plain:
      "所以它不是“更快的普通电脑”。它只擅长某些特定的难题，平时上网、写文档还是用普通电脑。",
  },
  {
    id: "s7",
    part: 2,
    original:
      "量子比特对环境噪声极为敏感，温度波动或电磁干扰都会引起退相干，使量子信息丢失。",
    plain: "这些最小单位非常怕打扰，一点点热或者电磁干扰，就会让里面的信息丢掉。",
  },
  {
    id: "s8",
    part: 2,
    original:
      "为此，研究者采用量子纠错，用许多物理量子比特共同编码一个更可靠的逻辑量子比特。",
    plain: "现在的办法是：用很多个容易出错的单位合起来，当成一个更可靠的单位来用。",
  },
];

export const TERMS: Term[] = [
  {
    name: "量子力学原理",
    en: "Quantum mechanics",
    plain:
      "描述原子、电子这类极小东西怎么运动的规律。在那么小的世界里，日常经验常常不管用，比如一个东西可以同时有两种可能。",
    precise: "量子力学是描述微观粒子行为的物理理论，它预测的是各种结果出现的概率。",
  },
  {
    name: "量子比特",
    en: "Qubit",
    plain:
      "量子计算机里存信息的最小单位。普通电脑的最小单位只能是 0 或 1，它在被查看之前可以两种可能都有。",
    precise: "量子比特是有两个基本状态的量子系统，它的状态是这两个状态的叠加。",
    byMajor: {
      math: "可以把它看成二维空间里的一个向量，0 和 1 是两个基向量，它是两者的线性组合。",
    },
  },
  {
    name: "比特",
    en: "Bit",
    plain:
      "普通电脑里信息的最小单位，就像一个开关，只有 0 和 1 两种状态。照片、文字、视频最后都是由它们组成的。",
    precise: "一个比特就是一次“二选一”所包含的信息量。",
  },
  {
    name: "叠加态",
    en: "Superposition",
    plain: "几种可能同时存在、还没有定下来的状态。一旦去查看，就会变成其中一种。",
    precise:
      "它不等于“我们不知道是哪一种”。这些可能性之间会互相影响，量子计算用的正是这一点。",
    byMajor: { math: "它就是两个基向量的线性组合，系数决定了看到每种结果的概率。" },
  },
  {
    name: "测量",
    en: "Measurement",
    plain: "去读取量子比特的结果。和看温度计不同，这个“看”的动作本身会改变它。",
    precise: "测量会按一定概率给出 0 或 1，之后原来的叠加态就不在了。",
  },
  {
    name: "坍缩",
    en: "Collapse",
    plain: "原本有好几种可能，一查看就只剩下一种，这个变化就叫坍缩。",
    precise: "坍缩指测量后，量子状态变成与测量结果对应的那个状态。",
  },
  {
    name: "量子纠缠",
    en: "Entanglement",
    plain:
      "几个量子比特关联成了一个整体。看到其中一个的结果，就能推断另一个的情况，离得再远也一样。",
    precise: "这种关联不能用来瞬间传递信息。",
    byMajor: {
      math: "它们的联合分布不能拆成各自分布的乘积，所以不是相互独立的。",
    },
  },
  {
    name: "量子算法",
    en: "Quantum algorithm",
    plain: "专门写给量子计算机的解题步骤。普通的程序直接搬过去，并不会变快。",
    precise: "它由一系列对量子比特的操作组成，最后通过测量读出答案。",
  },
  {
    name: "量子干涉",
    en: "Interference",
    plain:
      "不同的可能性会像水波一样相遇：有的互相加强，有的互相抵消。量子计算就用它来突出正确答案。",
    precise: "相加或相抵的是概率幅，结果会改变各个答案出现的概率。",
    byMajor: { media: "和两段声音叠在一起很像：波形对齐会更响，正好相反就会抵消。" },
  },
  {
    name: "概率幅",
    en: "Probability amplitude",
    plain: "用来算出“某个结果有多大可能出现”的数。它可以有正有负，所以能互相抵消。",
    precise: "概率幅一般是复数，它的模的平方就是对应结果的概率。",
  },
  {
    name: "大数分解",
    en: "Integer factorisation",
    plain:
      "把一个很大的数拆成几个质数相乘。数字足够大时，普通电脑要算非常久，很多加密方法就靠这一点保证安全。",
    precise: "舒尔算法在理论上能高效完成大数分解，但需要规模大、出错少的量子计算机。",
    byMajor: { business: "网上支付常用的一些加密方法，安全性就建立在这件事很难算上。" },
  },
  {
    name: "分子模拟",
    en: "Molecular simulation",
    plain: "用计算机推算分子会有什么性质、怎么反应，可以帮助研究新药和新材料。",
    precise: "分子本身遵循量子规律，电子一多，普通电脑就很难精确计算。",
  },
  {
    name: "退相干",
    en: "Decoherence",
    plain: "量子比特被周围环境打扰，失去了它特别的状态，里面的信息也就丢了。",
    precise: "系统和环境发生相互作用后，叠加和纠缠的特性会逐渐消失。",
    byMajor: { media: "有点像信号在传输中不断混进噪声，细节一点点丢失。" },
  },
  {
    name: "量子纠错",
    en: "Quantum error correction",
    plain: "把一份信息分散存到很多个量子比特里，个别出错时，还能发现并改回来。",
    precise: "它通过检查错误留下的痕迹来纠正，不直接读取信息本身。",
  },
  {
    name: "物理量子比特",
    en: "Physical qubit",
    plain: "机器里真实存在的那一个个量子比特，它们比较容易出错。",
    precise: "它可以用超导电路、离子或光子等不同方式做出来。",
  },
  {
    name: "逻辑量子比特",
    en: "Logical qubit",
    plain: "用很多个真实的量子比特合起来，当成一个来用。这样更可靠。",
    precise: "需要多少个物理量子比特，取决于它们的出错率和纠错方法。",
  },
];

// 其他听众的示例互动，方便一个人也能看到效果。
export const SAMPLE_QUESTIONS: SampleQuestion[] = [
  { id: "x1", seg: "s2", term: "叠加态", people: 4, text: "“两种可能同时存在”，是不是只是我们不知道是哪一种？" },
  { id: "x2", seg: "s3", direct: true, people: 2, text: "一看结果就定下来了，那还怎么用它来计算？" },
  { id: "x3", seg: "s5", term: "概率幅", people: 3, text: "为什么概率还能互相抵消？" },
  { id: "x4", seg: "s6", people: 2, text: "它会让现在的银行密码变得不安全吗？" },
  { id: "x5", seg: "s8", direct: true, people: 3, text: "要多少个量子比特，才能合成一个可靠的？" },
];
export const SAMPLE_LIKES: Record<string, [number, number]> = {
  s1: [3, 1],
  s2: [6, 2],
  s4: [2, 1],
  s5: [8, 5],
  s6: [5, 2],
  s8: [4, 3],
};
export type Glossary = { byName: Map<string, Term>; split: (text: string) => string[] };
export function glossary(terms: Term[]): Glossary {
  const byName = new Map(terms.map((t) => [t.name, t]));
  if (!terms.length) return { byName, split: (text) => [text] };
  const names = [...byName.keys()]
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp("(" + names.join("|") + ")", "g");
  return { byName, split: (text) => text.split(pattern).filter(Boolean) };
}
export const SAMPLE_GLOSSARY = glossary(TERMS);
