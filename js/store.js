/* 数据层：计划、每日录入、统计计算、本地存储与导入导出 */
(function (global) {
  "use strict";

  var EF = (global.EF = global.EF || {});
  var U = EF.util;
  var STORAGE_KEY = "efoot.coin.v1";

  var state = {
    version: 1,
    currentPlanId: null,
    plans: [],
  };

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function normalizeEntry(e) {
    return {
      id: e.id || uid(),
      date: String(e.date),
      coins: Math.max(0, Math.round(Number(e.coins) || 0)),
      ts: e.ts || new Date().toISOString(),
    };
  }

  function normalizePlan(p) {
    var entries = Array.isArray(p.entries) ? p.entries.filter(function (e) {
      return e && typeof e.date === "string";
    }) : [];
    entries = entries.map(normalizeEntry);
    entries.sort(function (a, b) {
      return new Date(a.ts) - new Date(b.ts);
    });
    return {
      id: p.id || uid(),
      name: String(p.name || "未命名计划").slice(0, 30),
      createdAt: p.createdAt || new Date().toISOString(),
      startDate: p.startDate || U.todayKey(),
      baseCoins: Math.max(0, Math.round(Number(p.baseCoins) || 0)),
      targetCoins: Math.max(0, Math.round(Number(p.targetCoins) || 0)),
      deadline: p.deadline || U.addDays(U.todayKey(), 30),
      archived: !!p.archived,
      milestones: p.milestones && typeof p.milestones === "object" ? p.milestones : {},
      entries: entries,
    };
  }

  /* ---------------- 持久化 ---------------- */
  function load() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.plans)) return false;
      state.version = parsed.version || 1;
      state.plans = parsed.plans.map(normalizePlan);
      var cur = parsed.currentPlanId;
      if (!cur || !state.plans.some(function (p) { return p.id === cur; })) {
        var first = state.plans.filter(function (p) { return !p.archived; })[0];
        cur = first ? first.id : state.plans[0] ? state.plans[0].id : null;
      }
      state.currentPlanId = cur;
      return true;
    } catch (err) {
      console.warn("[金币计划] 读取本地数据失败：", err);
      return false;
    }
  }

  function save() {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      console.warn("[金币计划] 保存失败（可能空间不足）：", err);
      return false;
    }
  }

  function snapshot() {
    return JSON.parse(JSON.stringify(state));
  }

  /* ---------------- 计划 ---------------- */
  function allPlans() {
    return state.plans.slice().sort(function (a, b) {
      if (!!a.archived !== !!b.archived) return a.archived ? 1 : -1;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
  }

  function getPlan(id) {
    return state.plans.filter(function (p) { return p.id === id; })[0] || null;
  }

  function currentPlan() {
    return getPlan(state.currentPlanId);
  }

  function setCurrent(id) {
    if (!getPlan(id)) return false;
    state.currentPlanId = id;
    save();
    return true;
  }

  function createPlan(data, id) {
    var plan = normalizePlan({
      id: id || uid(),
      name: data.name,
      startDate: data.startDate,
      baseCoins: data.baseCoins,
      targetCoins: data.targetCoins,
      deadline: data.deadline,
      createdAt: new Date().toISOString(),
      entries: [],
      milestones: {},
      archived: false,
    });
    state.plans.unshift(plan);
    state.currentPlanId = plan.id;
    save();
    return plan;
  }

  /* 兼容旧数据：创建计划时保留已有条目（编辑场景） */
  function editPlan(id, data) {
    var plan = getPlan(id);
    if (!plan) return null;
    plan.name = String(data.name || plan.name).slice(0, 30);
    plan.startDate = data.startDate;
    plan.baseCoins = Math.max(0, Math.round(Number(data.baseCoins) || 0));
    plan.targetCoins = Math.max(0, Math.round(Number(data.targetCoins) || 0));
    plan.deadline = data.deadline;
    save();
    return plan;
  }

  function archivePlan(id, archived) {
    var plan = getPlan(id);
    if (!plan) return false;
    plan.archived = !!archived;
    if (plan.archived && state.currentPlanId === id) {
      var next = state.plans.filter(function (p) {
        return !p.archived;
      })[0];
      state.currentPlanId = next ? next.id : id;
    }
    save();
    return true;
  }

  function deletePlan(id) {
    var idx = -1;
    for (var i = 0; i < state.plans.length; i++) {
      if (state.plans[i].id === id) { idx = i; break; }
    }
    if (idx < 0) return false;
    state.plans.splice(idx, 1);
    if (state.currentPlanId === id) {
      var next = state.plans.filter(function (p) { return !p.archived; })[0] || state.plans[0];
      state.currentPlanId = next ? next.id : null;
    }
    save();
    return true;
  }

  /* ---------------- 录入 ---------------- */
  function addEntry(planId, date, coins) {
    var plan = getPlan(planId);
    if (!plan) return null;
    var entry = normalizeEntry({ date: date, coins: coins, ts: new Date().toISOString() });
    plan.entries.push(entry);
    plan.entries.sort(function (a, b) {
      return new Date(a.ts) - new Date(b.ts);
    });
    save();
    return entry;
  }

  function deleteEntry(planId, entryId) {
    var plan = getPlan(planId);
    if (!plan) return false;
    var before = plan.entries.length;
    plan.entries = plan.entries.filter(function (e) { return e.id !== entryId; });
    if (plan.entries.length === before) return false;
    save();
    return true;
  }

  /* ---------------- 序列与统计 ---------------- */
  function groupByDate(plan) {
    var map = {};
    var order = [];
    plan.entries.forEach(function (e) {
      if (!map[e.date]) {
        map[e.date] = [];
        order.push(e.date);
      }
      map[e.date].push(e); /* entries 已按时间升序，最后一条即当天有效值 */
    });
    return { map: map, dates: order };
  }

  /* 从起始日到最后一个录入日，逐日展开，未录入日沿用前值 */
  function buildSeries(plan) {
    var grouped = groupByDate(plan);
    var recordDates = Object.keys(grouped.map).filter(function (d) {
      return d >= plan.startDate;
    });
    if (!recordDates.length) return [];
    recordDates.sort();
    var lastDate = recordDates[recordDates.length - 1];
    var series = [];
    var prev = plan.baseCoins;
    var cursor = plan.startDate;
    var guard = 0;
    while (cursor <= lastDate && guard < 4000) {
      var list = grouped.map[cursor];
      if (list && list.length) {
        var val = list[list.length - 1].coins;
        series.push({
          date: cursor,
          value: val,
          delta: val - prev,
          recorded: true,
          count: list.length,
        });
        prev = val;
      } else {
        series.push({ date: cursor, value: prev, delta: 0, recorded: false, count: 0 });
      }
      cursor = U.addDays(cursor, 1);
      guard++;
    }
    return series;
  }

  function computeStats(plan, today) {
    var series = plan ? buildSeries(plan) : [];
    var base = plan ? plan.baseCoins : 0;
    var target = plan ? plan.targetCoins : 0;
    var recorded = series.filter(function (d) { return d.recorded; });
    var lastValue = series.length ? series[series.length - 1].value : base;
    var saved = lastValue - base;
    var lastRecordDate = recorded.length ? recorded[recorded.length - 1].date : null;
    var elapsedDays = lastRecordDate ? U.diffDays(plan.startDate, lastRecordDate) + 1 : 0;
    var dailyAvg = elapsedDays > 0 ? saved / elapsedDays : 0;

    var todayPoint = null;
    for (var i = 0; i < series.length; i++) {
      if (series[i].date === today) { todayPoint = series[i]; break; }
    }
    var hasToday = !!(todayPoint && todayPoint.recorded);
    var todayDelta = hasToday ? todayPoint.delta : 0;

    var dToDeadline = U.diffDays(today, plan.deadline);
    var remainingDays;
    if (dToDeadline < 0) {
      remainingDays = 0;
    } else {
      /* 今天已录入则从明天算起，否则把今天下午/晚上还算进可攒天数 */
      remainingDays = hasToday ? dToDeadline : dToDeadline + 1;
    }

    var gap = Math.max(0, target - lastValue);
    var requiredDaily = remainingDays > 0 ? gap / remainingDays : gap;
    var projected = lastValue + dailyAvg * remainingDays;
    var achieved = lastValue >= target;
    var overDays = dToDeadline < 0;

    /* 进度 = 当前金币 / 目标金币（不扣基数） */
    var progressRaw = target > 0
      ? lastValue / target
      : (achieved ? 1 : 0);
    var progress = U.clamp(progressRaw, 0, 1);
    var progressPct = Math.round(progressRaw * 1000) / 10;

    /* 按当前速度何时达标 */
    var daysToTarget = null;
    var etaDate = null;
    if (achieved) {
      daysToTarget = 0;
      etaDate = lastRecordDate;
    } else if (dailyAvg > 0) {
      daysToTarget = Math.ceil(gap / dailyAvg);
      etaDate = U.addDays(today, daysToTarget);
    }

    /* 连续打卡：今天有记录从今天算，否则从昨天算 */
    var streak = 0;
    var cursor = hasToday ? today : U.addDays(today, -1);
    while (cursor >= plan.startDate) {
      var hit = false;
      for (var j = series.length - 1; j >= 0; j--) {
        if (series[j].date === cursor) { hit = series[j].recorded; break; }
      }
      if (!hit) break;
      streak++;
      cursor = U.addDays(cursor, -1);
      if (streak > 4000) break;
    }

    var bestDay = 0;
    var worstDay = 0;
    recorded.forEach(function (d) {
      if (d.delta > bestDay) bestDay = d.delta;
      if (d.delta < worstDay) worstDay = d.delta;
    });

    return {
      plan: plan,
      series: series,
      base: base,
      target: target,
      current: lastValue,
      saved: saved,
      gap: gap,
      achieved: achieved,
      overDays: overDays,
      progress: progress,
      progressRaw: progressRaw,
      progressPct: progressPct,
      elapsedDays: elapsedDays,
      dailyAvg: dailyAvg,
      requiredDaily: requiredDaily,
      paceGap: dailyAvg - requiredDaily,
      remainingDays: remainingDays,
      projected: projected,
      projectedSaving: projected - lastValue,
      onTrack: achieved || projected >= target,
      daysToDeadline: dToDeadline,
      daysToTarget: daysToTarget,
      etaDate: etaDate,
      today: { has: hasToday, delta: todayDelta, value: todayPoint ? todayPoint.value : lastValue },
      streak: streak,
      recordDays: recorded.length,
      totalEntries: plan.entries.length,
      bestDay: bestDay,
      worstDay: worstDay,
      lastRecordDate: lastRecordDate,
    };
  }

  /* 里程碑：返回本次新解锁的百分比 */
  function checkMilestones(plan, stats) {
    var levels = [25, 50, 75, 100];
    var unlocked = [];
    levels.forEach(function (lv) {
      if (stats.progressRaw * 100 >= lv && !plan.milestones[String(lv)]) {
        plan.milestones[String(lv)] = new Date().toISOString();
        unlocked.push(lv);
      }
    });
    if (unlocked.length) save();
    return unlocked;
  }

  /* ---------------- 导出 / 导入 ---------------- */
  function exportData() {
    return {
      app: "efoot-coin-plan",
      version: 1,
      exportedAt: new Date().toISOString(),
      currentPlanId: state.currentPlanId,
      plans: state.plans,
    };
  }

  function importData(payload, mode) {
    var data = payload;
    if (typeof payload === "string") {
      data = JSON.parse(payload);
    }
    if (!data || !Array.isArray(data.plans)) {
      throw new Error("文件格式不正确：缺少 plans 数组");
    }
    var incoming = data.plans.map(normalizePlan);
    var result = { added: 0, merged: 0, entries: 0 };

    if (mode === "replace") {
      state.plans = incoming;
      state.currentPlanId = data.currentPlanId || (incoming[0] ? incoming[0].id : null);
      result.added = incoming.length;
      save();
      return result;
    }

    incoming.forEach(function (np) {
      var existing = getPlan(np.id);
      if (!existing) {
        state.plans.push(np);
        result.added++;
        result.entries += np.entries.length;
        return;
      }
      result.merged++;
      var seen = {};
      existing.entries.forEach(function (e) { seen[e.id] = true; });
      np.entries.forEach(function (e) {
        if (!seen[e.id]) {
          existing.entries.push(e);
          seen[e.id] = true;
          result.entries++;
        }
      });
      existing.entries.sort(function (a, b) {
        return new Date(a.ts) - new Date(b.ts);
      });
      if (!existing.milestones) existing.milestones = {};
      Object.keys(np.milestones || {}).forEach(function (k) {
        if (!existing.milestones[k]) existing.milestones[k] = np.milestones[k];
      });
    });
    if (!getPlan(state.currentPlanId)) {
      state.currentPlanId = state.plans[0] ? state.plans[0].id : null;
    }
    save();
    return result;
  }

  function replaceAll(data) {
    state.plans = (data.plans || []).map(normalizePlan);
    state.currentPlanId = data.currentPlanId || (state.plans[0] ? state.plans[0].id : null);
    save();
  }

  function clearAll() {
    state.plans = [];
    state.currentPlanId = null;
    save();
  }

  /* ---------------- 示例数据 ---------------- */
  function seedDemo() {
    var today = U.todayKey();
    var start = U.addDays(today, -13);
    var plan = createPlan({
      name: "周年庆典 · 抽卡基金",
      startDate: start,
      baseCoins: 18000,
      targetCoins: 120000,
      deadline: U.addDays(today, 24),
    });
    var coins = 18000;
    var pattern = [1200, 0, 2600, 1800, 3400, 900, 2100, 1500, 0, 3200, 2400, 1250, 3800, 1650];
    var cap = Date.now() - 60000;
    var pushDemo = function (day, value, hour) {
      var d = U.parseKey(day);
      d.setHours(hour, 30, 0, 0);
      plan.entries.push(normalizeEntry({
        date: day,
        coins: value,
        ts: new Date(Math.min(d.getTime(), cap)).toISOString(),
      }));
    };
    for (var i = 0; i < pattern.length; i++) {
      var day = U.addDays(start, i);
      if (day > today) break;
      coins += pattern[i];
      if (pattern[i] > 0) pushDemo(day, Math.round(coins * 0.82), 11);
      pushDemo(day, coins, pattern[i] > 0 ? 20 : 12);
    }
    plan.entries.sort(function (a, b) { return new Date(a.ts) - new Date(b.ts); });
    plan.milestones = { "25": new Date().toISOString() };
    save();
    return plan;
  }

  EF.store = {
    load: load,
    save: save,
    snapshot: snapshot,
    allPlans: allPlans,
    getPlan: getPlan,
    currentPlan: currentPlan,
    setCurrent: setCurrent,
    createPlan: createPlan,
    editPlan: editPlan,
    archivePlan: archivePlan,
    deletePlan: deletePlan,
    addEntry: addEntry,
    deleteEntry: deleteEntry,
    buildSeries: buildSeries,
    groupByDate: groupByDate,
    computeStats: computeStats,
    checkMilestones: checkMilestones,
    exportData: exportData,
    importData: importData,
    replaceAll: replaceAll,
    clearAll: clearAll,
    seedDemo: seedDemo,
  };
})(window);
