/**
 * 抽奖核心逻辑（纯逻辑，无 DOM 依赖）
 * 浏览器里挂到 window.LotteryCore，Node 里通过 module.exports 导出。
 * 后续部署到 Cloudflare Worker 时可直接复用这个文件。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LotteryCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ===== 配置区（要改规则只动这里）=====
  const PRIZES = [
    { name: '幸运奖', count: 40 },
    { name: '三等奖', count: 20 },
    { name: '二等奖', count: 10 },
    { name: '一等奖', count: 5 },
  ];
  const DRAW_SIZE = 5;   // 每次抽取几个号码
  const MIN_NUM = 1;     // 号码下限
  const MAX_NUM = 9999;  // 号码上限
  const NO_REPEAT = true; // 全程不复用号码
  // =================================

  const TOTAL_SLOTS = PRIZES.reduce((s, p) => s + p.count, 0);
  const TOTAL_DRAWS = Math.ceil(TOTAL_SLOTS / DRAW_SIZE);
  const ARCHIVE_LIMIT = 50; // 最多保留多少场历史（从头开始归档的场次）

  /** 第 slot 个中奖名额（从 0 开始）属于哪个奖项 */
  function prizeAtSlot(slot) {
    if (slot < 0 || slot >= TOTAL_SLOTS) return null;
    let acc = 0;
    for (const p of PRIZES) {
      acc += p.count;
      if (slot < acc) return p.name;
    }
    return null;
  }

  function createState() {
    return { groups: [], voided: [], archive: [] };
  }

  function copyGroup(g) {
    return { prize: g.prize, numbers: g.numbers.slice() };
  }

  function normalizeState(state) {
    if (!state || !Array.isArray(state.groups)) return createState();
    // 去重护栏：即使本地存储被改坏，也不允许同一个号码出现在两轮里
    const seen = new Set();
    const groups = state.groups
      .filter((g) => g && Array.isArray(g.numbers))
      .map(copyGroup)
      .slice(0, TOTAL_DRAWS)
      .map((g) => {
        const numbers = [];
        for (const n of g.numbers) {
          const num = Number(n);
          if (!Number.isFinite(num) || num < MIN_NUM || num > MAX_NUM || seen.has(num)) continue;
          seen.add(num);
          numbers.push(num);
        }
        return { prize: g.prize, numbers };
      })
      .filter((g) => g.numbers.length > 0);
    const voided = Array.isArray(state.voided)
      ? state.voided
          .filter((g) => g && Array.isArray(g.numbers))
          .map((g) => ({ prize: g.prize, numbers: g.numbers.slice(), at: g.at || null }))
      : [];
    const archive = Array.isArray(state.archive)
      ? state.archive
          .filter((a) => a && Array.isArray(a.groups))
          .map((a) => ({
            at: a.at || null,
            groups: a.groups.filter((g) => g && Array.isArray(g.numbers)).map(copyGroup),
            voided: Array.isArray(a.voided)
              ? a.voided.filter((g) => g && Array.isArray(g.numbers)).map((g) => ({
                  prize: g.prize,
                  numbers: g.numbers.slice(),
                  at: g.at || null,
                }))
              : [],
          }))
          .slice(-ARCHIVE_LIMIT)
      : [];
    return { groups, voided, archive };
  }

  function drawnCount(state) {
    let n = 0;
    for (const g of state.groups) n += g.numbers.length;
    return n;
  }

  function isFinished(state) {
    return drawnCount(state) >= TOTAL_SLOTS;
  }

  /** 下一组要抽的奖项；已抽完返回 null */
  function nextPrize(state) {
    const d = drawnCount(state);
    return d >= TOTAL_SLOTS ? null : prizeAtSlot(d);
  }

  /** 已用号码集合 */
  function usedNumbers(state) {
    const set = new Set();
    for (const g of state.groups) for (const n of g.numbers) set.add(n);
    return set;
  }

  /**
   * 抽下一组。返回 { prize, numbers } 或 null（已抽完）。
   * rng 可注入，便于测试。
   */
  function drawNext(state, rng) {
    const random = typeof rng === 'function' ? rng : Math.random;
    if (isFinished(state)) return null;

    const start = drawnCount(state);
    const size = Math.min(DRAW_SIZE, TOTAL_SLOTS - start);
    const used = NO_REPEAT ? usedNumbers(state) : new Set();
    const picked = [];
    const span = MAX_NUM - MIN_NUM + 1;

    // 1) 随机取，最多尝试 200 次（候选空间远大于已用号码，正常一两轮就够）
    for (let tries = 0; picked.length < size && tries < 200; tries++) {
      const n = MIN_NUM + Math.floor(random() * span);
      if (used.has(n)) continue;
      used.add(n);
      picked.push(n);
    }

    // 2) 兜底：随机源退化或碰撞过多时，从随机起点线性补足，保证一定能抽满且不重复
    if (picked.length < size) {
      const from = MIN_NUM + Math.floor(random() * span);
      for (let i = 0; i < span && picked.length < size; i++) {
        const n = MIN_NUM + ((from - MIN_NUM + i) % span);
        if (used.has(n)) continue;
        used.add(n);
        picked.push(n);
      }
    }

    const group = {
      prize: prizeAtSlot(start),
      numbers: picked.sort((a, b) => a - b),
    };
    state.groups.push(group);
    return group;
  }

  /** 按轮次把全部抽完，返回新抽出的组数组 */
  function drawAll(state, rng) {
    const out = [];
    let g;
    while ((g = drawNext(state, rng))) out.push(g);
    return out;
  }

  /**
   * 重抽最后一轮：作废并移出最近一组号码，然后重新抽一组。
   * 被作废的那组会记到 state.voided，可在结果里追溯。
   * 返回 { removed, group }；没有可重抽的轮次时返回 null。
   */
  function redrawLast(state, rng) {
    if (!state.groups.length) return null;
    if (!Array.isArray(state.voided)) state.voided = [];

    const removed = state.groups.pop();
    state.voided.push({
      prize: removed.prize,
      numbers: removed.numbers.slice(),
      at: new Date().toISOString(),
    });

    // 被作废的号码已从 groups 移除，重新回到可抽号码里
    const group = drawNext(state, rng);
    return { removed, group };
  }

  function reset() {
    return createState();
  }

  /**
   * 从头开始：把当前这一场的结果（含作废记录）归档，然后清空回到第 1 轮。
   * 当前场次为空时不做任何事，返回 null。
   */
  function startOver(state) {
    if (!state.groups.length) return null;
    if (!Array.isArray(state.archive)) state.archive = [];

    const entry = {
      at: new Date().toISOString(),
      rounds: state.groups.length,
      numbers: state.groups.reduce((s, g) => s + g.numbers.length, 0),
      groups: state.groups.map(copyGroup),
      voided: (state.voided || []).map((v) => ({
        prize: v.prize,
        numbers: v.numbers.slice(),
        at: v.at || null,
      })),
    };

    state.archive.push(entry);
    if (state.archive.length > ARCHIVE_LIMIT) {
      state.archive.splice(0, state.archive.length - ARCHIVE_LIMIT);
    }

    state.groups = [];
    state.voided = [];
    return entry;
  }

  /** 按奖项汇总：名称、名额、已抽号码（按抽取顺序） */
  function summary(state) {
    const flat = [];
    for (const g of state.groups) for (const n of g.numbers) flat.push(n);

    let offset = 0;
    return PRIZES.map((p) => {
      const numbers = flat.slice(offset, offset + p.count);
      offset += p.count;
      return {
        name: p.name,
        target: p.count,
        drawn: numbers.length,
        numbers,
      };
    });
  }

  return {
    PRIZES,
    DRAW_SIZE,
    MIN_NUM,
    MAX_NUM,
    NO_REPEAT,
    TOTAL_SLOTS,
    TOTAL_DRAWS,
    prizeAtSlot,
    createState,
    normalizeState,
    drawnCount,
    isFinished,
    nextPrize,
    usedNumbers,
    drawNext,
    drawAll,
    redrawLast,
    startOver,
    reset,
    summary,
  };
});
