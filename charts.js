/* Canvas 图表：每日攒入柱状图、累计存量走势与预测 */
(function (global) {
  "use strict";

  var EF = (global.EF = global.EF || {});
  var U = EF.util;

  var C = {
    acc: "#1ef0b4",
    acc2: "#d6ff3d",
    danger: "#ff5b73",
    dim: "#5c737a",
    text: "#8ba4a9",
    grid: "rgba(255,255,255,0.07)",
    axis: "rgba(110,255,214,0.16)",
  };

  function setup(canvas, cssW, cssH) {
    var dpr = Math.min(global.devicePixelRatio || 1, 3);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    return ctx;
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, Math.abs(h));
    ctx.beginPath();
    if (h >= 0) {
      ctx.moveTo(x, y + h);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h);
    } else {
      ctx.moveTo(x, y + h);
      ctx.lineTo(x, y - r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y - r);
      ctx.lineTo(x + w, y + h);
    }
    ctx.closePath();
  }

  /* 挑选 x 轴标签索引，从右往左保留，避免文字重叠 */
  function pickLabels(count, xOf, step, minGap) {
    var idxs = [];
    for (var i = 0; i < count; i += step) idxs.push(i);
    if (idxs.indexOf(count - 1) < 0) idxs.push(count - 1);
    var kept = [];
    for (var k = idxs.length - 1; k >= 0; k--) {
      var x = xOf(idxs[k]);
      if (!kept.length || kept[0].x - x >= minGap) kept.unshift({ i: idxs[k], x: x });
    }
    return kept;
  }

  function emptyHint(ctx, w, h, text) {
    ctx.fillStyle = C.dim;
    ctx.font = "12px -apple-system, PingFang SC, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, h / 2);
  }

  /* ---------- 每日攒入柱状图 ---------- */
  function drawDaily(canvas, series) {
    var host = canvas.parentElement;
    var hostW = Math.max(240, (host ? host.clientWidth : 320) - 8);
    var padL = 42;
    var padR = 18;
    var padT = 26;
    var padB = 26;
    var avail = Math.max(160, hostW - padL - padR);
    var band = Math.min(30, Math.max(11, avail / Math.max(1, series.length)));
    var w = Math.max(hostW, series.length * band + padL + padR);
    var h = 186;
    var ctx = setup(canvas, w, h);

    if (!series.length) {
      emptyHint(ctx, w, h, "还没有录入记录，点击下方「记录金币」开始");
      return;
    }

    var maxV = 0;
    var minV = 0;
    series.forEach(function (d) {
      if (d.recorded) {
        if (d.delta > maxV) maxV = d.delta;
        if (d.delta < minV) minV = d.delta;
      }
    });
    if (maxV === 0 && minV === 0) maxV = 1000;
    var span = maxV - minV;
    if (span <= 0) span = 1;
    maxV += span * 0.14;

    var plotH = h - padT - padB;
    var yOf = function (v) {
      return padT + ((maxV - v) / (maxV - minV)) * plotH;
    };
    var zeroY = yOf(0);

    /* 网格 */
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    ctx.font = "10px -apple-system, PingFang SC, sans-serif";
    ctx.fillStyle = C.dim;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    var gridVals = maxV > 0 ? [maxV * 0.98, maxV / 2] : [];
    if (minV < 0) gridVals.push(minV);
    gridVals.forEach(function (v) {
      var gy = Math.round(yOf(v)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(w - padR, gy);
      ctx.stroke();
      ctx.fillText(U.fmtCompact(v), padL - 8, gy);
    });

    /* 零轴 */
    ctx.strokeStyle = C.axis;
    ctx.beginPath();
    ctx.moveTo(padL, Math.round(zeroY) + 0.5);
    ctx.lineTo(w - padR, Math.round(zeroY) + 0.5);
    ctx.stroke();

    var barW = Math.min(band - 10, 18);
    var best = -Infinity;
    series.forEach(function (d) {
      if (d.recorded && d.delta > best) best = d.delta;
    });

    series.forEach(function (d, i) {
      var cx = padL + band * i + band / 2;
      var x = cx - barW / 2;
      if (!d.recorded) {
        /* 未记录日：底部小提示点 */
        ctx.fillStyle = "rgba(255,255,255,0.1)";
        ctx.beginPath();
        ctx.arc(cx, zeroY + 4, 1.6, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      if (d.delta === 0) {
        ctx.fillStyle = "rgba(110,255,214,0.28)";
        ctx.fillRect(x, zeroY - 2, barW, 2.5);
        return;
      }
      var top = d.delta > 0 ? yOf(d.delta) : zeroY;
      var barH = d.delta > 0 ? zeroY - top : yOf(d.delta) - zeroY;
      var isBest = d.delta === best && d.delta > 0;
      var grad = ctx.createLinearGradient(0, top, 0, top + barH);
      if (d.delta > 0) {
        grad.addColorStop(0, isBest ? C.acc2 : C.acc);
        grad.addColorStop(1, isBest ? "rgba(214,255,61,0.28)" : "rgba(30,240,180,0.22)");
      } else {
        grad.addColorStop(0, "rgba(255,91,115,0.28)");
        grad.addColorStop(1, C.danger);
      }
      ctx.fillStyle = grad;
      roundRect(ctx, x, top, barW, barH, 4);
      ctx.fill();

      if (isBest) {
        ctx.fillStyle = C.acc2;
        ctx.font = "700 9.5px -apple-system, PingFang SC, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText("+" + U.fmtCompact(d.delta), cx, top - 4);
      }
    });

    /* x 轴日期（自动避免重叠） */
    var step = Math.max(1, Math.ceil(series.length / 6));
    ctx.fillStyle = C.dim;
    ctx.font = "9.5px -apple-system, PingFang SC, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    var labels = pickLabels(series.length, function (i) {
      return padL + band * i + band / 2;
    }, step, 34);
    labels.forEach(function (item) {
      var dt = U.parseKey(series[item.i].date);
      ctx.fillText(dt.getMonth() + 1 + "/" + dt.getDate(), item.x, h - padB + 9);
    });
  }

  /* ---------- 累计存量走势 + 目标线 + 预测 ---------- */
  function drawTrend(canvas, stats) {
    var host = canvas.parentElement;
    var hostW = Math.max(240, (host ? host.clientWidth : 320) - 8);
    var plan = stats.plan;
    var series = stats.series;
    var today = U.todayKey();
    var domainStart = plan.startDate;
    var domainEnd = plan.deadline;
    if (stats.lastRecordDate && stats.lastRecordDate > domainEnd) domainEnd = stats.lastRecordDate;
    if (today > domainEnd) domainEnd = today;

    var totalDays = Math.max(1, U.diffDays(domainStart, domainEnd));
    var padL = 46;
    var padR = 26;
    var padT = 22;
    var padB = 26;
    var avail = Math.max(150, hostW - padL - padR);
    var band = Math.min(24, Math.max(2, avail / totalDays));
    var w = Math.max(hostW, totalDays * band + padL + padR);
    var h = 208;
    var ctx = setup(canvas, w, h);

    if (!series.length) {
      emptyHint(ctx, w, h, "录入第一笔金币后，这里会显示累计走势与预测");
      return;
    }

    var xOf = function (key) {
      return padL + U.diffDays(domainStart, key) * band + band / 2;
    };

    var maxVal = Math.max(stats.target, stats.current, stats.projected, stats.base);
    var minVal = Math.min(stats.base, stats.current, 0);
    if (maxVal === minVal) maxVal = minVal + 1000;
    var pad = (maxVal - minVal) * 0.12;
    maxVal += pad;
    minVal = Math.max(0, minVal - pad * 0.3);
    var plotH = h - padT - padB;
    var yOf = function (v) {
      return padT + ((maxVal - v) / (maxVal - minVal)) * plotH;
    };

    /* 网格 */
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    ctx.font = "9.5px -apple-system, PingFang SC, sans-serif";
    ctx.fillStyle = C.dim;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (var g = 0; g <= 3; g++) {
      var gv = minVal + ((maxVal - minVal) * g) / 3;
      var gy = Math.round(yOf(gv)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(w - padR, gy);
      ctx.stroke();
      ctx.fillText(U.fmtCompact(gv), padL - 8, gy);
    }

    /* 基线与目标线 */
    var baseY = yOf(stats.base);
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.moveTo(padL, baseY);
    ctx.lineTo(w - padR, baseY);
    ctx.stroke();
    ctx.setLineDash([]);

    var targetY = yOf(stats.target);
    ctx.strokeStyle = C.acc2;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, targetY);
    ctx.lineTo(w - padR, targetY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = C.acc2;
    ctx.font = "700 9.5px -apple-system, PingFang SC, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText("目标 " + U.fmtCompact(stats.target), padL + 2, targetY - 4);

    /* 实际累计面积 */
    var pts = series.map(function (d) {
      return { x: xOf(d.date), y: yOf(d.value), v: d.value };
    });

    var areaGrad = ctx.createLinearGradient(0, padT, 0, h - padB);
    areaGrad.addColorStop(0, "rgba(30,240,180,0.34)");
    areaGrad.addColorStop(1, "rgba(30,240,180,0)");
    ctx.beginPath();
    ctx.moveTo(pts[0].x, h - padB);
    pts.forEach(function (p) {
      ctx.lineTo(p.x, p.y);
    });
    ctx.lineTo(pts[pts.length - 1].x, h - padB);
    ctx.closePath();
    ctx.fillStyle = areaGrad;
    ctx.fill();

    /* 预测虚线 */
    var projStartKey = stats.lastRecordDate && stats.lastRecordDate > today ? stats.lastRecordDate : today;
    if (stats.remainingDays > 0 || projStartKey < domainEnd) {
      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "rgba(139,164,169,0.85)";
      ctx.lineWidth = 1.5;
      ctx.moveTo(xOf(projStartKey), yOf(stats.current));
      ctx.lineTo(xOf(domainEnd), yOf(stats.projected));
      ctx.stroke();
      ctx.setLineDash([]);

      var endX = xOf(domainEnd);
      var endY = yOf(stats.projected);
      ctx.fillStyle = stats.onTrack ? C.acc2 : C.dim;
      ctx.beginPath();
      ctx.arc(endX, endY, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    /* 实际折线 */
    ctx.beginPath();
    pts.forEach(function (p, i) {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.strokeStyle = C.acc;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.shadowColor = "rgba(30,240,180,0.55)";
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.shadowBlur = 0;

    /* 当前点 */
    var lastPt = pts[pts.length - 1];
    ctx.fillStyle = "#04120e";
    ctx.beginPath();
    ctx.arc(lastPt.x, lastPt.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = C.acc;
    ctx.lineWidth = 2;
    ctx.stroke();

    /* x 轴日期 */
    var step = Math.max(1, Math.ceil(totalDays / 6));
    ctx.fillStyle = C.dim;
    ctx.font = "9.5px -apple-system, PingFang SC, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    var xLabels = pickLabels(totalDays + 1, function (i) {
      return padL + i * band + band / 2;
    }, step, 34);
    xLabels.forEach(function (item) {
      var key = U.addDays(domainStart, item.i);
      var dt = U.parseKey(key);
      ctx.fillText(dt.getMonth() + 1 + "/" + dt.getDate(), item.x, h - padB + 9);
    });

    /* 今日刻度 */
    if (today >= domainStart && today <= domainEnd) {
      var tx = xOf(today);
      ctx.strokeStyle = "rgba(214,255,61,0.35)";
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(tx, padT - 6);
      ctx.lineTo(tx, h - padB);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(214,255,61,0.75)";
      ctx.font = "700 9px -apple-system, PingFang SC, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText("今天", tx, padT - 18);
    }
  }

  /* ---------- 迷你走势（概览页） ---------- */
  function drawSpark(canvas, series) {
    var host = canvas.parentElement;
    var w = Math.max(200, host ? host.clientWidth : 300);
    var h = 62;
    var ctx = setup(canvas, w, h);
    if (series.length < 2) {
      ctx.strokeStyle = "rgba(110,255,214,0.22)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, h - 10);
      ctx.lineTo(w, h - 10);
      ctx.stroke();
      return;
    }
    var vals = series.map(function (d) { return d.value; });
    var min = Math.min.apply(null, vals);
    var max = Math.max.apply(null, vals);
    if (max === min) max = min + 1;
    var stepX = w / (vals.length - 1);
    var yOf = function (v) {
      return h - 5 - ((v - min) / (max - min)) * (h - 12);
    };
    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "rgba(30,240,180,0.35)");
    grad.addColorStop(1, "rgba(30,240,180,0)");
    ctx.beginPath();
    ctx.moveTo(0, h);
    vals.forEach(function (v, i) {
      ctx.lineTo(i * stepX, yOf(v));
    });
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    vals.forEach(function (v, i) {
      var x = i * stepX;
      var y = yOf(v);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = C.acc;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.stroke();

    ctx.fillStyle = C.acc;
    ctx.beginPath();
    ctx.arc(w - 1, yOf(vals[vals.length - 1]), 3, 0, Math.PI * 2);
    ctx.fill();
  }

  EF.charts = {
    drawDaily: drawDaily,
    drawTrend: drawTrend,
    drawSpark: drawSpark,
  };
})(window);
