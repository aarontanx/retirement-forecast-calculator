/**
 * Retirement Forecast Calculator
 * --------------------------------
 * Simple client-side projection. No dependencies.
 *
 * Key assumptions (shown in UI):
 * - Annual simulation, start-of-year withdrawal base.
 * - Contributions happen only while working (age < retirement age).
 * - Growth applied to (start balance + annual contributions).
 * - Withdrawal is taken after growth (cash first, then investment, then EPF when unlocked).
 * - EPF is locked until age 60.
 * - Debt monthly mode: fixed instalment, no interest modelling.
 * - Debt total mode: amortized using interest rate and end year.
 * - Estimates only, not financial advice.
 */

(() => {
  'use strict';

  // --------------------------------------------------
  // Defaults
  // --------------------------------------------------
  const DEFAULTS = {
    currentAge: 30,
    currentYear: new Date().getFullYear(),
    retireAge: 55,
    planUntilAge: 90,
    currentInvestment: 100000,
    currentCash: 30000,
    currentEPF: 150000,
    currentDebt: 200000,
    debtMode: 'monthly',
    monthlyInstalment: 1800,
    debtInterestRate: 4.5,
    debtEndYear: 2040,
    annualInvestmentAdd: 24000,
    annualEPFAdd: 12000,
    investmentGrowthRate: 6,
    epfGrowthRate: 5,
    cashInterestRate: 1,
    withdrawalRate: 4,
    withdrawalTiming: 'afterRetirement',
    targetSpendingMonthly: 4000,
    inflationEnabled: false,
    inflationRate: 3,
    displayMode: 'nominal'
  };

  // --------------------------------------------------
  // DOM
  // --------------------------------------------------
  const $ = (id) => document.getElementById(id);
  const inputs = {
    currentAge: $('currentAge'),
    currentYear: $('currentYear'),
    retireAge: $('retireAge'),
    retireYear: $('retireYear'),
    planUntilAge: $('planUntilAge'),
    currentInvestment: $('currentInvestment'),
    currentCash: $('currentCash'),
    currentEPF: $('currentEPF'),
    currentDebt: $('currentDebt'),
    debtMode: $('debtMode'),
    monthlyInstalment: $('monthlyInstalment'),
    debtInterestRate: $('debtInterestRate'),
    debtEndYear: $('debtEndYear'),
    annualInvestmentAdd: $('annualInvestmentAdd'),
    annualEPFAdd: $('annualEPFAdd'),
    investmentGrowthRate: $('investmentGrowthRate'),
    epfGrowthRate: $('epfGrowthRate'),
    cashInterestRate: $('cashInterestRate'),
    withdrawalRate: $('withdrawalRate'),
    withdrawalTiming: $('withdrawalTiming'),
    targetSpendingMonthly: $('targetSpendingMonthly'),
    inflationRate: $('inflationRate')
  };

  const ui = {
    yearsToRetireHint: $('yearsToRetireHint'),
    debtHint: $('debtHint'),
    monthlyInstalmentField: $('monthlyInstalmentField'),
    debtInterestField: $('debtInterestField'),
    inflationToggle: $('inflationToggle'),
    inflationToggleLabel: $('inflationToggleLabel'),
    inflationRateField: $('inflationRateField'),
    resetBtn: $('resetBtn'),
    toggleTableBtn: $('toggleTableBtn'),
    tableWrap: $('tableWrap'),
    forecastBody: $('forecastBody'),
    chart: $('chart'),
    chartEmpty: $('chartEmpty'),
    chartLegend: $('chartLegend'),
    // summary
    sumYearsToRetire: $('sumYearsToRetire'),
    sumRetireNote: $('sumRetireNote'),
    sumNetWorthNow: $('sumNetWorthNow'),
    sumAccessibleNow: $('sumAccessibleNow'),
    sumNetWorthRetire: $('sumNetWorthRetire'),
    sumAccessibleRetire: $('sumAccessibleRetire'),
    sumMonthlySpend: $('sumMonthlySpend'),
    sumDailySpend: $('sumDailySpend'),
    sumPrincipalMonthly: $('sumPrincipalMonthly'),
    sumPrincipalDaily: $('sumPrincipalDaily'),
    sumLastsUntil: $('sumLastsUntil'),
    sumSustainNote: $('sumSustainNote'),
    cardSustainability: $('cardSustainability'),
    // readiness
    readinessBanner: $('readinessBanner'),
    readinessIcon: $('readinessIcon'),
    readinessTitle: $('readinessTitle'),
    readinessText: $('readinessText')
  };

  let inflationEnabled = DEFAULTS.inflationEnabled;
  let displayMode = DEFAULTS.displayMode; // 'nominal' | 'real'
  let activeSeries = {
    netWorth: true,
    investment: true,
    epf: true,
    cash: true,
    debt: true
  };

  // --------------------------------------------------
  // Utilities
  // --------------------------------------------------
  function num(el) {
    const v = parseFloat(el.value);
    return Number.isFinite(v) ? v : 0;
  }
  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }
  function fmtRM(value) {
    const abs = Math.abs(value);
    const sign = value < 0 ? '-' : '';
    return sign + 'RM ' + abs.toLocaleString('en-MY', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    });
  }
  function fmtRMShort(value) {
    const abs = Math.abs(value);
    const sign = value < 0 ? '-' : '';
    if (abs >= 1000000) {
      const m = abs / 1000000;
      return sign + 'RM ' + (m >= 10 ? m.toFixed(1) : m.toFixed(2)) + 'M';
    }
    if (abs >= 1000) {
      const k = abs / 1000;
      return sign + 'RM ' + (k >= 100 ? k.toFixed(0) : k.toFixed(1)) + 'k';
    }
    return sign + 'RM ' + abs.toFixed(0);
  }
  function fmtNum(value) {
    return Number(value).toLocaleString('en-MY', { maximumFractionDigits: 0 });
  }
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // --------------------------------------------------
  // Read state
  // --------------------------------------------------
  function readState() {
    const currentAge = clamp(Math.round(num(inputs.currentAge)), 18, 90);
    const currentYear = clamp(Math.round(num(inputs.currentYear)), 1900, 2200);
    const retireAge = clamp(Math.round(num(inputs.retireAge)), currentAge, 100);
    const planUntilAge = clamp(Math.round(num(inputs.planUntilAge)), retireAge, 120);
    const debtMode = inputs.debtMode.value === 'total' ? 'total' : 'monthly';
    return {
      currentAge,
      currentYear,
      retireAge,
      retireYear: currentYear + (retireAge - currentAge),
      planUntilAge,
      currentInvestment: Math.max(0, num(inputs.currentInvestment)),
      currentCash: Math.max(0, num(inputs.currentCash)),
      currentEPF: Math.max(0, num(inputs.currentEPF)),
      currentDebt: Math.max(0, num(inputs.currentDebt)),
      debtMode,
      monthlyInstalment: Math.max(0, num(inputs.monthlyInstalment)),
      debtInterestRate: clamp(num(inputs.debtInterestRate), 0, 100) / 100,
      debtEndYear: Math.round(num(inputs.debtEndYear)),
      annualInvestmentAdd: Math.max(0, num(inputs.annualInvestmentAdd)),
      annualEPFAdd: Math.max(0, num(inputs.annualEPFAdd)),
      investmentGrowthRate: num(inputs.investmentGrowthRate) / 100,
      epfGrowthRate: num(inputs.epfGrowthRate) / 100,
      cashInterestRate: num(inputs.cashInterestRate) / 100,
      withdrawalRate: clamp(num(inputs.withdrawalRate), 0, 100) / 100,
      withdrawalTiming: inputs.withdrawalTiming.value === 'everyYear' ? 'everyYear' : 'afterRetirement',
      targetSpendingMonthly: Math.max(0, num(inputs.targetSpendingMonthly)),
      inflationEnabled,
      inflationRate: clamp(num(inputs.inflationRate), 0, 100) / 100,
      displayMode
    };
  }

  // --------------------------------------------------
  // Debt helpers
  // --------------------------------------------------
  function computeAmortizedAnnualPayment(balance, annualRate, yearsRemaining) {
    if (balance <= 0 || yearsRemaining <= 0) return balance;
    if (annualRate === 0) return balance / yearsRemaining;
    const r = annualRate;
    const n = yearsRemaining;
    const payment = balance * (r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
    return payment;
  }

  function debtPaymentForYear(state, startDebt, year) {
    if (startDebt <= 0) return { payment: 0, interest: 0, endDebt: 0 };

    if (state.debtMode === 'monthly') {
      // Fixed instalment, no interest model (as confirmed).
      if (year > state.debtEndYear) {
        return { payment: 0, interest: 0, endDebt: startDebt };
      }
      const annual = state.monthlyInstalment * 12;
      const payment = Math.min(startDebt, annual);
      return { payment, interest: 0, endDebt: Math.max(0, startDebt - payment) };
    }

    // Total debt mode: amortized with interest.
    const yearsRemaining = state.debtEndYear - year + 1;
    if (yearsRemaining <= 0) {
      // Past end year: just carry balance with interest (or pay off). We'll pay off with interest.
      const interest = startDebt * state.debtInterestRate;
      return { payment: startDebt + interest, interest, endDebt: 0 };
    }
    // Recompute payment based on remaining term from current balance for stability.
    const annualPayment = computeAmortizedAnnualPayment(startDebt, state.debtInterestRate, yearsRemaining);
    const interest = startDebt * state.debtInterestRate;
    const payment = Math.min(startDebt + interest, annualPayment);
    const endDebt = Math.max(0, startDebt + interest - payment);
    return { payment, interest, endDebt };
  }

  function describeDebt(state) {
    if (state.currentDebt <= 0) return 'No debt.';
    if (state.debtMode === 'monthly') {
      const annual = state.monthlyInstalment * 12;
      const years = Math.max(0, state.debtEndYear - state.currentYear + 1);
      const total = annual * Math.max(0, state.debtEndYear - state.currentYear + 1);
      return `Monthly mode: ${fmtRM(state.monthlyInstalment)}/month (${fmtRM(annual)}/year) until ${state.debtEndYear}.`;
    }
    const yearsRemaining = Math.max(1, state.debtEndYear - state.currentYear + 1);
    const payment = computeAmortizedAnnualPayment(state.currentDebt, state.debtInterestRate, yearsRemaining);
    return `Total debt mode: estimated ${fmtRM(payment)}/year to clear by ${state.debtEndYear} at ${(state.debtInterestRate * 100).toFixed(2)}% p.a.`;
  }

  // --------------------------------------------------
  // Simulation
  // --------------------------------------------------
  function simulate(state, options) {
    const opts = Object.assign({
      retireAge: state.retireAge,
      forceTargetWithdrawal: false,
      targetAnnualSpendingNominal: null // function(yearIndex) -> amount
    }, options || {});

    const rows = [];
    let cash = state.currentCash;
    let investment = state.currentInvestment;
    let debt = state.currentDebt;
    let epf = state.currentEPF;
    let depletedAge = null;

    const totalYears = state.planUntilAge - state.currentAge;

    for (let i = 0; i <= totalYears; i++) {
      const age = state.currentAge + i;
      const year = state.currentYear + i;
      const isWorking = age < opts.retireAge;
      const isRetired = age >= opts.retireAge;
      const epfUnlocked = age >= 60;
      const phase = !isWorking ? (epfUnlocked ? 'Retired (EPF unlocked)' : 'Retired') : 'Working';
      const phaseShort = !isWorking ? (epfUnlocked ? 'Retired + EPF' : 'Retired') : 'Working';

      const startCash = cash;
      const startInv = investment;
      const startDebt = debt;
      const startEPF = epf;

      // Contributions (working only)
      const addInv = isWorking ? state.annualInvestmentAdd : 0;
      const addEPF = isWorking ? state.annualEPFAdd : 0;

      // Growth on (start + contributions)
      const cashGrowth = startCash * state.cashInterestRate;
      const invGrowth = (startInv + addInv) * state.investmentGrowthRate;
      const epfGrowth = (startEPF + addEPF) * state.epfGrowthRate;

      // Debt
      const debtInfo = debtPaymentForYear(state, startDebt, year);
      const debtPayment = debtInfo.payment;
      const debtEnd = debtInfo.endDebt;

      // Withdrawal base = start-of-year accessible pool
      let accessiblePoolStart = startInv + startCash - startDebt;
      if (epfUnlocked) accessiblePoolStart += startEPF;
      accessiblePoolStart = Math.max(0, accessiblePoolStart);

      let withdrawal = 0;
      if (opts.forceTargetWithdrawal) {
        // Used by solver: withdraw target spending during retirement
        if (isRetired) {
          const target = typeof opts.targetAnnualSpendingNominal === 'function'
            ? opts.targetAnnualSpendingNominal(i)
            : 0;
          withdrawal = target;
        } else {
          withdrawal = 0;
        }
      } else {
        const shouldWithdraw = (state.withdrawalTiming === 'everyYear') || isRetired;
        withdrawal = shouldWithdraw ? (accessiblePoolStart * state.withdrawalRate) : 0;
      }

      // Apply withdrawal: cash -> investment -> EPF (only if unlocked)
      let remainingWithdrawal = withdrawal;
      let cashWithdraw = Math.min(Math.max(0, startCash + cashGrowth), remainingWithdrawal);
      remainingWithdrawal -= cashWithdraw;
      let invWithdraw = Math.min(Math.max(0, startInv + addInv + invGrowth), remainingWithdrawal);
      remainingWithdrawal -= invWithdraw;
      let epfWithdraw = 0;
      if (epfUnlocked) {
        epfWithdraw = Math.min(Math.max(0, startEPF + addEPF + epfGrowth), remainingWithdrawal);
        remainingWithdrawal -= epfWithdraw;
      }
      const unmetWithdrawal = remainingWithdrawal; // couldn't cover

      const endCash = startCash + cashGrowth - cashWithdraw;
      const endInv = startInv + addInv + invGrowth - invWithdraw;
      const endEPF = startEPF + addEPF + epfGrowth - epfWithdraw;
      const endDebt = debtEnd;

      const netWorth = endCash + endInv + endEPF - endDebt;
      const accessibleEnd = (endCash + endInv - endDebt) + (epfUnlocked ? endEPF : 0);
      const invNetChange = invGrowth - invWithdraw;

      if (depletedAge === null && isRetired && accessibleEnd <= 0 && withdrawal > 0) {
        depletedAge = age;
      }

      rows.push({
        index: i,
        year,
        age,
        isWorking,
        isRetired,
        epfUnlocked,
        phase,
        phaseShort,
        startCash,
        startInv,
        startDebt,
        startEPF,
        addInv,
        addEPF,
        cashGrowth,
        invGrowth,
        epfGrowth,
        debtPayment,
        debtInterest: debtInfo.interest,
        withdrawal,
        cashWithdraw,
        invWithdraw,
        epfWithdraw,
        unmetWithdrawal,
        invNetChange,
        endCash,
        endInv,
        endEPF,
        endDebt,
        netWorth,
        accessibleEnd,
        accessiblePoolStart
      });

      cash = endCash;
      investment = endInv;
      debt = endDebt;
      epf = endEPF;
    }

    return { rows, depletedAge };
  }

  // --------------------------------------------------
  // Solver: how much longer to work
  // --------------------------------------------------
  function findEarliestRetirementAge(state) {
    const targetMonthly = state.targetSpendingMonthly;
    if (targetMonthly <= 0) {
      return { neededAge: state.retireAge, yearsMore: Math.max(0, state.retireAge - state.currentAge), possible: true, note: 'Set a target monthly spending to calculate this.' };
    }

    const maxAge = Math.min(state.planUntilAge - 1, 75);
    for (let candidate = state.currentAge; candidate <= maxAge; candidate++) {
      const result = simulate(state, {
        retireAge: candidate,
        forceTargetWithdrawal: true,
        targetAnnualSpendingNominal: (yearIndex) => {
          const baseAnnual = targetMonthly * 12;
          if (state.inflationEnabled) {
            return baseAnnual * Math.pow(1 + state.inflationRate, yearIndex);
          }
          return baseAnnual;
        }
      });

      // Sustainable if no unmet withdrawal after retirement starts
      const retirementRows = result.rows.filter(r => r.age >= candidate);
      const fails = retirementRows.some(r => r.unmetWithdrawal > 1); // tolerance
      const endsPositive = retirementRows.length > 0 && retirementRows[retirementRows.length - 1].accessibleEnd >= -1;

      if (!fails && endsPositive) {
        return {
          neededAge: candidate,
          yearsMore: Math.max(0, candidate - state.currentAge),
          possible: true,
          note: null
        };
      }
    }

    return {
      neededAge: null,
      yearsMore: null,
      possible: false,
      note: `Target spending (${fmtRM(targetMonthly)}/month) is not sustainable by age ${maxAge} under these assumptions.`
    };
  }

  // --------------------------------------------------
  // Display helpers
  // --------------------------------------------------
  function displayValue(nominal, yearIndex, state) {
    if (state.displayMode === 'real' && state.inflationEnabled) {
      const df = Math.pow(1 + state.inflationRate, yearIndex);
      return nominal / df;
    }
    return nominal;
  }

  function displayLabel(state) {
    return (state.displayMode === 'real' && state.inflationEnabled) ? "today's RM" : 'nominal';
  }

  // --------------------------------------------------
  // Render: summary
  // --------------------------------------------------
  function renderSummary(state, sim, solver) {
    const rows = sim.rows;
    const retireRow = rows.find(r => r.age === state.retireAge) || rows[rows.length - 1];
    const nowRow = rows[0];
    const lastRow = rows[rows.length - 1];
    const retireIndex = retireRow ? retireRow.index : 0;

    const yearsToRetire = Math.max(0, state.retireAge - state.currentAge);
    ui.sumYearsToRetire.textContent = yearsToRetire === 0 ? 'Now' : yearsToRetire + (yearsToRetire === 1 ? ' year' : ' years');
    ui.sumRetireNote.textContent = `Retire at age ${state.retireAge} (year ${state.retireYear})`;

    const netNow = nowRow.endCash + nowRow.endInv + nowRow.endEPF - nowRow.endDebt;
    const accessibleNow = (nowRow.endCash + nowRow.endInv - nowRow.endDebt) + (state.currentAge >= 60 ? nowRow.endEPF : 0);
    ui.sumNetWorthNow.textContent = fmtRM(netNow);
    ui.sumAccessibleNow.textContent = `Accessible now: ${fmtRM(accessibleNow)}${state.currentAge < 60 ? ' (EPF locked until 60)' : ''}`;

    const netRetire = displayValue(retireRow.netWorth, retireIndex, state);
    const accessibleRetire = displayValue(retireRow.accessibleEnd, retireIndex, state);
    ui.sumNetWorthRetire.textContent = fmtRM(netRetire);
    ui.sumAccessibleRetire.textContent = `Accessible: ${fmtRM(accessibleRetire)} (${displayLabel(state)})`;

    // Monthly/daily spend from withdrawal rule at retirement row (or first retirement row with withdrawal)
    const spendRow = rows.find(r => r.age >= state.retireAge) || lastRow;
    const spendIndex = spendRow.index;
    const annualSpend = displayValue(spendRow.withdrawal, spendIndex, state);
    const monthlySpend = annualSpend / 12;
    const dailySpend = annualSpend / 365;
    ui.sumMonthlySpend.textContent = fmtRM(monthlySpend);
    ui.sumDailySpend.textContent = `${fmtRM(dailySpend)}/day · ${fmtRM(annualSpend)}/year (${displayLabel(state)})`;

    // Principal spread rule
    // "Principal = investment+cash-debt. Spend per year until 60. At 60 onward include EPF."
    // Use current/start situation? The summary says "how much can you spend..." - makes sense to show based on current principal.
    // But also useful at retirement. We'll show based on current principal (now) as the main "simple" metric.
    const nowAge = state.currentAge;
    const principalNow = (state.currentInvestment + state.currentCash - state.currentDebt) + (nowAge >= 60 ? state.currentEPF : 0);
    let denomYears;
    let denomLabel;
    if (nowAge < 60) {
      denomYears = Math.max(1, 60 - nowAge);
      denomLabel = `until age 60 (${denomYears} yrs)`;
    } else {
      denomYears = Math.max(1, state.planUntilAge - nowAge);
      denomLabel = `until age ${state.planUntilAge} (${denomYears} yrs)`;
    }
    const principalAnnual = principalNow / denomYears;
    ui.sumPrincipalMonthly.textContent = fmtRM(principalAnnual / 12);
    ui.sumPrincipalDaily.textContent = `${fmtRM(principalAnnual / 365)}/day · ${fmtRM(principalAnnual)}/year, ${denomLabel} (no growth)`;

    // Money lasts until
    const depletionRow = rows.find(r => r.isRetired && r.accessibleEnd <= 0 && r.withdrawal > 0);
    if (!depletionRow) {
      ui.sumLastsUntil.textContent = `Age ${state.planUntilAge}+`;
      ui.sumLastsUntil.className = 'card-value good';
      ui.sumSustainNote.textContent = `Accessible funds remain above zero through age ${state.planUntilAge} under this projection.`;
    } else {
      ui.sumLastsUntil.textContent = `Age ${depletionRow.age}`;
      ui.sumLastsUntil.className = 'card-value bad';
      ui.sumSustainNote.textContent = `Accessible funds deplete around ${depletionRow.year} (age ${depletionRow.age}).`;
    }

    // Readiness / how much longer to work
    renderReadiness(state, solver, retireRow, spendRow);
  }

  function iconSvg(kind) {
    const icons = {
      good: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><path d="m8.5 12 2.5 2.5 4.5-5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3 21 19H3L12 3Z" stroke-linejoin="round"/><path d="M12 9v4" stroke-linecap="round"/><circle cx="12" cy="15.5" r=".8" fill="currentColor" stroke="none"/></svg>',
      bad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><path d="m9 9 6 6M15 9l-6 6" stroke-linecap="round"/></svg>',
      info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><path d="M12 10.5v5" stroke-linecap="round"/><circle cx="12" cy="7.8" r=".8" fill="currentColor" stroke="none"/></svg>'
    };
    return icons[kind] || icons.info;
  }

  function renderReadiness(state, solver, retireRow, spendRow) {
    const banner = ui.readinessBanner;
    banner.className = 'readiness';
    const target = state.targetSpendingMonthly;

    if (target <= 0) {
      banner.classList.add('is-warn');
      ui.readinessIcon.innerHTML = iconSvg('info');
      ui.readinessTitle.textContent = 'Add a target spending amount';
      ui.readinessText.textContent = 'Set a target monthly spending to estimate how much longer you need to work and whether your plan is on track.';
      return;
    }

    if (!solver.possible) {
      banner.classList.add('is-bad');
      ui.readinessIcon.innerHTML = iconSvg('bad');
      ui.readinessTitle.textContent = 'Target not reachable within the planned horizon';
      ui.readinessText.textContent = solver.note + ' Try increasing contributions, lowering target spending, delaying retirement, or adjusting growth assumptions.';
      return;
    }

    const neededAge = solver.neededAge;
    const yearsMore = solver.yearsMore;
    const plannedAge = state.retireAge;
    const targetAnnual = target * 12;

    // Also compare withdrawal-rule monthly spend at retirement to target
    const retireMonthly = (spendRow.withdrawal / 12);
    const retireMonthlyDisplay = displayValue(retireMonthly, spendRow.index, state);
    const targetDisplay = target; // treated as today's RM when inflation on (per confirmation)

    if (neededAge <= plannedAge) {
      banner.classList.add('is-good');
      ui.readinessIcon.innerHTML = iconSvg('good');
      const earlier = plannedAge - neededAge;
      if (earlier > 0) {
        ui.readinessTitle.textContent = `On track — you could retire about ${earlier} year${earlier === 1 ? '' : 's'} earlier`;
        ui.readinessText.textContent = `Based on a target of ${fmtRM(target)}/month (${state.inflationEnabled ? "today's RM, inflation-adjusted" : 'nominal'}), your funds could sustain spending until age ${state.planUntilAge} if you retire around age ${neededAge} (year ${state.currentYear + (neededAge - state.currentAge)}). Your current plan is age ${plannedAge}. At age ${plannedAge}, your ${state.withdrawalRate * 100}% withdrawal rule gives about ${fmtRM(retireMonthlyDisplay)}/month (${displayLabel(state)}).`;
      } else {
        ui.readinessTitle.textContent = `On track for retirement at age ${plannedAge}`;
        ui.readinessText.textContent = `Based on a target of ${fmtRM(target)}/month (${state.inflationEnabled ? "today's RM, inflation-adjusted" : 'nominal'}), your projected funds can sustain that spending until age ${state.planUntilAge}. At retirement, your ${state.withdrawalRate * 100}% withdrawal rule gives about ${fmtRM(retireMonthlyDisplay)}/month (${displayLabel(state)}).`;
      }
    } else {
      const extra = neededAge - plannedAge;
      banner.classList.add('is-warn');
      ui.readinessIcon.innerHTML = iconSvg('warn');
      ui.readinessTitle.textContent = `You may need about ${extra} more year${extra === 1 ? '' : 's'} of work`;
      ui.readinessText.textContent = `To support ${fmtRM(target)}/month (${state.inflationEnabled ? "today's RM, inflation-adjusted" : 'nominal'}) until age ${state.planUntilAge}, the earliest projected retirement age is about ${neededAge} (year ${state.currentYear + (neededAge - state.currentAge)}). That's ${yearsMore} year${yearsMore === 1 ? '' : 's'} from now. Your current plan is age ${plannedAge} — consider increasing contributions, reducing spending, or adjusting returns.`;
    }
  }

  // --------------------------------------------------
  // Render: table
  // --------------------------------------------------
  function renderTable(state, sim) {
    const rows = sim.rows;
    const tbody = ui.forecastBody;
    const frag = document.createDocumentFragment();

    rows.forEach((r) => {
      const tr = document.createElement('tr');
      if (r.age === state.retireAge) tr.classList.add('row-retire');
      if (r.age === 60 && state.currentAge < 60) tr.classList.add('row-epf');
      if (r.isRetired && r.accessibleEnd <= 0 && r.withdrawal > 0) tr.classList.add('row-depleted');

      const d = (v) => displayValue(v, r.index, state);

      const phaseClass = r.isWorking ? 'working' : (r.epfUnlocked ? 'epf' : 'retired');
      const phaseLabel = r.isWorking ? 'Working' : (r.epfUnlocked ? 'Retired (60+)' : 'Retired');

      const netChange = d(r.invNetChange);
      const netChangeClass = netChange >= 0 ? 'pos' : 'neg';
      const dailySpend = d(r.withdrawal) / 365;

      tr.innerHTML = `
        <td>${r.year}</td>
        <td>${r.age}</td>
        <td><span class="phase-pill ${phaseClass}">${escapeHtml(phaseLabel)}</span></td>
        <td class="num">${fmtNum(Math.round(d(r.endCash)))}</td>
        <td class="num">${fmtNum(Math.round(d(r.endInv)))}</td>
        <td class="num">${fmtNum(Math.round(d(r.invGrowth)))}</td>
        <td class="num">${r.withdrawal > 0 ? fmtNum(Math.round(d(r.withdrawal))) : '—'}</td>
        <td class="num ${netChangeClass}">${fmtNum(Math.round(netChange))}</td>
        <td class="num ${r.endDebt > 0 ? 'neg' : ''}">${fmtNum(Math.round(d(r.endDebt)))}</td>
        <td class="num">${fmtNum(Math.round(d(r.endEPF)))}${r.epfUnlocked ? '' : ' <span style="color:#a0a8a6;font-size:10px">(locked)</span>'}</td>
        <td class="num">${fmtNum(Math.round(d(r.epfGrowth)))}</td>
        <td class="num">${fmtNum(Math.round(d(r.netWorth)))}</td>
        <td class="num">${r.withdrawal > 0 ? fmtNum(Math.round(dailySpend)) : '—'}</td>
      `;
      frag.appendChild(tr);
    });

    tbody.innerHTML = '';
    tbody.appendChild(frag);
  }

  // --------------------------------------------------
  // Render: chart (simple SVG)
  // --------------------------------------------------
  function renderChart(state, sim) {
    const rows = sim.rows;
    const svg = ui.chart;
    const W = 960;
    const H = 360;
    const margin = { top: 18, right: 24, bottom: 36, left: 72 };
    const iw = W - margin.left - margin.right;
    const ih = H - margin.top - margin.bottom;

    if (!rows.length) {
      svg.innerHTML = '';
      ui.chartEmpty.classList.remove('hidden');
      return;
    }
    ui.chartEmpty.classList.add('hidden');

    // Build series
    const seriesDefs = [
      { key: 'netWorth', color: '#1f7a6a', width: 2.5, dash: '', get: (r) => displayValue(r.netWorth, r.index, state) },
      { key: 'investment', color: '#4a84c4', width: 1.8, dash: '', get: (r) => displayValue(r.endInv, r.index, state) },
      { key: 'epf', color: '#d39a2a', width: 1.8, dash: '', get: (r) => displayValue(r.endEPF, r.index, state) },
      { key: 'cash', color: '#7a9a6a', width: 1.6, dash: '5 4', get: (r) => displayValue(r.endCash, r.index, state) },
      { key: 'debt', color: '#d06a6a', width: 1.6, dash: '5 4', get: (r) => displayValue(r.endDebt, r.index, state) }
    ];

    const visible = seriesDefs.filter(s => activeSeries[s.key]);
    const allValues = [];
    visible.forEach(s => rows.forEach(r => allValues.push(s.get(r))));
    if (allValues.length === 0) {
      // if nothing selected, show axes only
      allValues.push(0, 1);
    }
    let yMin = Math.min(0, ...allValues);
    let yMax = Math.max(1, ...allValues);
    // Pad
    const pad = (yMax - yMin) * 0.12 || 1;
    yMin = Math.floor((yMin - pad) / 1000) * 1000;
    yMax = Math.ceil((yMax + pad) / 1000) * 1000;
    if (yMax === yMin) yMax = yMin + 1;

    const xMin = rows[0].age;
    const xMax = rows[rows.length - 1].age;
    const xSpan = Math.max(1, xMax - xMin);

    function x(age) {
      return margin.left + ((age - xMin) / xSpan) * iw;
    }
    function y(val) {
      return margin.top + ih - ((val - yMin) / (yMax - yMin)) * ih;
    }

    // Y ticks
    const tickCount = 5;
    const yTicks = [];
    for (let i = 0; i <= tickCount; i++) {
      yTicks.push(yMin + (i / tickCount) * (yMax - yMin));
    }

    // X ticks
    const xTicks = [];
    const step = xSpan <= 12 ? 1 : xSpan <= 25 ? 2 : xSpan <= 40 ? 5 : 10;
    for (let a = Math.ceil(xMin / step) * step; a <= xMax; a += step) {
      xTicks.push(a);
    }
    if (!xTicks.includes(xMin)) xTicks.unshift(xMin);
    if (!xTicks.includes(xMax)) xTicks.push(xMax);

    let out = '';
    out += `<rect x="0" y="0" width="${W}" height="${H}" fill="transparent"/>`;

    // Grid
    yTicks.forEach(t => {
      const yy = y(t);
      out += `<line x1="${margin.left}" y1="${yy.toFixed(1)}" x2="${W - margin.right}" y2="${yy.toFixed(1)}" stroke="#e8eeec" stroke-width="1"/>`;
      out += `<text x="${(margin.left - 10).toFixed(1)}" y="${(yy + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#7a8789" font-family="DM Sans, sans-serif">${escapeHtml(fmtRMShort(t))}</text>`;
    });

    // X labels
    xTicks.forEach(a => {
      const xx = x(a);
      out += `<line x1="${xx.toFixed(1)}" y1="${margin.top}" x2="${xx.toFixed(1)}" y2="${(margin.top + ih).toFixed(1)}" stroke="#f0f4f3" stroke-width="1"/>`;
      out += `<text x="${xx.toFixed(1)}" y="${(H - 8).toFixed(1)}" text-anchor="middle" font-size="11" fill="#7a8789" font-family="DM Sans, sans-serif">${a}</text>`;
    });

    // Zero line
    if (yMin < 0 && yMax > 0) {
      const y0 = y(0);
      out += `<line x1="${margin.left}" y1="${y0.toFixed(1)}" x2="${W - margin.right}" y2="${y0.toFixed(1)}" stroke="#cfdad7" stroke-width="1"/>`;
    }

    // Retirement marker
    const retireAge = state.retireAge;
    if (retireAge >= xMin && retireAge <= xMax) {
      const xr = x(retireAge);
      out += `<line x1="${xr.toFixed(1)}" y1="${margin.top}" x2="${xr.toFixed(1)}" y2="${(margin.top + ih).toFixed(1)}" stroke="#b9cdc8" stroke-width="1" stroke-dasharray="5 4"/>`;
      out += `<text x="${(xr + 6).toFixed(1)}" y="${(margin.top + 12).toFixed(1)}" font-size="10" fill="#6a8a83" font-family="DM Sans, sans-serif">Retire ${retireAge}</text>`;
    }

    // EPF unlock marker
    if (60 >= xMin && 60 <= xMax && state.currentAge < 60) {
      const xe = x(60);
      out += `<line x1="${xe.toFixed(1)}" y1="${margin.top}" x2="${xe.toFixed(1)}" y2="${(margin.top + ih).toFixed(1)}" stroke="#ead9a8" stroke-width="1" stroke-dasharray="4 4"/>`;
      out += `<text x="${(xe + 6).toFixed(1)}" y="${(margin.top + 24).toFixed(1)}" font-size="10" fill="#a68a3a" font-family="DM Sans, sans-serif">EPF 60</text>`;
    }

    // Series lines
    visible.forEach(s => {
      const pts = rows.map(r => {
        const val = s.get(r);
        return `${x(r.age).toFixed(1)},${y(val).toFixed(1)}`;
      }).join(' ');
      out += `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="${s.width}" stroke-linecap="round" stroke-linejoin="round" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}/>`;
    });

    // Area under net worth (subtle)
    if (activeSeries.netWorth) {
      const s = seriesDefs.find(d => d.key === 'netWorth');
      const pts = rows.map(r => `${x(r.age).toFixed(1)},${y(s.get(r)).toFixed(1)}`);
      const baseY = y(Math.max(yMin, 0));
      const area = `M ${pts[0]} L ${pts.slice(1).join(' L ')} L ${x(rows[rows.length-1].age).toFixed(1)},${baseY.toFixed(1)} L ${x(rows[0].age).toFixed(1)},${baseY.toFixed(1)} Z`;
      out += `<path d="${area}" fill="#1f7a6a" fill-opacity="0.06"/>`;
    }

    // End dots
    visible.forEach(s => {
      const last = rows[rows.length - 1];
      const val = s.get(last);
      out += `<circle cx="${x(last.age).toFixed(1)}" cy="${y(val).toFixed(1)}" r="2.8" fill="${s.color}"/>`;
    });

    svg.innerHTML = out;
  }

  // --------------------------------------------------
  // Wiring
  // --------------------------------------------------
  function syncRetireYearFromAge() {
    const age = Math.round(num(inputs.currentAge));
    const curYear = Math.round(num(inputs.currentYear));
    const retireAge = Math.round(num(inputs.retireAge));
    inputs.retireYear.value = curYear + (retireAge - age);
  }

  function syncRetireAgeFromYear() {
    const age = Math.round(num(inputs.currentAge));
    const curYear = Math.round(num(inputs.currentYear));
    const retireYear = Math.round(num(inputs.retireYear));
    inputs.retireAge.value = age + (retireYear - curYear);
  }

  function syncDebtFields() {
    const mode = inputs.debtMode.value;
    ui.monthlyInstalmentField.classList.toggle('hidden', mode !== 'monthly');
    ui.debtInterestField.classList.toggle('hidden', mode !== 'total');
  }

  function syncInflationUI() {
    ui.inflationToggle.setAttribute('aria-checked', String(inflationEnabled));
    ui.inflationToggleLabel.textContent = inflationEnabled ? 'On' : 'Off';
    ui.inflationRateField.style.opacity = inflationEnabled ? '1' : '0.55';
    inputs.inflationRate.disabled = false; // keep editable, just visual hint
  }

  function updateHints(state) {
    const years = Math.max(0, state.retireAge - state.currentAge);
    ui.yearsToRetireHint.textContent = years === 0
      ? 'You are at retirement age now.'
      : `${years} year${years === 1 ? '' : 's'} until retirement (age ${state.retireAge} in ${state.retireYear}).`;
    ui.debtHint.textContent = describeDebt(state);
  }

  function recalc() {
    // Clamp/sync basics
    const curAge = clamp(Math.round(num(inputs.currentAge)), 18, 90);
    const retAge = clamp(Math.round(num(inputs.retireAge)), curAge, 100);
    inputs.retireAge.value = retAge;
    const planUntil = clamp(Math.round(num(inputs.planUntilAge)), retAge, 120);
    inputs.planUntilAge.value = planUntil;
    // keep retire year in sync
    inputs.retireYear.value = Math.round(num(inputs.currentYear)) + (retAge - curAge);

    const state = readState();
    updateHints(state);

    const sim = simulate(state);
    const solver = findEarliestRetirementAge(state);

    renderSummary(state, sim, solver);
    renderChart(state, sim);
    renderTable(state, sim);
  }

  function bindEvents() {
    // Inputs that trigger recalc
    const allInputs = Object.values(inputs);
    allInputs.forEach((el) => {
      el.addEventListener('input', (e) => {
        if (e.target === inputs.currentAge || e.target === inputs.currentYear) {
          syncRetireYearFromAge();
        } else if (e.target === inputs.retireAge) {
          syncRetireYearFromAge();
        } else if (e.target === inputs.retireYear) {
          syncRetireAgeFromYear();
        }
        if (e.target === inputs.debtMode) {
          syncDebtFields();
        }
        recalc();
      });
      el.addEventListener('change', () => {
        // normalize on change
        if (inputs.currentAge.value) inputs.currentAge.value = clamp(Math.round(num(inputs.currentAge)), 18, 90);
        recalc();
      });
    });

    // Inflation toggle
    ui.inflationToggle.addEventListener('click', () => {
      inflationEnabled = !inflationEnabled;
      if (!inflationEnabled) {
        displayMode = 'nominal';
        document.querySelectorAll('.segmented-btn[data-display]').forEach(b => {
          const active = b.dataset.display === displayMode;
          b.classList.toggle('active', active);
          b.setAttribute('aria-checked', String(active));
        });
      }
      syncInflationUI();
      recalc();
    });
    ui.inflationToggle.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        inflationEnabled = !inflationEnabled;
        if (!inflationEnabled) {
          displayMode = 'nominal';
          document.querySelectorAll('.segmented-btn[data-display]').forEach(b => {
            const active = b.dataset.display === displayMode;
            b.classList.toggle('active', active);
            b.setAttribute('aria-checked', String(active));
          });
        }
        syncInflationUI();
        recalc();
      }
    });

    // Display mode
    document.querySelectorAll('.segmented-btn[data-display]').forEach((btn) => {
      btn.addEventListener('click', () => {
        displayMode = btn.dataset.display;
        if (displayMode === 'real' && !inflationEnabled) {
          inflationEnabled = true;
          syncInflationUI();
        }
        document.querySelectorAll('.segmented-btn[data-display]').forEach(b => {
          const active = b.dataset.display === displayMode;
          b.classList.toggle('active', active);
          b.setAttribute('aria-checked', String(active));
        });
        recalc();
      });
    });

    // Chart legend
    ui.chartLegend.querySelectorAll('.legend-item[data-series]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.series;
        activeSeries[key] = !activeSeries[key];
        btn.classList.toggle('active', activeSeries[key]);
        const state = readState();
        const sim = simulate(state);
        renderChart(state, sim);
      });
    });

    // Table toggle
    ui.toggleTableBtn.addEventListener('click', () => {
      const expanded = ui.toggleTableBtn.getAttribute('aria-expanded') === 'true';
      ui.toggleTableBtn.setAttribute('aria-expanded', String(!expanded));
      ui.toggleTableBtn.textContent = expanded ? 'Show table' : 'Collapse';
      ui.tableWrap.classList.toggle('hidden', expanded);
    });

    // Reset
    ui.resetBtn.addEventListener('click', () => {
      Object.keys(DEFAULTS).forEach((key) => {
        if (key === 'inflationEnabled') {
          inflationEnabled = DEFAULTS.inflationEnabled;
          return;
        }
        if (key === 'displayMode') {
          displayMode = DEFAULTS.displayMode;
          return;
        }
        if (inputs[key]) {
          inputs[key].value = DEFAULTS[key];
        }
      });
      syncDebtFields();
      syncInflationUI();
      // reset display mode buttons
      document.querySelectorAll('.segmented-btn[data-display]').forEach(b => {
        const active = b.dataset.display === displayMode;
        b.classList.toggle('active', active);
        b.setAttribute('aria-checked', String(active));
      });
      // reset legend
      Object.keys(activeSeries).forEach(k => { activeSeries[k] = true; });
      ui.chartLegend.querySelectorAll('.legend-item[data-series]').forEach(btn => {
        btn.classList.toggle('active', true);
      });
      syncRetireYearFromAge();
      recalc();
    });

    // Window resize (chart is responsive via SVG viewBox but keep it crisp)
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const state = readState();
        const sim = simulate(state);
        renderChart(state, sim);
      }, 100);
    });
  }

  function init() {
    // Set defaults
    Object.keys(DEFAULTS).forEach((key) => {
      if (key === 'inflationEnabled' || key === 'displayMode') return;
      if (inputs[key] && (inputs[key].value === '' || inputs[key].value === null)) {
        inputs[key].value = DEFAULTS[key];
      }
    });
    // Ensure current year is current
    inputs.currentYear.value = DEFAULTS.currentYear;

    syncDebtFields();
    syncInflationUI();
    syncRetireYearFromAge();
    bindEvents();
    recalc();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
