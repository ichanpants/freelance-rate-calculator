/**
 * Freelance Rate & Profit Calculator - pure calculation logic.
 *
 * Model:
 *   Net target (take-home) + profit buffer  -> N'
 *   Revenue needed per month = N' / (1 - tax) + operating costs
 *   (tax is applied on revenue minus deductible operating costs)
 *   Hourly rate = annual revenue / billable hours per year
 */
(function (root) {
  'use strict';

  function num(v, fallback) {
    var n = Number(v);
    return isFinite(n) ? n : (fallback || 0);
  }

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  /**
   * @param {Object} i inputs
   * @param {number} i.net          target monthly take-home (after tax & costs)
   * @param {number} i.costs        monthly operating costs
   * @param {number} i.tax          tax rate, percent (0-60)
   * @param {number} i.buffer       profit / savings buffer on top of take-home, percent
   * @param {number} i.hours        working hours per week
   * @param {number} i.util         billable share of working hours, percent
   * @param {number} i.weeksOff     unpaid weeks off per year
   * @param {number} i.projHours    estimated hours for a project
   * @param {number} i.contingency  project risk/revision buffer, percent
   * @returns {Object|null} null when inputs cannot produce a valid rate
   */
  function calculate(i) {
    var net = Math.max(0, num(i.net));
    var costs = Math.max(0, num(i.costs));
    var tax = clamp(num(i.tax), 0, 60) / 100;
    var buffer = Math.max(0, num(i.buffer)) / 100;
    var hours = clamp(num(i.hours), 1, 100);
    var util = clamp(num(i.util), 1, 100) / 100;
    var weeksOff = clamp(num(i.weeksOff), 0, 51);
    var projHours = Math.max(0, num(i.projHours));
    var contingency = Math.max(0, num(i.contingency)) / 100;

    var workingWeeks = 52 - weeksOff;
    var billableHoursYear = hours * util * workingWeeks;
    if (billableHoursYear <= 0) return null;

    var netWithBuffer = net * (1 + buffer);
    var monthlyRevenue = netWithBuffer / (1 - tax) + costs;
    var annualRevenue = monthlyRevenue * 12;

    var annualCosts = costs * 12;
    var annualTaxable = annualRevenue - annualCosts;
    var annualTax = annualTaxable * tax;
    var annualBuffer = net * 12 * buffer;
    var annualTakeHome = net * 12;

    var hourly = annualRevenue / billableHoursYear;
    var daily = hourly * 8;

    var projectBase = hourly * projHours;
    var projectPrice = projectBase * (1 + contingency);

    // Share of every unit of revenue (sums to 1)
    var shares = annualRevenue > 0 ? {
      takeHome: annualTakeHome / annualRevenue,
      buffer: annualBuffer / annualRevenue,
      tax: annualTax / annualRevenue,
      costs: annualCosts / annualRevenue
    } : { takeHome: 0, buffer: 0, tax: 0, costs: 0 };

    return {
      workingWeeks: workingWeeks,
      billableHoursYear: billableHoursYear,
      billableHoursMonth: billableHoursYear / 12,
      billableHoursWeek: hours * util,
      monthlyRevenue: monthlyRevenue,
      annualRevenue: annualRevenue,
      weeklyRevenue: annualRevenue / workingWeeks,
      annualCosts: annualCosts,
      annualTax: annualTax,
      annualBuffer: annualBuffer,
      annualTakeHome: annualTakeHome,
      hourly: hourly,
      daily: daily,
      projectBase: projectBase,
      projectPrice: projectPrice,
      projectContingencyAmount: projectPrice - projectBase,
      projectShares: shares,
      shares: shares,
      effectiveHourlyTakeHome: annualTakeHome / billableHoursYear,
      // Take-home per hour actually worked (billable + non-billable)
      takeHomePerWorkedHour: annualTakeHome / (hours * workingWeeks)
    };
  }

  /** Hourly rate for a different hours/utilisation scenario. */
  function hourlyFor(i, hours, util) {
    var r = calculate(Object.assign({}, i, { hours: hours, util: util }));
    return r ? r.hourly : null;
  }

  var api = { calculate: calculate, hourlyFor: hourlyFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.RateCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
