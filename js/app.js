/* Freelance Rate & Profit Calculator - UI layer */
(function () {
  'use strict';

  var STORAGE_KEY = 'frpc.v2';

  var CURRENCY_DEFAULTS = {
    IDR: { net: 15000000, costs: 1500000, locale: 'id-ID' },
    USD: { net: 4000, costs: 400, locale: 'en-US' },
    EUR: { net: 3500, costs: 350, locale: 'en-IE' },
    GBP: { net: 3000, costs: 300, locale: 'en-GB' },
    SGD: { net: 5000, costs: 500, locale: 'en-SG' },
    AUD: { net: 5500, costs: 550, locale: 'en-AU' }
  };

  var BASE_DEFAULTS = {
    currency: 'USD', tax: 10, buffer: 10, hours: 40, util: 65,
    weeksOff: 4, projHours: 40, contingency: 20
  };

  var COLORS = {
    takeHome: '#4f46e5',
    buffer: '#10b981',
    tax: '#f59e0b',
    costs: '#94a3b8'
  };

  var $ = function (id) { return document.getElementById(id); };

  function defaultsFor(cur) {
    var c = CURRENCY_DEFAULTS[cur] || CURRENCY_DEFAULTS.IDR;
    return Object.assign({}, BASE_DEFAULTS, { currency: cur, net: c.net, costs: c.costs });
  }

  /* ---------- State ---------- */
  var state = load();

  function load() {
    var s = defaultsFor('USD');
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var saved = JSON.parse(raw);
        if (saved && typeof saved === 'object') {
          Object.keys(s).forEach(function (k) {
            if (saved[k] !== undefined && (k === 'currency' ? CURRENCY_DEFAULTS[saved[k]] : isFinite(Number(saved[k])))) {
              s[k] = k === 'currency' ? saved[k] : Number(saved[k]);
            }
          });
        }
      }
    } catch (e) { /* storage unavailable - ignore */ }
    return s;
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  /* ---------- Formatting ---------- */
  function locale() { return CURRENCY_DEFAULTS[state.currency].locale; }

  function money(v, opts) {
    opts = opts || {};
    var dec = opts.dec;
    if (dec === undefined) dec = (state.currency === 'IDR' || Math.abs(v) >= 100) ? 0 : 2;
    return new Intl.NumberFormat(locale(), {
      style: 'currency', currency: state.currency,
      minimumFractionDigits: dec, maximumFractionDigits: dec
    }).format(v);
  }

  function symbol() {
    try {
      var p = new Intl.NumberFormat('en-US', { style: 'currency', currency: state.currency, currencyDisplay: 'narrowSymbol' })
        .formatToParts(0).filter(function (x) { return x.type === 'currency'; })[0];
      return p ? p.value : state.currency;
    } catch (e) { return state.currency; }
  }

  function groupInt(v) {
    return new Intl.NumberFormat(locale(), { maximumFractionDigits: 0 }).format(v);
  }

  function pct(v, d) { return (v * 100).toFixed(d === undefined ? 0 : d) + '%'; }

  function parseMoney(str) {
    var digits = String(str).replace(/[^\d]/g, '');
    return digits ? Number(digits) : 0;
  }

  /* ---------- Inputs wiring ---------- */
  var sliders = {
    tax:         { out: 'taxOut',         fmt: function (v) { return v + '%'; } },
    buffer:      { out: 'bufferOut',      fmt: function (v) { return v + '%'; } },
    hours:       { out: 'hoursOut',       fmt: function (v) { return v + ' h/week'; } },
    util:        { out: 'utilOut',        fmt: function (v) { return v + '%'; } },
    weeksOff:    { out: 'weeksOffOut',    fmt: function (v) { return v + (v === 1 ? ' week' : ' weeks'); } },
    contingency: { out: 'contingencyOut', fmt: function (v) { return v + '%'; } }
  };

  function paintSlider(el) {
    var min = Number(el.min), max = Number(el.max);
    var fill = ((Number(el.value) - min) / (max - min)) * 100;
    el.style.setProperty('--fill', Math.min(100, Math.max(0, fill)) + '%');
  }

  function syncInputsFromState() {
    $('currency').value = state.currency;
    document.querySelectorAll('[data-cur-symbol]').forEach(function (n) { n.textContent = symbol(); });
    $('net').value = groupInt(state.net);
    $('costs').value = groupInt(state.costs);
    $('projHours').value = state.projHours;
    Object.keys(sliders).forEach(function (k) {
      var el = $(k);
      el.value = state[k];
      state[k] = Number(el.value); // honour slider bounds
      $(sliders[k].out).textContent = sliders[k].fmt(state[k]);
      paintSlider(el);
    });
  }

  function bind() {
    Object.keys(sliders).forEach(function (k) {
      $(k).addEventListener('input', function (e) {
        state[k] = Number(e.target.value);
        $(sliders[k].out).textContent = sliders[k].fmt(state[k]);
        paintSlider(e.target);
        commit();
      });
    });

    ['net', 'costs'].forEach(function (k) {
      var el = $(k);
      el.addEventListener('input', function () {
        state[k] = parseMoney(el.value);
        commit();
      });
      el.addEventListener('blur', function () { el.value = groupInt(state[k]); });
      el.addEventListener('focus', function () { el.select(); });
    });

    $('projHours').addEventListener('input', function (e) {
      var v = Number(e.target.value);
      state.projHours = isFinite(v) && v > 0 ? v : 0;
      commit();
    });

    $('currency').addEventListener('change', function (e) {
      var prev = defaultsFor(state.currency);
      var next = defaultsFor(e.target.value);
      // Swap sample amounts only if the user hasn't customised them
      if (state.net === prev.net) state.net = next.net;
      if (state.costs === prev.costs) state.costs = next.costs;
      state.currency = e.target.value;
      syncInputsFromState();
      commit();
    });

    $('resetBtn').addEventListener('click', function () {
      state = defaultsFor(state.currency);
      syncInputsFromState();
      commit();
    });

    $('copyBtn').addEventListener('click', copySummary);
    $('printBtn').addEventListener('click', function () { window.print(); });
  }

  function commit() { save(); render(); }

  /* ---------- Rendering ---------- */
  var last = null;

  function render() {
    var r = RateCalc.calculate(state);
    last = r;
    $('errorBox').classList.toggle('hidden', !!r);
    $('results').classList.toggle('hidden', !r);
    if (!r) return;

    $('hourly').textContent = money(r.hourly, { dec: state.currency === 'IDR' ? 0 : 2 });
    $('heroNote').textContent =
      'Based on ' + r.billableHoursYear.toFixed(0) + ' billable hours a year (' +
      r.billableHoursWeek.toFixed(1) + ' h/week over ' + r.workingWeeks + ' working weeks).';
    $('daily').textContent = money(r.daily);
    $('weekly').textContent = money(r.weeklyRevenue);
    $('monthly').textContent = money(r.monthlyRevenue);
    $('annual').textContent = money(r.annualRevenue);

    renderBreakdown(r);
    renderProject(r);
    renderMatrix();
    renderInsights(r);
  }

  function segments(r) {
    return [
      { key: 'takeHome', label: 'Your take-home', value: r.annualTakeHome, share: r.shares.takeHome },
      { key: 'buffer',   label: 'Profit & savings buffer', value: r.annualBuffer, share: r.shares.buffer },
      { key: 'tax',      label: 'Tax', value: r.annualTax, share: r.shares.tax },
      { key: 'costs',    label: 'Operating costs', value: r.annualCosts, share: r.shares.costs }
    ];
  }

  function renderBreakdown(r) {
    var segs = segments(r);
    var C = 2 * Math.PI * 46;
    var offset = 0;
    var svg = '';
    segs.forEach(function (s) {
      var len = Math.max(0, s.share) * C;
      if (len > 0.01) {
        svg += '<circle cx="60" cy="60" r="46" fill="none" stroke="' + COLORS[s.key] +
          '" stroke-width="16" stroke-dasharray="' + len.toFixed(3) + ' ' + (C - len).toFixed(3) +
          '" stroke-dashoffset="' + (-offset).toFixed(3) + '"></circle>';
      }
      offset += len;
    });
    $('donut').innerHTML = svg;
    $('donutPct').textContent = pct(r.shares.takeHome, 0);

    $('legend').innerHTML = segs.map(function (s) {
      return '<li class="legend-row">' +
        '<div class="flex items-center gap-2 min-w-0"><span class="legend-dot" style="background:' + COLORS[s.key] + '"></span>' +
        '<span class="text-sm font-medium text-slate-700 truncate">' + s.label + '</span></div>' +
        '<div class="text-right"><div class="text-sm font-bold tabular-nums">' + money(s.value / 12) + '<span class="text-xs font-medium text-slate-400"> /mo</span></div>' +
        '<div class="text-xs text-slate-500 tabular-nums">' + pct(s.share, 1) + ' of revenue</div></div></li>';
    }).join('');

    $('stackBar').innerHTML = segs.map(function (s) {
      return '<div style="width:' + (s.share * 100).toFixed(2) + '%;background:' + COLORS[s.key] + '" title="' + s.label + '"></div>';
    }).join('');
  }

  function renderProject(r) {
    $('projSub').textContent = state.projHours > 0
      ? state.projHours + ' hours × ' + money(r.hourly) + '/h, plus ' + state.contingency + '% buffer'
      : 'Enter the estimated hours to get a quote.';
    $('projPrice').textContent = money(r.projectPrice);
    $('projBase').textContent = money(r.projectBase);
    $('projBuf').textContent = money(r.projectContingencyAmount);
    // Share of the final price that ends up as take-home (buffer money is extra margin, so it counts too)
    var keep = r.projectPrice - r.projectPrice * (r.shares.tax + r.shares.costs);
    $('projTake').textContent = money(keep);
  }

  function renderMatrix() {
    var hoursRows = [state.hours - 10, state.hours, state.hours + 10].filter(function (h) { return h >= 5 && h <= 80; });
    var utilCols = [-20, -10, 0, 10, 20].map(function (d) { return state.util + d; })
      .filter(function (u) { return u >= 20 && u <= 100; });

    var html = '<thead><tr><th class="row-h">Hours / week ↓ &nbsp; Billable →</th>' +
      utilCols.map(function (u) { return '<th>' + u + '%</th>'; }).join('') + '</tr></thead><tbody>';

    hoursRows.forEach(function (h) {
      html += '<tr><th class="row-h">' + h + ' h</th>';
      utilCols.forEach(function (u) {
        var v = RateCalc.hourlyFor(state, h, u);
        var cur = h === state.hours && u === state.util;
        html += '<td class="' + (cur ? 'current' : '') + '">' + (v === null ? '—' : money(v)) + '</td>';
      });
      html += '</tr>';
    });
    $('matrix').innerHTML = html + '</tbody>';
  }

  function renderInsights(r) {
    var items = [];

    if (state.util > 80) {
      items.push(['warn', 'A ' + state.util + '% billable share is hard to sustain — admin, sales and revisions will eat time. Consider 60–75%.']);
    } else if (state.util < 50) {
      items.push(['info', 'Only ' + state.util + '% of your time is billable. Raising it to 65% would lower your required rate to ' + money(RateCalc.hourlyFor(state, state.hours, 65) || 0) + '/h.']);
    } else {
      items.push(['ok', 'A ' + state.util + '% billable share is a realistic planning assumption.']);
    }

    if (state.hours > 50) {
      items.push(['warn', 'Working ' + state.hours + ' hours a week risks burnout. A higher rate is a healthier lever than more hours.']);
    }

    if (state.weeksOff < 3) {
      items.push(['warn', 'Only ' + state.weeksOff + ' weeks off a year leaves no room for holidays or illness.']);
    }

    items.push(['info', 'You keep about ' + money(r.takeHomePerWorkedHour) + ' per hour worked (billable or not) after tax and costs.']);

    if (r.shares.costs > 0.3) {
      items.push(['warn', 'Operating costs eat ' + pct(r.shares.costs) + ' of your revenue. Review recurring expenses.']);
    }

    if (state.net === 0) {
      items.push(['warn', 'Your target take-home is zero — add a goal to get a meaningful rate.']);
    }

    var icons = { ok: ['✓', 'text-emerald-600 bg-emerald-50'], warn: ['!', 'text-amber-600 bg-amber-50'], info: ['i', 'text-brand-600 bg-brand-50'] };
    $('insights').innerHTML = items.map(function (it) {
      var ic = icons[it[0]];
      return '<li class="flex gap-3 items-start"><span class="flex-none w-6 h-6 rounded-full grid place-items-center text-xs font-bold ' + ic[1] + '">' + ic[0] +
        '</span><span class="text-slate-700 pt-0.5">' + it[1] + '</span></li>';
    }).join('');
  }

  /* ---------- Copy summary ---------- */
  function copySummary() {
    if (!last) return;
    var r = last;
    var text = [
      'Freelance Rate & Profit Summary',
      '--------------------------------',
      'Target take-home: ' + money(state.net) + '/month',
      'Operating costs:  ' + money(state.costs) + '/month',
      'Tax rate: ' + state.tax + '%  |  Buffer: ' + state.buffer + '%',
      'Hours: ' + state.hours + '/week, ' + state.util + '% billable, ' + state.weeksOff + ' weeks off',
      '',
      'Hourly rate:     ' + money(r.hourly),
      'Day rate (8h):   ' + money(r.daily),
      'Monthly revenue: ' + money(r.monthlyRevenue),
      'Annual revenue:  ' + money(r.annualRevenue),
      '',
      'Project (' + state.projHours + 'h, +' + state.contingency + '% buffer): ' + money(r.projectPrice)
    ].join('\n');

    var done = function () {
      var m = $('copyMsg');
      m.classList.remove('opacity-0');
      setTimeout(function () { m.classList.add('opacity-0'); }, 1800);
    };

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else { fallback(); }

    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { /* ignore */ }
      document.body.removeChild(ta);
    }
  }

  /* ---------- Init ---------- */
  syncInputsFromState();
  bind();
  render();
})();
