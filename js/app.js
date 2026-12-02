/* 界面渲染与交互 */
(function (global) {
  "use strict";

  var EF = global.EF;
  var U = EF.util;
  var store = EF.store;
  var charts = EF.charts;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var activeView = "overview";
  var entryState = { value: "", date: U.todayKey(), planId: null };
  var planFormState = { editingId: null };
  var openDays = {};
  var toastTimer = null;

  /* ================= 渲染入口 ================= */
  function renderAll() {
    var plan = store.currentPlan();
    var title = plan ? plan.name : "金币计划";
    document.title = title + " · 金币计划";
    $("#planChipName").textContent = plan ? plan.name : "还没有计划";
    $("#btnFab").classList.toggle("is-hidden", !plan);
    renderView(activeView);
  }

  function renderView(name) {
    activeView = name;
    $$(".view").forEach(function (v) {
      v.classList.toggle("is-active", v.getAttribute("data-view") === name);
    });
    $$(".tab").forEach(function (t) {
      t.classList.toggle("is-active", t.getAttribute("data-view") === name);
    });
    if (name === "overview") renderOverview();
    if (name === "records") renderRecords();
    if (name === "trend") renderTrend();
    if (name === "plans") renderPlans();
  }

  var VIEWS = ["overview", "records", "trend", "plans"];

  function setView(name) {
    renderView(name);
    if (VIEWS.indexOf(name) >= 0 && global.location.hash !== "#" + name) {
      try {
        global.history.replaceState(null, "", "#" + name);
      } catch (err) {
        /* file:// 下可能受限，忽略即可 */
      }
    }
    global.scrollTo({ top: 0, behavior: "smooth" });
  }

  function esc(s) { return U.escapeHtml(s); }

  /* ================= 空状态 ================= */
  function emptyState() {
    return (
      '<div class="empty">' +
      '<div class="empty-mark">₵</div>' +
      "<h2>开始你的第一份攒金币计划</h2>" +
      "<p>设定起始金币、目标与截止日期，每天记录几次当前金币，自动算出日均进度和达标预测。</p>" +
      '<div class="empty-actions">' +
      '<button class="btn-primary" type="button" data-act="new-plan">新建攒金币计划</button>' +
      '<button class="btn-ghost" type="button" data-act="demo">载入示例数据看看效果</button>' +
      "</div></div>"
    );
  }

  /* ================= 概览 ================= */
  function renderOverview() {
    var el = $("#view-overview");
    var plan = store.currentPlan();
    if (!plan) {
      el.innerHTML = emptyState();
      return;
    }
    var s = store.computeStats(plan, U.todayKey());
    el.innerHTML =
      heroHtml(s) +
      todayHtml(s) +
      statGridHtml(s) +
      insightsHtml(s) +
      badgesHtml(s) +
      sparkHtml(s) +
      trendLinkHtml(s);

    requestAnimationFrame(function () {
      var cv = $("#sparkCanvas");
      if (cv) charts.drawSpark(cv, s.series);
    });
  }

  function heroHtml(s) {
    var target = s.target;
    var pct = Math.round(s.progress * 1000) / 10;
    var state = s.achieved ? "done" : s.onTrack ? "ok" : "warn";
    var stateText = s.achieved ? "已达标" : !s.recordDays ? "等待首笔" : s.onTrack ? "节奏在线" : "进度落后";
    var gapTxt = s.gap > 0 ? U.fmtInt(s.gap) : "0";
    return (
      '<section class="hero">' +
      '<div class="hero-glow"></div>' +
      '<div class="hero-row">' +
      '<span class="kicker">当前金币</span>' +
      '<span class="state-pill ' + state + '"><i class="dot"></i>' + stateText + "</span>" +
      "</div>" +
      '<div class="hero-amount">' + U.fmtInt(s.current) + '<span class="unit">COINS</span></div>' +
      '<div class="hero-target">目标 <b>' + U.fmtInt(target) + "</b> · 基数 " + U.fmtInt(s.base) +
      " · 截止 " + U.fmtDate(s.plan.deadline) + "</div>" +
      '<div class="bar"><div class="bar-fill" style="width:' + (s.progress * 100).toFixed(2) + '%"></div>' +
      '<div class="bar-ticks"><i style="left:25%"></i><i style="left:50%"></i><i style="left:75%"></i></div></div>' +
      '<div class="hero-meta"><span>目标达成 <b>' + pct + "%</b></span><span>还差 <b>" + gapTxt + "</b> 金币</span></div>" +
      '<div class="hero-foot">' +
      '<div class="pos"><b>' + (s.saved > 0 ? "+" : "") + U.fmtInt(s.saved) + "</b><span>已攒入</span></div>" +
      '<div><b>' + U.fmtDays(s.recordDays) + "</b><span>打卡天数</span></div>" +
      '<div class="neg"><b>' + U.fmtDays(Math.max(0, s.remainingDays)) + "</b><span>剩余天数</span></div>" +
      "</div></section>"
    );
  }

  function todayHtml(s) {
    var dayTarget = Math.ceil(s.requiredDaily || 0);
    var delta = s.today.delta;
    var cls = delta > 0 ? "pos" : delta < 0 ? "neg" : "zero";
    var valueTxt = s.today.has ? (delta > 0 ? "+" : "") + U.fmtInt(delta) : "未记录";
    var ringPct = dayTarget > 0 ? U.clamp(Math.round((delta / dayTarget) * 100), 0, 100) : 0;
    var ringCls = ringPct >= 100 ? " is-done" : "";
    var sub;
    if (s.today.has) {
      sub = dayTarget > 0
        ? (delta >= dayTarget ? "已完成今日建议额度 · 状态不错" : "建议今日再攒 " + U.fmtInt(dayTarget - delta) + " 达成节奏")
        : "今日已记录，继续保持";
    } else {
      sub = dayTarget > 0 ? "建议今日攒入 " + U.fmtInt(dayTarget) + " 金币" : "今天还没有记录";
    }
    return (
      '<div class="today-card">' +
      '<div class="today-ring' + ringCls + '">' + ringPct + "%</div>" +
      '<div class="today-body">' +
      '<div class="today-title">今日攒入</div>' +
      '<div class="today-value ' + cls + '">' + valueTxt + "</div>" +
      '<div class="today-sub">' + sub + "</div>" +
      "</div>" +
      '<button class="mini-btn" type="button" data-act="open-entry">记录</button>' +
      "</div>"
    );
  }

  function statGridHtml(s) {
    var avg = Math.round(s.dailyAvg);
    var req = Math.round(s.requiredDaily);
    var proj = Math.round(s.projected);
    var pace = Math.round(s.paceGap);
    var etaText = s.achieved
      ? "已达成"
      : s.etaDate
        ? U.fmtDate(s.etaDate)
        : "无法预测";
    var etaNote = s.achieved
      ? "目标 " + U.fmtInt(s.target)
      : s.etaDate
        ? U.diffDays(s.etaDate, s.plan.deadline) >= 0 ? "比截止早 " + U.diffDays(s.etaDate, s.plan.deadline) + " 天" : "比截止晚 " + U.diffDays(s.plan.deadline, s.etaDate) + " 天"
        : "先攒出正增长";

    return (
      '<div class="stat-grid">' +
      '<div class="stat"><div class="stat-label">日均攒入</div>' +
      '<div class="stat-value ' + (avg > 0 ? "acc" : "danger") + '">' + U.fmtInt(avg) + "<small>/天</small></div>" +
      '<div class="stat-note">按已记录 ' + s.elapsedDays + " 天计算</div></div>" +

      '<div class="stat"><div class="stat-label">达标需日均</div>' +
      '<div class="stat-value yellow">' + U.fmtInt(req) + "<small>/天</small></div>" +
      '<div class="stat-note">剩余 ' + Math.max(0, s.remainingDays) + " 天 · 还差 " + U.fmtInt(s.gap) + "</div></div>" +

      '<div class="stat"><div class="stat-label">预计截止总量</div>' +
      '<div class="stat-value ' + (s.projected >= s.target ? "acc" : "") + '">' + U.fmtInt(proj) + "</div>" +
      '<div class="stat-note">目标 ' + U.fmtInt(s.target) + " · " + (s.projected >= s.target ? "可完成" : "差 " + U.fmtInt(s.target - s.projected)) + "</div></div>" +

      '<div class="stat"><div class="stat-label">预计达标日</div>' +
      '<div class="stat-value" style="font-size:17px">' + etaText + "</div>" +
      '<div class="stat-note">' + etaNote + "</div></div>" +
      "</div>" +

      '<div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:12px">' +
      '<div><div class="stat-label">当前节奏</div>' +
      '<div class="stat-value ' + (pace >= 0 ? "acc" : "danger") + '" style="font-size:19px">' +
      (pace >= 0 ? "超前 " : "落后 ") + U.fmtInt(Math.abs(pace)) + "<small>/天</small></div></div>" +
      '<div style="text-align:right;font-size:11px;color:var(--dim-2);line-height:1.6">' +
      "日均 " + U.fmtInt(avg) + "<br />需日均 " + U.fmtInt(req) + "</div></div>"
    );
  }

  function insightsHtml(s) {
    var items = [];
    if (s.achieved) {
      items.push({
        cls: "gold",
        ico: "★",
        text: "目标已达成！当前 <b>" + U.fmtInt(s.current) + "</b> 金币，超额 <b>" + U.fmtInt(Math.max(0, s.current - s.target)) + "</b>。可以庆祝，也可以调高目标继续冲。",
      });
    } else if (!s.recordDays) {
      items.push({
        cls: "",
        ico: "1",
        text: "还没有任何记录。先录入一次当前金币，系统就能开始计算日均和达标预测。",
      });
    } else {
      var pace = Math.round(s.paceGap);
      items.push({
        cls: pace >= 0 ? "" : "warn",
        ico: pace >= 0 ? "↑" : "!",
        text: "你目前日均 <b>" + U.fmtInt(s.dailyAvg) + "</b> 金币，冲刺目标需要日均 <b>" + U.fmtInt(s.requiredDaily) + "</b>。" +
          (pace >= 0
            ? '每天多攒 <span class="hl">' + U.fmtInt(pace) + "</span> 金币，节奏稳。"
            : '每天还差 <span class="hl-warn">' + U.fmtInt(-pace) + "</span> 金币，得提速了。"),
      });

      items.push({
        cls: s.projected >= s.target ? "" : "warn",
        ico: "◈",
        text: "按当前速度，截止日 <b>" + U.fmtDate(s.plan.deadline) + "</b> 预计共攒到 <b>" + U.fmtInt(s.projected) + "</b> 金币，" +
          (s.projected >= s.target
            ? '超出目标 <span class="hl">' + U.fmtInt(s.projected - s.target) + "</span>。"
            : '还差 <span class="hl-warn">' + U.fmtInt(s.target - s.projected) + "</span>。"),
      });

      if (s.etaDate) {
        var diff = U.diffDays(s.etaDate, s.plan.deadline);
        items.push({
          cls: diff >= 0 ? "" : "danger",
          ico: "◎",
          text:
            "预计 <b>" + U.fmtDate(s.etaDate) + "</b> 达标，" +
            (diff >= 0
              ? "比截止日提前 <span class=\"hl\">" + diff + "</span> 天。"
              : '比截止日 <span class="hl-warn">晚 ' + -diff + "</span> 天，按当前速度来不及。"),
        });
      }

      items.push({
        cls: "gold",
        ico: "◎",
        text: "已连续打卡 <b>" + s.streak + "</b> 天，累计记录 <b>" + s.recordDays + "</b> 天、" + s.totalEntries + " 条。单日最高 <b>+" +
          U.fmtInt(Math.max(0, s.bestDay)) + "</b>。",
      });
    }

    return (
      '<div class="card"><div class="card-head"><span class="card-title">今日洞察</span>' +
      '<span class="card-note">' + U.fmtDateFull(U.todayKey()) + "</span></div>" +
      '<div class="insights">' +
      items.map(function (it) {
        return '<div class="insight ' + it.cls + '"><span class="insight-ico">' + it.ico + "</span><p>" + it.text + "</p></div>";
      }).join("") +
      "</div></div>"
    );
  }

  function badgesHtml(s) {
    var pct = s.progressRaw * 100;
    var levels = [25, 50, 75, 100];
    var badgeList = levels.map(function (lv) {
      var on = pct >= lv;
      return '<span class="badge ' + (on ? "on" : "") + (lv === 100 ? " gold" : "") + '">' +
        '<span class="b-ico">' + (on ? "★" : "☆") + "</span>" + lv + "%</span>";
    });
    var streakOn = s.streak >= 3;
    badgeList.push('<span class="badge ' + (streakOn ? "on" : "") + '"><span class="b-ico">' + (streakOn ? "★" : "☆") + "</span>连续 3 天</span>");
    var todayOn = s.today.has && s.today.delta > 0;
    badgeList.push('<span class="badge ' + (todayOn ? "on" : "") + '"><span class="b-ico">' + (todayOn ? "★" : "☆") + "</span>今日打卡</span>");

    return (
      '<div class="card"><div class="card-head"><span class="card-title">里程碑</span>' +
      '<span class="card-note">达成即解锁</span></div>' +
      '<div class="badges">' + badgeList.join("") + "</div></div>"
    );
  }

  function sparkHtml(s) {
    return (
      '<div class="card"><div class="card-head"><span class="card-title">累计走势</span>' +
      '<span class="card-note">' + (s.lastRecordDate ? "更新至 " + U.fmtDate(s.lastRecordDate) : "暂无数据") + "</span></div>" +
      '<div class="chart-scroll" style="overflow:hidden"><canvas id="sparkCanvas"></canvas></div>' +
      "</div>"
    );
  }

  function trendLinkHtml(s) {
    return (
      '<div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:12px">' +
      "<div><div class=\"stat-label\">下一笔建议</div>" +
      '<div style="margin-top:5px;font-size:13px;line-height:1.5;color:var(--dim)">今日还差 <b style="color:var(--acc-2)">' +
      U.fmtInt(Math.max(0, Math.ceil(s.requiredDaily) - Math.max(0, s.today.delta))) + "</b> 金币达成节奏</div></div>" +
      '<button class="btn-tiny primary" style="flex:none;padding:10px 14px" type="button" data-act="open-entry">去记录</button>' +
      "</div>"
    );
  }

  /* ================= 明细 ================= */
  function renderRecords() {
    var el = $("#view-records");
    var plan = store.currentPlan();
    if (!plan) {
      el.innerHTML = emptyState();
      return;
    }
    var s = store.computeStats(plan, U.todayKey());
    var grouped = store.groupByDate(plan);
    var dates = Object.keys(grouped.map).sort().reverse();
    var today = U.todayKey();
    if (dates.indexOf(today) < 0) dates.unshift(today);
    var pointMap = {};
    s.series.forEach(function (d) { pointMap[d.date] = d; });

    el.innerHTML =
      '<div class="view-head"><div class="view-title">打卡明细</div>' +
      '<div class="view-sub">' + U.fmtDate(plan.startDate) + " 起 · 共 " + s.totalEntries + " 条</div></div>" +
      heatHtml(s) +
      '<div class="view-head" style="margin-top:18px"><div class="view-title">每日记录</div>' +
      '<div class="view-sub">同一天以最后一次为准</div></div>' +
      '<div id="recList">' + dates.map(function (d) { return recDayHtml(plan, grouped, d, today, pointMap); }).join("") + "</div>";
  }

  function heatHtml(s) {
    var today = U.todayKey();
    var cells = [];
    var maxDelta = 0;
    s.series.forEach(function (d) {
      if (d.recorded && d.delta > maxDelta) maxDelta = d.delta;
    });
    if (maxDelta <= 0) maxDelta = 1;
    for (var i = 27; i >= 0; i--) {
      var key = U.addDays(today, -i);
      var point = null;
      for (var j = s.series.length - 1; j >= 0; j--) {
        if (s.series[j].date === key) { point = s.series[j]; break; }
      }
      var lv = "";
      if (point && point.recorded) {
        if (point.delta < 0) lv = "neg";
        else {
          var r = point.delta / maxDelta;
          lv = r >= 0.75 ? "lv4" : r >= 0.5 ? "lv3" : r >= 0.25 ? "lv2" : "lv1";
        }
      }
      var dayNum = U.parseKey(key).getDate();
      cells.push(
        '<div class="heat-cell ' + lv + (key === today ? " today" : "") + '" title="' +
        U.fmtDate(key) + (point && point.recorded ? " · " + U.fmtSigned(point.delta) : " · 未记录") + '">' +
        (point && point.recorded ? U.fmtCompact(point.delta) : dayNum) + "</div>"
      );
    }
    return (
      '<div class="card"><div class="card-head"><span class="card-title">最近 28 天</span>' +
      '<span class="card-note">已打卡 ' + s.streak + " 连击</span></div>" +
      '<div class="heat">' + cells.join("") + "</div>" +
      '<div class="heat-legend">少<i></i><i style="background:rgba(30,240,180,0.16)"></i><i style="background:rgba(30,240,180,0.34)"></i><i style="background:rgba(30,240,180,0.58)"></i><i style="background:linear-gradient(135deg,#1ef0b4,#d6ff3d)"></i>多</div>' +
      "</div>"
    );
  }

  function recDayHtml(plan, grouped, date, today, pointMap) {
    var list = grouped.map[date] || [];
    var point = pointMap[date] || null;
    var delta = point && point.recorded ? point.delta : null;
    var isOpen = openDays[date] !== undefined ? openDays[date] : date === today;
    var deltaCls = delta === null ? "none" : delta > 0 ? "pos" : delta < 0 ? "neg" : "none";
    var deltaTxt = delta === null ? "未记录" : delta === 0 ? "持平" : U.fmtSigned(delta);

    var body = list.length
      ? list.map(function (e, idx) {
        var isLast = idx === list.length - 1;
        return (
          '<div class="rec-item">' +
          '<span class="rec-item-time">' + U.fmtTime(e.ts) + "</span>" +
          '<span class="rec-item-coins">' + U.fmtInt(e.coins) + "</span>" +
          (isLast ? '<span class="rec-item-tag">当日有效</span>' : "") +
          '<button class="rec-del" type="button" data-del-entry="' + e.id + '" data-plan="' + plan.id + '" aria-label="删除">✕</button>' +
          "</div>"
        );
      }).join("")
      : '<div class="rec-item"><span class="rec-item-time">--:--</span><span class="rec-item-coins" style="color:var(--dim-2);font-weight:500">当天还没有记录</span>' +
      '<button class="btn-tiny primary" style="flex:none;padding:6px 12px" type="button" data-act="open-entry">去记录</button></div>';

    return (
      '<div class="rec-day' + (isOpen ? " open" : "") + '" data-day="' + date + '">' +
      '<div class="rec-day-head" data-rec-toggle="' + date + '">' +
      "<div><div class=\"rec-day-date\">" + (date === today ? "今天" : U.fmtDate(date)) +
      "<em>" + U.weekdayShort(date) + "</em></div></div>" +
      '<div class="rec-day-right"><span class="rec-day-delta ' + deltaCls + '">' + deltaTxt + "</span>" +
      '<span class="rec-chev">▾</span></div></div>' +
      '<div class="rec-entries">' + body + "</div></div>"
    );
  }

  /* ================= 趋势 ================= */
  function renderTrend() {
    var el = $("#view-trend");
    var plan = store.currentPlan();
    if (!plan) {
      el.innerHTML = emptyState();
      return;
    }
    var s = store.computeStats(plan, U.todayKey());
    var avgTxt = U.fmtInt(Math.round(s.dailyAvg));
    var reqTxt = U.fmtInt(Math.round(s.requiredDaily));

    el.innerHTML =
      '<div class="view-head"><div class="view-title">趋势分析</div>' +
      '<div class="view-sub">' + U.fmtDate(plan.startDate) + " → " + U.fmtDate(plan.deadline) + "</div></div>" +

      '<div class="card"><div class="card-head"><span class="card-title">每日攒入</span>' +
      '<span class="card-note">日均 ' + avgTxt + "</span></div>" +
      '<div class="chart-scroll"><canvas id="dailyCanvas"></canvas></div>' +
      '<div class="chart-legend"><span><i class="lg-dot"></i>当日净增</span>' +
      '<span><i class="lg-dot" style="background:#ff5b73"></i>净减少</span>' +
      '<span><i class="lg-dot" style="background:rgba(255,255,255,0.1)"></i>未记录</span></div></div>' +

      '<div class="card"><div class="card-head"><span class="card-title">累计走势与预测</span>' +
      '<span class="card-note">目标 ' + Math.round(s.progress * 100) + "%</span></div>" +
      '<div class="chart-scroll"><canvas id="trendCanvas"></canvas></div>' +
      '<div class="chart-legend"><span><i class="lg-dot line"></i>实际累计</span>' +
      '<span><i class="lg-dot dash"></i>目标线</span>' +
      '<span><i class="lg-dot proj"></i>当前速度预测</span></div></div>' +

      '<div class="card"><div class="card-head"><span class="card-title">预测明细</span>' +
      '<span class="card-note">截至 ' + U.fmtDate(plan.deadline) + "</span></div>" +
      '<div class="insights">' +
      '<div class="insight"><span class="insight-ico">Σ</span><p>目标 <b>' + U.fmtInt(s.target) + "</b>，当前 <b>" + U.fmtInt(s.current) +
      "</b>，还差 <b>" + U.fmtInt(s.gap) + "</b> 金币。</p></div>" +
      '<div class="insight ' + (s.projected >= s.target ? "" : "warn") + '"><span class="insight-ico">↗</span><p>按日均 <b>' + avgTxt +
      "</b> 推算，截止日预计 <b>" + U.fmtInt(Math.round(s.projected)) + "</b> 金币" +
      (s.projected >= s.target
        ? "，<span class=\"hl\">超出目标 " + U.fmtInt(Math.round(s.projected - s.target)) + "</span>。</p></div>"
        : "，<span class=\"hl-warn\">缺口 " + U.fmtInt(Math.round(s.target - s.projected)) + "</span>。</p></div>") +
      '<div class="insight gold"><span class="insight-ico">◎</span><p>要在截止前达标，剩余 <b>' + Math.max(0, s.remainingDays) +
      "</b> 天需日均 <b>" + reqTxt + "</b> 金币" +
      (s.recordDays ? "，比当前日均 " + (s.paceGap >= 0 ? "低" : "高") + " <b>" + U.fmtInt(Math.abs(s.paceGap)) + "</b>。" : "。") +
      "</p></div>" +
      "</div></div>";

    requestAnimationFrame(function () {
      charts.drawDaily($("#dailyCanvas"), s.series);
      charts.drawTrend($("#trendCanvas"), s);
    });
  }

  /* ================= 计划 ================= */
  function renderPlans() {
    var el = $("#view-plans");
    var plans = store.allPlans();
    var currentId = store.currentPlan() ? store.currentPlan().id : null;
    var today = U.todayKey();

    el.innerHTML =
      '<div class="view-head"><div class="view-title">我的计划</div>' +
      '<button class="btn-tiny primary" style="flex:none;padding:8px 14px" type="button" data-act="new-plan">＋ 新建</button></div>' +
      (plans.length ? plans.map(function (p) { return planCardHtml(p, currentId, today); }).join("") : emptyState()) +
      '<div class="card" style="margin-top:16px"><div class="card-head"><span class="card-title">数据管理</span>' +
      '<span class="card-note">仅存于本机</span></div>' +
      '<div class="insights" style="gap:8px">' +
      '<div class="insight"><span class="insight-ico">i</span><p>数据保存在浏览器本地。清理缓存、换设备或卸载浏览器都可能丢失，建议定期导出备份。</p></div>' +
      '<div class="insight gold"><span class="insight-ico">+</span><p>在浏览器菜单里选「添加到主屏幕」，就能像 App 一样全屏使用（离线也能打开）。</p></div>' +
      "</div>" +
      '<div class="plan-actions"><button class="btn-tiny" type="button" data-act="export">导出备份</button>' +
      '<button class="btn-tiny" type="button" data-act="import">导入备份</button>' +
      '<button class="btn-tiny danger" type="button" data-act="clear">清空数据</button></div>' +
      "</div>";
  }

  function planCardHtml(p, currentId, today) {
    var s = store.computeStats(p, today);
    var isCurrent = p.id === currentId;
    var daysLeft = U.diffDays(today, p.deadline);
    return (
      '<div class="plan-card' + (isCurrent ? " is-current" : "") + (p.archived ? " is-archived" : "") + '">' +
      '<div class="plan-top"><div>' +
      '<div class="plan-name">' + esc(p.name) +
      (isCurrent ? '<span class="pill">当前</span>' : "") +
      (p.archived ? '<span class="pill gray">已归档</span>' : "") +
      "</div>" +
      '<div class="plan-meta">' + U.fmtDate(p.startDate) + " → " + U.fmtDate(p.deadline) +
      (daysLeft >= 0 ? " · 剩 " + daysLeft + " 天" : " · 已超期 " + -daysLeft + " 天") + "</div>" +
      "</div></div>" +
      '<div class="plan-figures"><span>当前 <b>' + U.fmtInt(s.current) + "</b></span>" +
      "<span>目标 <b>" + U.fmtInt(p.targetCoins) + "</b></span>" +
      "<span>" + Math.round(s.progress * 100) + "%</span></div>" +
      '<div class="bar slim"><div class="bar-fill" style="width:' + (s.progress * 100).toFixed(2) + '%"></div></div>' +
      '<div class="plan-actions">' +
      (isCurrent ? "" : '<button class="btn-tiny primary" type="button" data-act="set-current" data-id="' + p.id + '">设为当前</button>') +
      '<button class="btn-tiny" type="button" data-act="edit-plan" data-id="' + p.id + '">编辑</button>' +
      '<button class="btn-tiny" type="button" data-act="' + (p.archived ? "unarchive" : "archive") + '" data-id="' + p.id + '">' +
      (p.archived ? "恢复" : "归档") + "</button>" +
      '<button class="btn-tiny danger" type="button" data-act="del-plan" data-id="' + p.id + '">删除</button>' +
      "</div></div>"
    );
  }

  /* ================= 提示与特效 ================= */
  function toast(msg, plain) {
    var el = $("#toast");
    el.textContent = msg;
    el.classList.toggle("plain", !!plain);
    el.classList.add("is-open");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove("is-open");
    }, 2200);
  }

  function confetti() {
    var canvas = $("#fx");
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var w = global.innerWidth;
    var h = global.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var colors = ["#1ef0b4", "#d6ff3d", "#ffffff", "#12c99a"];
    var parts = [];
    for (var i = 0; i < 70; i++) {
      parts.push({
        x: w / 2 + (Math.random() - 0.5) * w * 0.5,
        y: h * 0.42 + (Math.random() - 0.5) * 60,
        vx: (Math.random() - 0.5) * 9,
        vy: -Math.random() * 11 - 3,
        size: 3 + Math.random() * 5,
        color: colors[(Math.random() * colors.length) | 0],
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.3,
        life: 1,
      });
    }
    var start = performance.now();
    function frame(now) {
      var t = now - start;
      ctx.clearRect(0, 0, w, h);
      parts.forEach(function (p) {
        p.vy += 0.42;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        p.life = Math.max(0, 1 - t / 1500);
        ctx.save();
        ctx.globalAlpha = p.life;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        ctx.restore();
      });
      if (t < 1500) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, w, h);
    }
    requestAnimationFrame(frame);
  }

  /* ================= 弹层控制 ================= */
  function openSheet(id) {
    $$(".sheet").forEach(function (s) { s.classList.remove("is-open"); });
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.add("is-open");
    $("#scrim").classList.add("is-open");
    document.body.classList.add("sheet-open");
  }

  function closeSheets() {
    $$(".sheet").forEach(function (s) { s.classList.remove("is-open"); });
    $("#scrim").classList.remove("is-open");
    document.body.classList.remove("sheet-open");
  }

  /* ================= 录入 ================= */
  function openEntrySheet() {
    var plan = store.currentPlan();
    if (!plan) {
      openPlanSheet(null);
      return;
    }
    var s = store.computeStats(plan, U.todayKey());
    entryState.value = "";
    entryState.date = U.todayKey();
    entryState.planId = plan.id;

    $("#entryHint").textContent =
      "上次记录 " + U.fmtInt(s.current) + " · 今日已攒 " + U.fmtSigned(Math.max(0, s.today.delta));
    updateEntryValue();

    var dateInput = $("#entryDate");
    dateInput.value = U.todayKey();
    dateInput.min = plan.startDate;
    dateInput.max = U.todayKey();
    dateInput.hidden = true;
    $$("#entryDateSeg .seg-btn").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-day") === "today");
    });

    openSheet("sheet-entry");
  }

  function updateEntryValue() {
    var el = $("#entryValue");
    var v = entryState.value;
    el.textContent = v ? U.fmtInt(Number(v)) : "0";
    el.style.color = v ? "var(--text)" : "var(--dim-2)";
  }

  function keypadPress(key) {
    var v = entryState.value;
    if (key === "del") {
      v = v.slice(0, -1);
    } else if (key === "000") {
      if (v) v = v + "000";
    } else {
      if (v.length >= 10) return;
      v = v + key;
    }
    v = v.replace(/^0+(?=\d)/, "");
    entryState.value = v;
    updateEntryValue();
  }

  function saveEntry() {
    var plan = store.getPlan(entryState.planId) || store.currentPlan();
    if (!plan) return;
    if (!entryState.value) {
      toast("请输入当前金币数量", true);
      return;
    }
    var coins = parseInt(entryState.value, 10);
    var date = entryState.date;
    if (!coins && coins !== 0) {
      toast("金币数量格式不正确", true);
      return;
    }
    if (date < plan.startDate) {
      toast("日期早于计划开始日期", true);
      return;
    }
    if (date > U.todayKey()) {
      toast("不能记录未来日期", true);
      return;
    }

    store.addEntry(plan.id, date, coins);
    var s = store.computeStats(plan, U.todayKey());
    var point = null;
    for (var i = 0; i < s.series.length; i++) {
      if (s.series[i].date === date) { point = s.series[i]; break; }
    }
    var delta = point ? point.delta : 0;

    closeSheets();
    renderAll();

    var unlocked = store.checkMilestones(plan, s);
    if (unlocked.length) {
      confetti();
      var maxLv = Math.max.apply(null, unlocked);
      toast(maxLv === 100 ? "目标达成！100% 里程碑解锁" : "解锁 " + maxLv + "% 里程碑，继续冲！");
    } else if (s.achieved) {
      toast("已达成目标！当前 " + U.fmtInt(s.current));
    } else {
      toast("已记录 " + U.fmtInt(coins) + " 金币 · " + (delta >= 0 ? "当日 +" : "当日 ") + U.fmtInt(delta));
    }
  }

  /* ================= 计划表单 ================= */
  function openPlanSheet(plan) {
    planFormState.editingId = plan ? plan.id : null;
    $("#planFormTitle").textContent = plan ? "编辑计划" : "新建攒金币计划";
    $("#planSave").textContent = plan ? "保存修改" : "创建计划";

    var today = U.todayKey();
    $("#fName").value = plan ? plan.name : "";
    $("#fStart").value = plan ? plan.startDate : today;
    $("#fBase").value = plan ? plan.baseCoins : "";
    $("#fTarget").value = plan ? plan.targetCoins : "";
    $("#fDeadline").value = plan ? plan.deadline : U.addDays(today, 30);
    $("#fStart").max = today;

    updatePlanHint();
    openSheet("sheet-plan");
  }

  function updatePlanHint() {
    var el = $("#fHint");
    var base = Number($("#fBase").value || 0);
    var target = Number($("#fTarget").value || 0);
    var start = $("#fStart").value;
    var dl = $("#fDeadline").value;
    el.className = "form-hint";

    if (!start || !dl) {
      el.textContent = "选择日期后显示所需日均";
      return;
    }
    var span = U.diffDays(start, dl);
    if (span < 0) {
      el.className = "form-hint err";
      el.textContent = "截止日期需要晚于起始日期";
      return;
    }
    if (target <= base) {
      el.className = "form-hint err";
      el.textContent = "目标金币需要大于起始金币";
      return;
    }
    var days = span + 1;
    var need = (target - base) / days;
    el.innerHTML =
      "周期 <b>" + days + "</b> 天 · 净增 <b>" + U.fmtInt(target - base) + "</b> 金币 · 平均每天 <b>" +
      U.fmtInt(need) + "</b>";
  }

  function savePlan() {
    var name = ($("#fName").value || "").trim() || "我的金币计划";
    var start = $("#fStart").value;
    var deadline = $("#fDeadline").value;
    var base = Number($("#fBase").value || 0);
    var target = Number($("#fTarget").value || 0);
    var today = U.todayKey();

    if (!start || !deadline) { toast("请选择起止日期", true); return; }
    if (start > today) { toast("起始日期不能晚于今天", true); return; }
    if (deadline < start) { toast("截止日期需要晚于起始日期", true); return; }
    if (target <= base) { toast("目标金币需要大于起始金币", true); return; }
    if (base < 0 || target < 0) { toast("金币数量不能为负", true); return; }

    if (planFormState.editingId) {
      var editing = store.getPlan(planFormState.editingId);
      var earliest = null;
      if (editing && editing.entries.length) {
        editing.entries.forEach(function (e) {
          if (!earliest || e.date < earliest) earliest = e.date;
        });
      }
      if (earliest && start > earliest) {
        toast("起始日期不能晚于已有记录（" + U.fmtDate(earliest) + "）", true);
        return;
      }
      store.editPlan(planFormState.editingId, {
        name: name, startDate: start, baseCoins: base, targetCoins: target, deadline: deadline,
      });
      closeSheets();
      renderAll();
      toast("计划已更新");
    } else {
      store.createPlan({
        name: name, startDate: start, baseCoins: base, targetCoins: target, deadline: deadline,
      });
      closeSheets();
      renderAll();
      setTimeout(function () { openEntrySheet(); }, 320);
      toast("计划已创建，记下当前金币吧");
    }
  }

  /* ================= 切换计划 ================= */
  function renderSwitchList() {
    var currentId = store.currentPlan() ? store.currentPlan().id : null;
    var plans = store.allPlans().filter(function (p) {
      return !p.archived || p.id === currentId;
    });
    var el = $("#switchList");
    if (!plans.length) {
      el.innerHTML = '<div class="form-hint">还没有计划，先新建一个吧。</div>';
      return;
    }
    var today = U.todayKey();
    el.innerHTML = plans.map(function (p) {
      var s = store.computeStats(p, today);
      return (
        '<button class="switch-item' + (p.id === currentId ? " is-active" : "") + '" type="button" data-act="set-current" data-id="' + p.id + '">' +
        '<span class="switch-item-body">' +
        '<span class="switch-item-name">' + esc(p.name) + (p.archived ? '<span class="pill gray">归档</span>' : "") + "</span>" +
        '<span class="switch-item-meta">' + U.fmtInt(s.current) + " / " + U.fmtInt(p.targetCoins) + " · " + Math.round(s.progress * 100) + "%</span>" +
        "</span>" +
        (p.id === currentId ? '<span class="switch-check">✓</span>' : "") +
        "</button>"
      );
    }).join("");
  }

  function openSwitchSheet() {
    renderSwitchList();
    openSheet("sheet-switch");
  }

  /* ================= 确认框 ================= */
  function openConfirm(opts) {
    return new Promise(function (resolve) {
      var layer = document.createElement("div");
      layer.className = "confirm-layer";
      layer.innerHTML =
        '<div class="confirm-scrim"></div>' +
        '<div class="confirm-box">' +
        '<div class="kicker">CONFIRM</div>' +
        '<h3 class="confirm-title">' + esc(opts.title) + "</h3>" +
        '<p class="confirm-text">' + esc(opts.text || "") + "</p>" +
        '<div class="confirm-actions">' +
        '<button class="btn-ghost" type="button" data-cancel>取消</button>' +
        '<button class="btn-primary" type="button" data-ok style="flex:1;' + (opts.danger ? "background:linear-gradient(135deg,#ff8a9c,#ff5b73);" : "") + '">' + esc(opts.ok || "确定") + "</button>" +
        "</div></div>";
      document.body.appendChild(layer);
      requestAnimationFrame(function () { layer.classList.add("is-open"); });

      function done(val) {
        layer.classList.remove("is-open");
        setTimeout(function () {
          if (layer.parentNode) layer.parentNode.removeChild(layer);
        }, 240);
        resolve(val);
      }
      layer.querySelector("[data-cancel]").addEventListener("click", function () { done(false); });
      layer.querySelector(".confirm-scrim").addEventListener("click", function () { done(false); });
      layer.querySelector("[data-ok]").addEventListener("click", function () { done(true); });
    });
  }

  /* ================= 导出 / 导入 ================= */
  function doExport() {
    var data = store.exportData();
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    var d = new Date();
    a.href = url;
    a.download = "金币计划备份-" + U.dateKey(d) + ".json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    closeSheets();
    toast("备份文件已导出");
  }

  function doImport(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var res = store.importData(String(reader.result), "merge");
        renderAll();
        closeSheets();
        toast("导入完成：新增 " + res.added + " 个计划，" + res.entries + " 条记录");
      } catch (err) {
        toast("导入失败：" + err.message, true);
      }
    };
    reader.onerror = function () { toast("文件读取失败", true); };
    reader.readAsText(file);
  }

  function showHelp() {
    closeSheets();
    var layer = document.createElement("section");
    layer.className = "sheet is-open";
    layer.setAttribute("role", "dialog");
    layer.innerHTML =
      '<div class="sheet-head"><div><div class="kicker">GUIDE</div><h2 class="sheet-title">使用说明</h2></div>' +
      '<button class="icon-btn" type="button" data-help-close aria-label="关闭">✕</button></div>' +
      '<div class="doc">' +
      "<h3>每天怎么记</h3>" +
      "<ul><li>新建计划时填入<b>起始金币</b>作为基数，再设目标与截止日。</li>" +
      "<li>每次领到金币都记一次<b>当前总金币</b>，一天记几次都行，<b>以当天最后一次为准</b>。</li>" +
      "<li>漏记几天没关系，下次录入时会自动补上期间的净增。</li>" +
      "<li>可以切到「补录」选择过去的日期补记。</li></ul>" +
      "<h3>统计口径</h3>" +
      "<ul><li><b>当日攒入</b> = 当天最后一次 − 前一天的最后一次（起始日则与基数比较）。</li>" +
      "<li><b>日均</b> = 累计攒入 ÷ 已记录天数（起始日到最后录入日，含两端）。</li>" +
      "<li><b>剩余天数</b>：今天已录入则从明天算到截止日；今天还没录入则把今天也算上。</li>" +
      "<li><b>达标需日均</b> = 剩余差额 ÷ 剩余天数。</li>" +
      "<li><b>预计截止总量</b> = 当前金币 + 日均 × 剩余天数。</li>" +
      "<li><b>进度条</b> = 当前金币 ÷ 目标金币（不扣基数）。</li></ul>" +
      "<h3>数据安全</h3>" +
      "<p>所有数据只保存在本机浏览器中，不会上传。清理浏览器数据或更换设备会丢失，建议在「计划 → 数据管理」定期导出 JSON 备份。</p>" +
      "</div>" +
      '<div class="sheet-foot"><button class="btn-primary" type="button" data-help-close>知道了</button></div>';
    document.body.appendChild(layer);
    $("#scrim").classList.add("is-open");
    document.body.classList.add("sheet-open");
    layer.addEventListener("click", function (e) {
      if (e.target.closest("[data-help-close]")) {
        layer.classList.remove("is-open");
        document.body.classList.remove("sheet-open");
        $("#scrim").classList.remove("is-open");
        setTimeout(function () {
          if (layer.parentNode) layer.parentNode.removeChild(layer);
        }, 300);
      }
    });
  }

  function doClear() {
    openConfirm({
      title: "清空全部数据？",
      text: "所有计划和每日记录都会被删除，此操作不可恢复。建议先导出备份。",
      ok: "清空",
      danger: true,
    }).then(function (yes) {
      if (!yes) return;
      store.clearAll();
      closeSheets();
      renderAll();
      toast("已清空全部数据", true);
    });
  }

  /* ================= 事件绑定 ================= */
  function bindEvents() {
    $("#tabbar").addEventListener("click", function (e) {
      var btn = e.target.closest(".tab");
      if (!btn) return;
      setView(btn.getAttribute("data-view"));
    });

    $("#planChip").addEventListener("click", function () {
      if (!store.currentPlan()) openPlanSheet(null);
      else openSwitchSheet();
    });

    $("#btnMore").addEventListener("click", function () { openSheet("sheet-more"); });
    $("#btnFab").addEventListener("click", openEntrySheet);
    $("#scrim").addEventListener("click", closeSheets);
    $$("[data-close]").forEach(function (b) { b.addEventListener("click", closeSheets); });

    $("#keypad").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-k]");
      if (btn) keypadPress(btn.getAttribute("data-k"));
    });

    $("#entrySave").addEventListener("click", saveEntry);

    $("#entryDateSeg").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-day]");
      if (!btn) return;
      $$("#entryDateSeg .seg-btn").forEach(function (b) { b.classList.remove("is-active"); });
      btn.classList.add("is-active");
      var mode = btn.getAttribute("data-day");
      var input = $("#entryDate");
      if (mode === "today") {
        input.hidden = true;
        entryState.date = U.todayKey();
      } else {
        input.hidden = false;
        input.value = entryState.date;
        entryState.date = input.value || U.todayKey();
      }
    });

    $("#entryDate").addEventListener("change", function () {
      entryState.date = this.value || U.todayKey();
    });

    ["fBase", "fTarget", "fStart", "fDeadline"].forEach(function (id) {
      $("#" + id).addEventListener("input", updatePlanHint);
      $("#" + id).addEventListener("change", updatePlanHint);
    });

    $("#planSave").addEventListener("click", savePlan);
    $("#switchNew").addEventListener("click", function () {
      closeSheets();
      setTimeout(function () { openPlanSheet(null); }, 240);
    });

    $("#importInput").addEventListener("change", function () {
      if (this.files && this.files[0]) doImport(this.files[0]);
      this.value = "";
    });

    document.addEventListener("click", function (e) {
      var menuItem = e.target.closest(".menu-item");
      if (menuItem) {
        var action = menuItem.getAttribute("data-action");
        if (action === "export") doExport();
        if (action === "import") $("#importInput").click();
        if (action === "demo") {
          store.seedDemo();
          closeSheets();
          renderAll();
          setView("overview");
          toast("示例计划已载入");
        }
        if (action === "help") showHelp();
        return;
      }

      var toggle = e.target.closest("[data-rec-toggle]");
      if (toggle && !e.target.closest("[data-del-entry]")) {
        var dayEl = toggle.parentElement;
        var key = toggle.getAttribute("data-rec-toggle");
        openDays[key] = !dayEl.classList.contains("open");
        dayEl.classList.toggle("open");
        return;
      }

      var del = e.target.closest("[data-del-entry]");
      if (del) {
        var planId = del.getAttribute("data-plan");
        var entryId = del.getAttribute("data-del-entry");
        var plan = store.getPlan(planId);
        if (!plan) return;
        openConfirm({
          title: "删除这条记录？",
          text: "删除后会重新计算当天与整体的统计。",
          ok: "删除",
          danger: true,
        }).then(function (yes) {
          if (!yes) return;
          store.deleteEntry(planId, entryId);
          renderAll();
          toast("记录已删除", true);
        });
        return;
      }

      var actBtn = e.target.closest("[data-act]");
      if (!actBtn) return;
      var act = actBtn.getAttribute("data-act");
      var id = actBtn.getAttribute("data-id");

      if (act === "new-plan") { closeSheets(); openPlanSheet(null); }
      if (act === "open-entry") openEntrySheet();
      if (act === "demo") {
        store.seedDemo();
        renderAll();
        setView("overview");
        toast("示例计划已载入");
      }
      if (act === "set-current") {
        store.setCurrent(id);
        closeSheets();
        renderAll();
        toast("已切换到 " + store.currentPlan().name);
      }
      if (act === "edit-plan") { closeSheets(); openPlanSheet(store.getPlan(id)); }
      if (act === "archive") {
        store.archivePlan(id, true);
        renderAll();
        toast("计划已归档", true);
      }
      if (act === "unarchive") {
        store.archivePlan(id, false);
        renderAll();
        toast("计划已恢复");
      }
      if (act === "del-plan") {
        var p = store.getPlan(id);
        openConfirm({
          title: "删除计划「" + (p ? p.name : "") + "」？",
          text: "计划内所有每日记录会一起删除，无法恢复。",
          ok: "删除计划",
          danger: true,
        }).then(function (yes) {
          if (!yes) return;
          store.deletePlan(id);
          renderAll();
          setView("plans");
          toast("计划已删除", true);
        });
      }
      if (act === "export") doExport();
      if (act === "import") $("#importInput").click();
      if (act === "clear") doClear();
    });

    var resizeTimer = null;
    global.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (activeView === "overview" || activeView === "trend") renderView(activeView);
      }, 180);
    });
  }

  /* ================= 启动 ================= */
  function boot() {
    store.load();
    var initial = (global.location.hash || "").replace("#", "");
    if (VIEWS.indexOf(initial) >= 0) activeView = initial;

    bindEvents();
    renderAll();

    global.addEventListener("hashchange", function () {
      var name = (global.location.hash || "").replace("#", "");
      if (VIEWS.indexOf(name) >= 0 && name !== activeView) renderView(name);
    });

    if ("serviceWorker" in navigator && (location.protocol === "http:" || location.protocol === "https:")) {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window);
