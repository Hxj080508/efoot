/* 通用工具：日期、数字格式化 */
(function (global) {
  "use strict";

  var EF = (global.EF = global.EF || {});

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function dateKey(d) {
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function parseKey(key) {
    var parts = String(key).split("-");
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }

  function todayKey() {
    return dateKey(new Date());
  }

  /* b - a，单位为天，使用 UTC 避免夏令时误差 */
  function diffDays(aKey, bKey) {
    var a = parseKey(aKey);
    var b = parseKey(bKey);
    var ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    var ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((ub - ua) / 86400000);
  }

  function addDays(key, n) {
    var d = parseKey(key);
    d.setDate(d.getDate() + n);
    return dateKey(d);
  }

  function weekdayShort(key) {
    return ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][parseKey(key).getDay()];
  }

  function fmtDate(key) {
    var d = parseKey(key);
    return d.getMonth() + 1 + "月" + d.getDate() + "日";
  }

  function fmtDateFull(key) {
    return fmtDate(key) + " " + weekdayShort(key);
  }

  /* 1234567 -> 1,234,567 */
  function fmtInt(n) {
    var num = Math.round(Number(n) || 0);
    var neg = num < 0;
    var s = String(Math.abs(num)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (neg ? "-" : "") + s;
  }

  /* 带正负号 */
  function fmtSigned(n) {
    var v = Math.round(Number(n) || 0);
    return (v > 0 ? "+" : "") + fmtInt(v);
  }

  function fmtCompact(n) {
    var v = Number(n) || 0;
    var abs = Math.abs(v);
    if (abs >= 10000) {
      var w = v / 10000;
      return (Math.round(w * 10) / 10).toFixed(w % 1 === 0 ? 0 : 1) + "万";
    }
    return fmtInt(v);
  }

  /* 0 -> "无", 3 -> "3 天" */
  function fmtDays(n) {
    var v = Math.round(Number(n) || 0);
    if (v <= 0) return "0";
    return v >= 1000 ? fmtCompact(v) : String(v);
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /* 时间戳 -> HH:mm */
  function fmtTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "--:--";
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }

  EF.util = {
    pad2: pad2,
    dateKey: dateKey,
    parseKey: parseKey,
    todayKey: todayKey,
    diffDays: diffDays,
    addDays: addDays,
    weekdayShort: weekdayShort,
    fmtDate: fmtDate,
    fmtDateFull: fmtDateFull,
    fmtInt: fmtInt,
    fmtSigned: fmtSigned,
    fmtCompact: fmtCompact,
    fmtDays: fmtDays,
    clamp: clamp,
    escapeHtml: escapeHtml,
    fmtTime: fmtTime,
  };
})(window);
