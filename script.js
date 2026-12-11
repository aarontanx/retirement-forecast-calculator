/**
 * Retirement Forecast Calculator
 * --------------------------------
 * Simple client-side projection. No dependencies.
 *
 * Key assumptions (shown in UI):
 * - Annual simulation, start-of-year withdrawal base.
 * - Contributions happen only while working (age < retirement age).
 * - Growth applied to (start balance + annual contributions).
 * - Withdrawal is taken after growth: portfolio first, then EPF only when unlocked.
 * - EPF is locked until age 55.
 * - Debt payments while working are covered by income/cashflow, not by the
 *   portfolio/EPF. After retirement, debt payments are funded from the withdrawal.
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
    currentAge: 34,
    currentYear: new Date().getFullYear(),
    retireAge: 55,
    planUntilAge: 90,
    currentPortfolio: 1000000,
    currentEPF: 750000,
    annualPortfolioAdd: 120000,
    annualEPFAdd: 60000,
    portfolioGrowthRate: 5,
    epfGrowthRate: 5,
    contributionStart: 'nextYear',
    growthStart: 'nextYear',
    withdrawalRate: 4,
    withdrawalTiming: 'afterRetirement',
    targetSpendingMonthly: 4000,
    inflationEnabled: false,
    inflationRate: 3,
    capEnabled: false,
    capTrigger: 'either',
    capStartAge: 60,
    capMonthlyAmount: 7000,
    capAmountMode: 'nominal',
    displayMode: 'nominal',
    debts: [
      { name: 'Home loan', mode: 'monthly', balance: 200000, monthlyInstalment: 1800, interestRate: 4.5, endYear: 2035 },
      { name: 'Car loan', mode: 'monthly', balance: 140000, monthlyInstalment: 1800, interestRate: 3.5, endYear: 2035 }
    ]
  };

  // EPF is locked until this age, then it joins the accessible pool.
  const EPF_UNLOCK_AGE = 55;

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
    currentPortfolio: $('currentPortfolio'),
    currentEPF: $('currentEPF'),
    annualPortfolioAdd: $('annualPortfolioAdd'),
    annualEPFAdd: $('annualEPFAdd'),
    portfolioGrowthRate: $('portfolioGrowthRate'),
    epfGrowthRate: $('epfGrowthRate'),
    contributionStart: $('contributionStart'),
    growthStart: $('growthStart'),
    withdrawalRate: $('withdrawalRate'),
    withdrawalTiming: $('withdrawalTiming'),
    targetSpendingMonthly: $('targetSpendingMonthly'),
    inflationRate: $('inflationRate'),
    capTrigger: $('capTrigger'),
    capStartAge: $('capStartAge'),
    capMonthlyAmount: $('capMonthlyAmount'),
    capAmountMode: $('capAmountMode')
  };

  const ui = {
    yearsToRetireHint: $('yearsToRetireHint'),
    debtHint: $('debtHint'),
    debtsList: $('debtsList'),
    addDebtBtn: $('addDebtBtn'),
    headerInflationWrap: $('headerInflationWrap'),
    capToggle: $('capToggle'),
    capToggleLabel: $('capToggleLabel'),
    capFields: $('capFields'),
    capStartAgeField: $('capStartAgeField'),
    resetBtn: $('resetBtn'),
    themeToggle: $('themeToggle'),
    toggleTableBtn: $('toggleTableBtn'),
    toggleEpfGroupBtn: $('toggleEpfGroupBtn'),
    togglePortfolioGroupBtn: $('togglePortfolioGroupBtn'),
    tableWrap: $('tableWrap'),
    forecastTable: $('forecastTable'),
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
  let capEnabled = DEFAULTS.capEnabled;
  let displayMode = DEFAULTS.displayMode; // 'nominal' | 'real'
  let epfGrouped = false;
  let portfolioGrouped = false;
  let activeSeries = {
    netWorth: true,
    portfolio: true,
    epf: true,
    debt: true
  };
  let debtIdCounter = 1;
  let debts = [];
  let lastChartMeta = null;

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
  // Debts
  // --------------------------------------------------
  function makeDefaultDebts() {
    const year = new Date().getFullYear();
    return [
      { id: debtIdCounter++, name: 'Home loan', mode: 'monthly', balance: 200000, monthlyInstalment: 1800, interestRate: 4.5, endYear: Math.max(year + 1, 2035) },
      { id: debtIdCounter++, name: 'Car loan', mode: 'monthly', balance: 140000, monthlyInstalment: 1800, interestRate: 3.5, endYear: Math.max(year + 1, 2035) }
    ];
  }

  function createDebt(overrides) {
    return Object.assign({
      id: debtIdCounter++,
      name: 'New debt',
      mode: 'monthly',
      balance: 0,
      monthlyInstalment: 0,
      interestRate: 4.0,
      endYear: new Date().getFullYear() + 5
    }, overrides || {});
  }

  function totalDebtAmount(list) {
    return (list || debts).reduce((sum, d) => sum + Math.max(0, Number(d.balance) || 0), 0);
  }

  function renderDebts() {
    if (!debts.length) {
      ui.debtsList.innerHTML = '<div class="debts-empty">No debts added. Click “+ Add debt” to include a loan or instalment.</div>';
      return;
    }

    ui.debtsList.innerHTML = debts.map((d, idx) => {
      const monthlySelected = d.mode === 'monthly' ? 'selected' : '';
      const totalSelected = d.mode === 'total' ? 'selected' : '';
      const showMonthly = d.mode === 'monthly';
      return `
        <div class="debt-card" data-debt-id="${d.id}">
          <div class="debt-card-head">
            <p class="debt-card-title"><span class="debt-card-index">${idx + 1}</span> <span>${escapeHtml(d.name || 'Debt ' + (idx + 1))}</span></p>
            <button type="button" class="btn-remove" data-remove-debt="${d.id}" aria-label="Remove debt ${idx + 1}">Remove</button>
          </div>
          <div class="field-grid">
            <label class="field">
              <span>Name</span>
              <input type="text" data-debt-field="name" data-debt-id="${d.id}" value="${escapeHtml(d.name || '')}" placeholder="e.g. Home loan">
            </label>
            <label class="field">
              <span>Debt type</span>
              <select data-debt-field="mode" data-debt-id="${d.id}">
                <option value="monthly" ${monthlySelected}>Monthly instalment</option>
                <option value="total" ${totalSelected}>Total debt (amortized)</option>
              </select>
            </label>
            <label class="field">
              <span>Current balance <small>(RM)</small></span>
              <input type="number" min="0" step="1000" data-debt-field="balance" data-debt-id="${d.id}" value="${Number(d.balance) || 0}">
            </label>
            <label class="field">
              <span>End year</span>
              <input type="number" min="2020" max="2150" step="1" data-debt-field="endYear" data-debt-id="${d.id}" value="${Number(d.endYear) || new Date().getFullYear()}">
            </label>
            <label class="field ${showMonthly ? '' : 'hidden'}" data-monthly-wrap="${d.id}">
              <span>Monthly instalment <small>(RM)</small></span>
              <input type="number" min="0" step="100" data-debt-field="monthlyInstalment" data-debt-id="${d.id}" value="${Number(d.monthlyInstalment) || 0}">
            </label>
            <label class="field ${showMonthly ? 'hidden' : ''}" data-interest-wrap="${d.id}">
              <span>Interest rate <small>(% p.a.)</small></span>
              <input type="number" min="0" max="30" step="0.1" data-debt-field="interestRate" data-debt-id="${d.id}" value="${Number(d.interestRate) || 0}">
            </label>
          </div>
        </div>
      `;
    }).join('');
  }

  function readDebtFromElement(id) {
    const d = debts.find(x => x.id === id);
    if (!d) return;
    const card = ui.debtsList.querySelector(`[data-debt-id="${id}"]`);
    if (!card) return;
    const get = (field) => card.querySelector(`[data-debt-field="${field}"][data-debt-id="${id}"]`);
    const nameEl = get('name');
    const modeEl = get('mode');
    const balEl = get('balance');
    const endEl = get('endYear');
    const instEl = get('monthlyInstalment');
    const rateEl = get('interestRate');
    d.name = nameEl ? nameEl.value.trim() : d.name;
    d.mode = modeEl && modeEl.value === 'total' ? 'total' : 'monthly';
    d.balance = balEl ? Math.max(0, parseFloat(balEl.value) || 0) : d.balance;
    d.endYear = endEl ? Math.round(parseFloat(endEl.value) || d.endYear) : d.endYear;
    d.monthlyInstalment = instEl ? Math.max(0, parseFloat(instEl.value) || 0) : d.monthlyInstalment;
    d.interestRate = rateEl ? Math.max(0, parseFloat(rateEl.value) || 0) : d.interestRate;
  }

  function syncDebtCardVisibility(id) {
    const d = debts.find(x => x.id === id);
    if (!d) return;
    const monthlyWrap = ui.debtsList.querySelector(`[data-monthly-wrap="${id}"]`);
    const interestWrap = ui.debtsList.querySelector(`[data-interest-wrap="${id}"]`);
    if (monthlyWrap) monthlyWrap.classList.toggle('hidden', d.mode !== 'monthly');
    if (interestWrap) interestWrap.classList.toggle('hidden', d.mode !== 'total');
    // Update title
    const card = ui.debtsList.querySelector(`.debt-card[data-debt-id="${id}"]`);
    if (card) {
      const titleSpan = card.querySelector('.debt-card-title span:last-child');
      if (titleSpan) titleSpan.textContent = d.name || 'Debt';
    }
  }

  // --------------------------------------------------
  // Read state
  // --------------------------------------------------
  function readState() {
    const currentAge = clamp(Math.round(num(inputs.currentAge)), 18, 90);
    const currentYear = clamp(Math.round(num(inputs.currentYear)), 1900, 2200);
    const retireAge = clamp(Math.round(num(inputs.retireAge)), currentAge, 100);
    const planUntilAge = clamp(Math.round(num(inputs.planUntilAge)), retireAge, 120);
    // Refresh debts from DOM
    debts.forEach(d => readDebtFromElement(d.id));
    const debtsSnapshot = debts.map(d => ({
      id: d.id,
      name: d.name || 'Debt',
      mode: d.mode === 'total' ? 'total' : 'monthly',
      balance: Math.max(0, Number(d.balance) || 0),
      monthlyInstalment: Math.max(0, Number(d.monthlyInstalment) || 0),
      interestRate: clamp(Number(d.interestRate) || 0, 0, 100) / 100,
      endYear: Math.round(Number(d.endYear) || currentYear)
    }));
    return {
      currentAge,
      currentYear,
      retireAge,
      retireYear: currentYear + (retireAge - currentAge),
      planUntilAge,
      currentPortfolio: Math.max(0, num(inputs.currentPortfolio)),
      currentEPF: Math.max(0, num(inputs.currentEPF)),
      debts: debtsSnapshot,
      currentDebt: debtsSnapshot.reduce((s, d) => s + d.balance, 0),
      annualPortfolioAdd: Math.max(0, num(inputs.annualPortfolioAdd)),
      annualEPFAdd: Math.max(0, num(inputs.annualEPFAdd)),
      portfolioGrowthRate: num(inputs.portfolioGrowthRate) / 100,
      epfGrowthRate: num(inputs.epfGrowthRate) / 100,
      contributionStart: inputs.contributionStart && inputs.contributionStart.value === 'nextYear' ? 'nextYear' : 'currentAge',
      growthStart: inputs.growthStart && inputs.growthStart.value === 'nextYear' ? 'nextYear' : 'currentAge',
      withdrawalRate: clamp(num(inputs.withdrawalRate), 0, 100) / 100,
      withdrawalTiming: inputs.withdrawalTiming.value === 'everyYear' ? 'everyYear' : 'afterRetirement',
      targetSpendingMonthly: Math.max(0, num(inputs.targetSpendingMonthly)),
      inflationEnabled,
      inflationRate: clamp(num(inputs.inflationRate), 0, 100) / 100,
      capEnabled,
      capTrigger: (inputs.capTrigger && ['amount','either'].includes(inputs.capTrigger.value)) ? inputs.capTrigger.value : 'age',
      capStartAge: Math.round(num(inputs.capStartAge)),
      capMonthlyAmount: Math.max(0, num(inputs.capMonthlyAmount)),
      capAmountMode: inputs.capAmountMode && inputs.capAmountMode.value === 'real' ? 'real' : 'nominal',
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

  function debtPaymentForYearSingle(debt, startDebt, year) {
    if (startDebt <= 0) return { payment: 0, interest: 0, endDebt: 0 };

    if (debt.mode === 'monthly') {
      // Fixed instalment, no interest model.
      // Continue paying until balance is cleared (end year is a planning target, not a hard stop).
      const annual = debt.monthlyInstalment * 12;
      if (annual <= 0) {
        return { payment: 0, interest: 0, endDebt: startDebt };
      }
      const payment = Math.min(startDebt, annual);
      return { payment, interest: 0, endDebt: Math.max(0, startDebt - payment) };
    }

    // Total debt mode: amortized with interest.
    const yearsRemaining = debt.endYear - year + 1;
    if (yearsRemaining <= 0) {
      const interest = startDebt * debt.interestRate;
      return { payment: startDebt + interest, interest, endDebt: 0 };
    }
    const annualPayment = computeAmortizedAnnualPayment(startDebt, debt.interestRate, yearsRemaining);
    const interest = startDebt * debt.interestRate;
    const payment = Math.min(startDebt + interest, annualPayment);
    const endDebt = Math.max(0, startDebt + interest - payment);
    return { payment, interest, endDebt };
  }

  function describeDebt(state) {
    if (!state.debts.length || state.currentDebt <= 0) return 'No debt.';
    const parts = state.debts.filter(d => d.balance > 0).map(d => {
      const name = d.name || 'Debt';
      if (d.mode === 'monthly') {
        const annual = d.monthlyInstalment * 12;
        if (annual <= 0) return `${name}: no monthly payment set`;
        const payoffYear = state.currentYear + Math.ceil(d.balance / annual) - 1;
        return `${name}: ${fmtRM(d.monthlyInstalment)}/month (clears ~${payoffYear})`;
      }
      const yearsRemaining = Math.max(1, d.endYear - state.currentYear + 1);
      const payment = computeAmortizedAnnualPayment(d.balance, d.interestRate, yearsRemaining);
      return `${name}: ~${fmtRM(payment)}/year at ${(d.interestRate * 100).toFixed(2)}% until ${d.endYear}`;
    });
    return parts.join(' · ');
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
    let portfolio = state.currentPortfolio;
    let epf = state.currentEPF;
    let debtBalances = (state.debts && state.debts.length ? state.debts : []).map(d => Math.max(0, Number(d.balance) || 0));
    let depletedAge = null;

    const totalYears = state.planUntilAge - state.currentAge;

    for (let i = 0; i <= totalYears; i++) {
      const age = state.currentAge + i;
      const year = state.currentYear + i;
      const isStartYear = false;
      const isWorking = age < opts.retireAge;
      const isRetired = age >= opts.retireAge;
      const epfUnlocked = age >= EPF_UNLOCK_AGE;
      const phase = !isWorking ? (epfUnlocked ? 'Retired (EPF unlocked)' : 'Retired') : 'Working';
      const phaseShort = !isWorking ? (epfUnlocked ? 'Retired + EPF' : 'Retired') : 'Working';

      const startPortfolio = portfolio;
      const startEPF = epf;
      const startDebt = debtBalances.reduce((s, b) => s + b, 0);

      // Contributions (working only)
      const isFirstYear = i === 0;
      const contributionApplies = state.contributionStart === 'currentAge' || !isFirstYear;
      const addPortfolio = (!isStartYear && isWorking && contributionApplies) ? state.annualPortfolioAdd : 0;
      const addEPF = (!isStartYear && isWorking && contributionApplies) ? state.annualEPFAdd : 0;

      // Growth on (start + contributions)
      const growthApplies = state.growthStart === 'currentAge' || !isFirstYear;
      const portfolioGrowth = growthApplies ? (startPortfolio + addPortfolio) * state.portfolioGrowthRate : 0;
      const epfGrowth = growthApplies ? (startEPF + addEPF) * state.epfGrowthRate : 0;

      // Debt (per debt, supports different end years) - no payment on starting snapshot row
      let debtPayment = 0;
      let debtInterest = 0;
      const nextDebtBalances = debtBalances.map((bal, idx) => {
        const debtDef = state.debts[idx] || { mode: 'monthly', monthlyInstalment: 0, interestRate: 0, endYear: year - 1 };
        if (isStartYear) return bal;
        const info = debtPaymentForYearSingle(debtDef, bal, year);
        debtPayment += info.payment;
        debtInterest += info.interest;
        return info.endDebt;
      });
      const debtEnd = nextDebtBalances.reduce((s, b) => s + b, 0);

      // Withdrawal base = start-of-year accessible pool
      let accessiblePoolStart = startPortfolio - startDebt;
      if (epfUnlocked) accessiblePoolStart += startEPF;
      accessiblePoolStart = Math.max(0, accessiblePoolStart);

      let withdrawal = 0;
      // Spending need from the accessible pool for this age:
      // portfolio only before 55; portfolio + EPF from 55 onward.
      // Stored even in years with no withdrawal so "available/month"
      // can be based on the accessible pool at any age.
      let spendingNeedAnnual = 0;
      if (!isStartYear) {
        if (opts.forceTargetWithdrawal) {
          // Used by solver: withdraw target spending during retirement
          if (isRetired) {
            const target = typeof opts.targetAnnualSpendingNominal === 'function'
              ? opts.targetAnnualSpendingNominal(i)
              : 0;
            withdrawal = target;
            spendingNeedAnnual = target;
          } else {
            withdrawal = 0;
          }
        } else {
          const shouldWithdraw = (state.withdrawalTiming === 'everyYear') || isRetired;
          const minMonthlySpend = Math.max(4000, state.targetSpendingMonthly || 0);
          const minAnnualSpend = minMonthlySpend * 12;
          const pctWithdrawal = accessiblePoolStart * state.withdrawalRate;
          let spendingNeed = Math.max(minAnnualSpend, pctWithdrawal);
          // Optional cap: limit monthly spending based on trigger.
          if (state.capEnabled) {
            let capAnnual = Math.max(0, state.capMonthlyAmount) * 12;
            if (state.capAmountMode === 'real') {
              capAnnual = capAnnual * Math.pow(1 + state.inflationRate, i);
            }
            const byAge = age >= state.capStartAge;
            const byAmount = spendingNeed > capAnnual;
            const triggered = state.capTrigger === 'amount' ? byAmount
              : state.capTrigger === 'either' ? (byAge || byAmount)
              : byAge;
            if (triggered) {
              spendingNeed = Math.min(spendingNeed, capAnnual);
            }
          }
          // Required debt payment must also be funded from portfolio/investment when withdrawing.
          const debtNeed = shouldWithdraw ? debtPayment : 0;
          withdrawal = shouldWithdraw ? (spendingNeed + debtNeed) : 0;
          spendingNeedAnnual = spendingNeed;
        }
      }

      // Apply withdrawal: portfolio first, then EPF only after unlock
      let remainingWithdrawal = withdrawal;
      const availPortfolio = Math.max(0, startPortfolio + addPortfolio + portfolioGrowth);
      const availEPF = epfUnlocked ? Math.max(0, startEPF + addEPF + epfGrowth) : 0;

      let portfolioWithdraw = Math.min(availPortfolio, remainingWithdrawal);
      remainingWithdrawal -= portfolioWithdraw;
      let epfWithdraw = 0;
      if (epfUnlocked && remainingWithdrawal > 0) {
        epfWithdraw = Math.min(availEPF, remainingWithdrawal);
        remainingWithdrawal -= epfWithdraw;
      }
      const unmetWithdrawal = Math.max(0, remainingWithdrawal);

      let endPortfolio = startPortfolio + addPortfolio + portfolioGrowth - portfolioWithdraw;
      let endEPF = startEPF + addEPF + epfGrowth - epfWithdraw;

      // Debt funding:
      // - While working, debt payments are covered by income/cashflow and are
      //   NOT deducted from portfolio/EPF (matches the UI assumptions).
      // - In retirement, the withdrawal above already includes the debt payment
      //   (main projection), so any remaining shortfall (e.g. solver target
      //   withdrawals, which exclude debt) is taken from portfolio, then EPF
      //   only when unlocked (age >= 55).
      let debtPaidFromWithdrawal = 0;
      let debtShortfallFromPortfolio = 0;
      let debtShortfallFromEPF = 0;
      let unmetDebtPayment = 0;
      if (!isStartYear && !isWorking) {
        debtPaidFromWithdrawal = Math.min(withdrawal, debtPayment);
        const debtAlreadyCovered = debtPaidFromWithdrawal;
        let debtShortfall = Math.max(0, debtPayment - debtAlreadyCovered);
        if (debtShortfall > 0) {
          debtShortfallFromPortfolio = Math.min(Math.max(0, endPortfolio), debtShortfall);
          endPortfolio -= debtShortfallFromPortfolio;
          debtShortfall -= debtShortfallFromPortfolio;
        }
        if (debtShortfall > 0 && epfUnlocked) {
          debtShortfallFromEPF = Math.min(Math.max(0, endEPF), debtShortfall);
          endEPF -= debtShortfallFromEPF;
          debtShortfall -= debtShortfallFromEPF;
        }
        unmetDebtPayment = Math.max(0, debtShortfall);
      } else {
        debtPaidFromWithdrawal = 0;
      }

      const endDebt = debtEnd;

      const netWorth = endPortfolio + endEPF - endDebt;
      const accessibleEnd = (endPortfolio - endDebt) + (epfUnlocked ? endEPF : 0);
      const portfolioNetChange = portfolioGrowth - portfolioWithdraw;

      if (depletedAge === null && isRetired && accessibleEnd <= 0 && withdrawal > 0) {
        depletedAge = age;
      }

      rows.push({
        index: i,
        year,
        age,
        isStartYear,
        isWorking,
        isRetired,
        epfUnlocked,
        phase,
        phaseShort,
        startPortfolio,
        startDebt,
        startEPF,
        addPortfolio,
        addEPF,
        portfolioGrowth,
        epfGrowth,
        debtPayment,
        debtInterest,
        withdrawal,
        portfolioWithdraw,
        epfWithdraw,
        unmetWithdrawal,
        debtPaidFromWithdrawal,
        debtShortfallFromPortfolio,
        debtShortfallFromEPF,
        unmetDebtPayment,
        portfolioNetChange,
        endPortfolio,
        endEPF,
        endDebt,
        netWorth,
        accessibleEnd,
        accessiblePoolStart,
        spendingNeed: spendingNeedAnnual,
        // Based on the amount actually funded this year (portfolioWithdraw +
        // epfWithdraw; EPF portion is 0 before 55), not the intended withdrawal.
        availableAfterDebt: (portfolioWithdraw + epfWithdraw) > 0 ? Math.max(0, (portfolioWithdraw + epfWithdraw) - debtPayment) : 0
      });

      portfolio = endPortfolio;
      epf = endEPF;
      debtBalances = nextDebtBalances;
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

      // Sustainable if no unmet withdrawal (or unmet debt payment) after retirement starts
      const retirementRows = result.rows.filter(r => r.age >= candidate);
      const fails = retirementRows.some(r => r.unmetWithdrawal > 1 || r.unmetDebtPayment > 1); // tolerance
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

    // "Today" means the starting balances you entered, before any projection year runs.
    const netNow = state.currentPortfolio + state.currentEPF - state.currentDebt;
    const accessibleNow = (state.currentPortfolio - state.currentDebt) + (state.currentAge >= EPF_UNLOCK_AGE ? state.currentEPF : 0);
    ui.sumNetWorthNow.textContent = fmtRM(netNow);
    ui.sumAccessibleNow.textContent = `Accessible now: ${fmtRM(accessibleNow)}${state.currentAge < EPF_UNLOCK_AGE ? ` (EPF locked until ${EPF_UNLOCK_AGE})` : ''}`;

    const netRetire = displayValue(retireRow.netWorth, retireIndex, state);
    const accessibleRetire = displayValue(retireRow.accessibleEnd, retireIndex, state);
    ui.sumNetWorthRetire.textContent = fmtRM(netRetire);
    ui.sumAccessibleRetire.textContent = `Accessible: ${fmtRM(accessibleRetire)} (${displayLabel(state)})`;

    // Monthly spending (after debt) at key points
    const firstSpendRow = rows.find(r => r.withdrawal > 0) || rows.find(r => r.age >= state.retireAge) || lastRow;
    const unlockRow = rows.find(r => r.age === EPF_UNLOCK_AGE) || rows.find(r => r.age >= EPF_UNLOCK_AGE) || null;
    const endSpendRow = rows[rows.length - 1];

    function spendAfterDebt(row) {
      if (!row) return null;
      // Available after debt is based on the accessible pool for that age:
      // portfolio only before 55, portfolio + EPF from 55 onward (via withdrawal).
      // Use the amount actually funded this year, so depleted years don't overstate.
      const funded = (row.portfolioWithdraw || 0) + (row.epfWithdraw || 0);
      const rawAnnual = funded > 0 ? Math.max(0, funded - row.debtPayment) : 0;
      const annual = displayValue(rawAnnual, row.index, state);
      return { annual, monthly: annual / 12, daily: annual / 365, row };
    }

    const sFirst = spendAfterDebt(firstSpendRow);
    const sUnlock = spendAfterDebt(unlockRow);
    const sEnd = spendAfterDebt(endSpendRow);

    // Main value: show first retirement/start spending
    ui.sumMonthlySpend.textContent = sFirst ? fmtRM(sFirst.monthly) : '—';

    const parts = [];
    if (sFirst) parts.push(`At ${firstSpendRow.age} (${firstSpendRow.year}): ${fmtRM(sFirst.monthly)}/mo`);
    if (sUnlock && ((unlockRow.portfolioWithdraw || 0) + (unlockRow.epfWithdraw || 0)) > 0 && (!sFirst || unlockRow.age !== firstSpendRow.age)) parts.push(`At 55 (${unlockRow.year}): ${fmtRM(sUnlock.monthly)}/mo`);
    if (sEnd && (!sUnlock || endSpendRow.age !== unlockRow.age) && (!sFirst || endSpendRow.age !== firstSpendRow.age)) parts.push(`At ${endSpendRow.age} (${endSpendRow.year}): ${fmtRM(sEnd.monthly)}/mo`);

    // Commentary
    let comment = '';
    if (sFirst && sUnlock && ((unlockRow.portfolioWithdraw || 0) + (unlockRow.epfWithdraw || 0)) > 0 && unlockRow.age > firstSpendRow.age) {
      const diff = sUnlock.monthly - sFirst.monthly;
      if (Math.abs(diff) < 100) comment = 'Spending stays fairly steady around age 55.';
      else if (diff > 0) comment = 'Spending rises at 55 when EPF becomes available.';
      else comment = 'Spending drops by age 55; check debt/withdrawal pressure.';
    } else if (sFirst && sEnd) {
      const diff = sEnd.monthly - sFirst.monthly;
      if (Math.abs(diff) < 100) comment = 'Spending is relatively stable over the plan.';
      else if (diff > 0) comment = 'Spending increases later in the projection.';
      else comment = 'Spending decreases later; portfolio may be under pressure.';
    }

    const noteLines = [];
    if (sFirst) noteLines.push(`${fmtRM(sFirst.daily)}/day after debt (${displayLabel(state)})`);
    if (parts.length > 1) noteLines.push(parts.join('<br>'));
    if (comment) noteLines.push(`<span class="note-muted">${escapeHtml(comment)}</span>`);
    ui.sumDailySpend.innerHTML = noteLines.join('<br>');

    // Principal spread rule
    // "Principal = portfolio - debt. Spend per year until EPF unlock age. From unlock age onward include EPF."
    const nowAge = state.currentAge;
    const principalNow = (state.currentPortfolio - state.currentDebt) + (nowAge >= EPF_UNLOCK_AGE ? state.currentEPF : 0);
    let denomYears;
    let denomLabel;
    if (nowAge < EPF_UNLOCK_AGE) {
      denomYears = Math.max(1, EPF_UNLOCK_AGE - nowAge);
      denomLabel = `until age ${EPF_UNLOCK_AGE} (${denomYears} yrs)`;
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
    renderReadiness(state, solver, retireRow, firstSpendRow);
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

    // Also compare withdrawal-rule monthly spend at retirement to target.
    // Use the funded amount after debt payments (not the gross intended withdrawal).
    const fundedAtRetire = (spendRow.portfolioWithdraw || 0) + (spendRow.epfWithdraw || 0);
    const retireMonthly = Math.max(0, fundedAtRetire - spendRow.debtPayment) / 12;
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

    const rm = (v) => fmtRM(Math.round(v));
    const rmn = (v) => fmtNum(Math.round(v));
    const tipAttrs = (title, text, formula) => ` data-calc-title="${escapeHtml(title)}" data-calc-text="${escapeHtml(text)}" data-calc-formula="${escapeHtml(formula)}"`;
    const realNote = (yearIndex) => (state.displayMode === 'real' && state.inflationEnabled)
      ? `\nDisplayed as today's RM: nominal ÷ (1 + ${(state.inflationRate * 100).toFixed(2)}%)^${yearIndex}`
      : '';

    rows.forEach((r) => {
      const tr = document.createElement('tr');
      if (r.age === state.retireAge) tr.classList.add('row-retire');
      if (r.age === EPF_UNLOCK_AGE && state.currentAge < EPF_UNLOCK_AGE) tr.classList.add('row-epf');
      if (r.isRetired && r.accessibleEnd <= 0 && r.withdrawal > 0) tr.classList.add('row-depleted');

      const d = (v) => displayValue(v, r.index, state);
      const phaseClass = r.isStartYear ? 'start' : (r.isWorking ? 'working' : (r.epfUnlocked ? 'epf' : 'retired'));
      const phaseLabel = r.isStartYear ? 'S' : (r.isWorking ? 'W' : (r.epfUnlocked ? 'R55+' : 'R'));

      const combinedEnd = r.endPortfolio + r.endEPF;
      const combinedReturn = r.portfolioGrowth + r.epfGrowth;
      const netChange = combinedReturn - r.withdrawal;
      const netChangeClass = netChange >= 0 ? 'pos' : 'neg';
      const fundedWithdrawal = (r.portfolioWithdraw || 0) + (r.epfWithdraw || 0);
      const availableAfterDebt = fundedWithdrawal > 0 ? Math.max(0, fundedWithdrawal - r.debtPayment) : 0;
      const availableAfterDebtClass = availableAfterDebt >= 0 ? 'pos' : 'neg';

      const phaseTip = tipAttrs(
        `Phase (age ${r.age})`,
        r.isStartYear ? 'Starting snapshot: no contributions, growth, debt payment, or withdrawal applied this row.' : (r.isWorking ? 'Working year: contributions are added and growth is applied.' : (r.epfUnlocked ? 'Retired year and EPF is unlocked (age 55+).' : 'Retired year: EPF is still locked until age 55.')),
        r.isStartYear ? `Starting point at age ${r.age} (${r.year})\nNo growth/contribution/withdrawal/debt payment applied.` : `Age ${r.age} ${r.isWorking ? '<' : '>='} retirement age ${state.retireAge}\nEPF unlocked: ${r.epfUnlocked ? 'yes (age >= 55)' : 'no (age < 55)'}`
      );
      const yearTip = tipAttrs('Year', `Projection year for age ${r.age}.`, `Year = ${state.currentYear} + (${r.age} − ${state.currentAge}) = ${r.year}`);
      const ageTip = tipAttrs('Age', `Your age in this row.`, `Age = ${state.currentAge} + ${r.index} = ${r.age}`);

      const contribSkipped = (state.contributionStart === 'nextYear' && r.index === 0);
      const epfContribTip = tipAttrs(
        'EPF contribution',
        (r.isWorking && contribSkipped) ? 'Contribution skipped for the first row because contributions are set to start at current age + 1.' : (r.isWorking ? 'Annual EPF addition for a working year.' : 'No contribution because this is a retired year.'),
        (r.isWorking && contribSkipped) ? `Skipped for first row (contributions start at current age + 1)${realNote(r.index)}` : (r.isWorking ? `Contribution = ${rm(state.annualEPFAdd)}${realNote(r.index)}` : `Contribution = RM 0 (retired)${realNote(r.index)}`)
      );
      const epfGrowthTip = tipAttrs(
        'EPF growth',
        (state.growthStart === 'nextYear' && r.index === 0)
          ? 'Growth skipped for the first row because growth is set to start at current age + 1.'
          : 'Growth applied to start EPF plus this year’s contribution.',
        (state.growthStart === 'nextYear' && r.index === 0)
          ? `Skipped for first row (growth starts at current age + 1)${realNote(r.index)}`
          : `(${rm(r.startEPF)} + ${rm(r.addEPF)}) × ${(state.epfGrowthRate * 100).toFixed(2)}% = ${rm(r.epfGrowth)}${realNote(r.index)}`
      );
      const epfEndTip = tipAttrs(
        'EPF (end)',
        r.epfUnlocked ? 'End EPF after contribution, growth, withdrawal, and any debt-payment shortfall (if unlocked).' : 'End EPF after contribution and growth. EPF is locked (no withdrawal) before age 55.',
        `${rm(r.startEPF)} + ${rm(r.addEPF)} + ${rm(r.epfGrowth)} − ${rm(r.epfWithdraw)} (withdrawal)${r.epfUnlocked ? ` − ${rm(r.debtShortfallFromEPF)} (debt shortfall)` : ''} = ${rm(r.endEPF)}${realNote(r.index)}`
      );
      const portContribTip = tipAttrs(
        'Portfolio contribution',
        (r.isWorking && (state.contributionStart === 'nextYear' && r.index === 0)) ? 'Contribution skipped for the first row because contributions are set to start at current age + 1.' : (r.isWorking ? 'Annual portfolio addition for a working year.' : 'No contribution because this is a retired year.'),
        (r.isWorking && (state.contributionStart === 'nextYear' && r.index === 0)) ? `Skipped for first row (contributions start at current age + 1)${realNote(r.index)}` : (r.isWorking ? `Contribution = ${rm(state.annualPortfolioAdd)}${realNote(r.index)}` : `Contribution = RM 0 (retired)${realNote(r.index)}`)
      );
      const portGrowthTip = tipAttrs(
        'Portfolio growth',
        (state.growthStart === 'nextYear' && r.index === 0)
          ? 'Growth skipped for the first row because growth is set to start at current age + 1.'
          : 'Growth applied to start portfolio plus this year’s contribution.',
        (state.growthStart === 'nextYear' && r.index === 0)
          ? `Skipped for first row (growth starts at current age + 1)${realNote(r.index)}`
          : `(${rm(r.startPortfolio)} + ${rm(r.addPortfolio)}) × ${(state.portfolioGrowthRate * 100).toFixed(2)}% = ${rm(r.portfolioGrowth)}${realNote(r.index)}`
      );
      const portEndTip = tipAttrs(
        'Portfolio (end)',
        r.isWorking || r.isStartYear
          ? 'End portfolio after contribution, growth, and withdrawal. (During working years, debt payments are assumed covered by income/cashflow.)'
          : 'End portfolio after contribution, growth, withdrawal, and any debt-payment shortfall deducted from principal.',
        (r.isWorking || r.isStartYear)
          ? `${rm(r.startPortfolio)} + ${rm(r.addPortfolio)} + ${rm(r.portfolioGrowth)} − ${rm(r.portfolioWithdraw)} = ${rm(r.endPortfolio)}${realNote(r.index)}`
          : `${rm(r.startPortfolio)} + ${rm(r.addPortfolio)} + ${rm(r.portfolioGrowth)} − ${rm(r.portfolioWithdraw)} (withdrawal) − ${rm(r.debtShortfallFromPortfolio)} (debt shortfall) = ${rm(r.endPortfolio)}${realNote(r.index)}`
      );
      const combinedEndTip = tipAttrs(
        'Combined P+EPF (end)',
        'Portfolio end plus EPF end.',
        `${rm(r.endPortfolio)} + ${rm(r.endEPF)} = ${rm(combinedEnd)}${realNote(r.index)}`
      );
      const combinedReturnTip = tipAttrs(
        'Combined return',
        'Portfolio growth plus EPF growth.',
        `${rm(r.portfolioGrowth)} + ${rm(r.epfGrowth)} = ${rm(combinedReturn)}${realNote(r.index)}`
      );
      const withdrawalBase = r.startPortfolio + (r.epfUnlocked ? r.startEPF : 0);
      const withdrawalPct = withdrawalBase > 0 ? (r.withdrawal / withdrawalBase) * 100 : 0;
      const minMonthlySpend = Math.max(4000, state.targetSpendingMonthly || 0);
      const minAnnualSpend = minMonthlySpend * 12;
      const pctWithdrawal = r.accessiblePoolStart * state.withdrawalRate;
      let spendingNeed = Math.max(minAnnualSpend, pctWithdrawal);
      let capNote = '';
      if (state.capEnabled) {
        let capAnnual = Math.max(0, state.capMonthlyAmount) * 12;
        const capModeLabel = state.capAmountMode === 'real' ? "today's RM (inflation-adjusted)" : 'nominal';
        if (state.capAmountMode === 'real') {
          capAnnual = capAnnual * Math.pow(1 + state.inflationRate, r.index);
        }
        const byAge = r.age >= state.capStartAge;
        const byAmount = spendingNeed > capAnnual;
        const triggered = state.capTrigger === 'amount' ? byAmount
          : state.capTrigger === 'either' ? (byAge || byAmount)
          : byAge;
        const triggerLabel = state.capTrigger === 'amount'
          ? 'when available/month exceeds cap'
          : state.capTrigger === 'either'
            ? `age ${state.capStartAge} or when available/month exceeds cap`
            : `from age ${state.capStartAge}`;
        if (triggered && capAnnual < spendingNeed) {
          capNote = `\nCap applied (${triggerLabel}, ${capModeLabel}): ${rm(spendingNeed)} -> ${rm(capAnnual)}`;
          spendingNeed = capAnnual;
        } else if (triggered) {
          capNote = `\nCap triggered (${triggerLabel}, ${capModeLabel}) but not binding (${rm(capAnnual)}/yr >= ${rm(spendingNeed)}/yr)`;
        } else {
          capNote = `\nCap enabled but not triggered (${triggerLabel}, ${capModeLabel})`;
        }
      }
      const withdrawalTip = tipAttrs(
        'Withdrawal',
        r.withdrawal > 0 ? 'Withdrawal taken from portfolio (and EPF after unlock age) to cover spending + required debt.' : 'No withdrawal this year (timing/rule resulted in RM 0).',
        `Accessible pool (start) = ${r.epfUnlocked ? `${rm(r.startPortfolio)} + ${rm(r.startEPF)} − ${rm(r.startDebt)}` : `${rm(r.startPortfolio)} − ${rm(r.startDebt)}`} = ${rm(r.accessiblePoolStart)}\nSpending need = max(min RM 4,000/mo, target RM ${fmtNum(minMonthlySpend)}/mo, ${ (state.withdrawalRate*100).toFixed(2) }% of pool) = ${rm(Math.max(minAnnualSpend, pctWithdrawal))}${capNote}\nDebt payment included = ${rm(r.debtPayment)}\nTotal withdrawal = ${rm(spendingNeed)} + ${rm(r.debtPayment)} = ${rm(r.withdrawal)}\n% of portfolio${r.epfUnlocked ? '+EPF' : ''} base (${rm(withdrawalBase)}) = ${withdrawalPct.toFixed(2)}%\nApplied: portfolio ${rm(r.portfolioWithdraw)}${r.epfUnlocked ? `, EPF ${rm(r.epfWithdraw)}` : ', EPF locked'}${r.unmetWithdrawal > 0 ? `\nUnmet: ${rm(r.unmetWithdrawal)}` : ''}${realNote(r.index)}`
      );
      const availableAfterDebtTip = tipAttrs(
        'Available after debt',
        fundedWithdrawal > 0
          ? `Funded withdrawal minus debt payments for this year (what is left to spend after servicing debt). Withdrawal is based on ${r.epfUnlocked ? 'portfolio + EPF (age 55+)' : 'portfolio only (EPF locked until 55)'}${r.unmetWithdrawal > 0 ? ', and is capped at the amount actually funded this year' : ''}.`
          : 'No funded withdrawal this year, so nothing is available after debt. (Before retirement, available/month in the chart is based on the accessible pool: portfolio only until 55, then portfolio + EPF.)',
        fundedWithdrawal > 0
          ? `Accessible pool (start) = ${rm(r.accessiblePoolStart)} (${r.epfUnlocked ? 'portfolio + EPF − debt' : 'portfolio − debt; EPF locked'})\nFunded withdrawal = ${rm(fundedWithdrawal)} (intended ${rm(r.withdrawal)}${r.unmetWithdrawal > 0 ? `, unmet ${rm(r.unmetWithdrawal)}` : ''})\n${rm(fundedWithdrawal)} − ${rm(r.debtPayment)} = ${rm(availableAfterDebt)}\nPer month: ${rm(availableAfterDebt / 12)}${realNote(r.index)}`
          : `No funded withdrawal this year${realNote(r.index)}`
      );
      const netChangeTip = tipAttrs(
        'Net change',
        'Combined return minus withdrawal.',
        `${rm(combinedReturn)} − ${rm(r.withdrawal)} = ${rm(netChange)}${realNote(r.index)}`
      );
      const debtEndTip = tipAttrs(
        'Debt (end)',
        'Total remaining debt across all debts at end of year.',
        `Start debt: ${rm(r.startDebt)}\nDebt payment: ${rm(r.debtPayment)}${r.debtInterest > 0 ? `\nInterest: ${rm(r.debtInterest)}` : ''}\nEnd debt: ${rm(r.endDebt)}${realNote(r.index)}`
      );
      const netWorthTip = tipAttrs(
        'Net worth',
        'Portfolio plus EPF minus debt.',
        `${rm(r.endPortfolio)} + ${rm(r.endEPF)} − ${rm(r.endDebt)} = ${rm(r.netWorth)}${realNote(r.index)}`
      );
      const accessibleEndTip = tipAttrs(
        'Accessible (end)',
        r.epfUnlocked
          ? 'Spendable pool at end of year from age 55: portfolio + EPF − debt.'
          : 'Spendable pool at end of year before 55: portfolio − debt only. EPF is locked and not counted here.',
        `${rm(r.endPortfolio)} − ${rm(r.endDebt)}${r.epfUnlocked ? ` + ${rm(r.endEPF)}` : ` (EPF ${rm(r.endEPF)} locked, excluded)`} = ${rm(r.accessibleEnd)}${realNote(r.index)}`
      );
      const availableMonthTip = tipAttrs(
        'Available/month',
        fundedWithdrawal > 0
          ? `Monthly amount left after debt payments, based on ${r.epfUnlocked ? 'portfolio + EPF (age 55+)' : 'portfolio only (EPF locked until 55)'}.`
          : 'No funded withdrawal this year. (Chart hover shows a pool-based available/month at any age: portfolio only until 55, then portfolio + EPF.)',
        fundedWithdrawal > 0
          ? `Available after debt = ${rm(availableAfterDebt)}\nAvailable/month = ${rm(availableAfterDebt)} / 12 = ${rm(availableAfterDebt / 12)}${realNote(r.index)}`
          : `No funded withdrawal this year${realNote(r.index)}`
      );
      const dailySpend = d(availableAfterDebt) / 365;
      const spendDayTip = tipAttrs(
        'Spend / day',
        'Daily equivalent of what is left after debt payments (available after debt).',
        fundedWithdrawal > 0 ? `${rm(availableAfterDebt)} ÷ 365 = ${rm(d(availableAfterDebt) / 365)}${realNote(r.index)}` : `No funded withdrawal this year${realNote(r.index)}`
      );

      const prev = rows[r.index - 1];
      function trendArrow(curr, prevVal) {
        if (!prev) return '';
        if (curr > prevVal + 0.5) return ' <span class="trend-up" title="Up from previous year">▲</span>';
        if (curr < prevVal - 0.5) return ' <span class="trend-down" title="Down from previous year">▼</span>';
        return ' <span class="trend-flat" title="No change">●</span>';
      }
      const portfolioTrend = trendArrow(r.endPortfolio, prev ? prev.endPortfolio : 0);
      const combinedTrend = trendArrow(combinedEnd, prev ? (prev.endPortfolio + prev.endEPF) : 0);
      const accessibleTrend = trendArrow(r.accessibleEnd, prev ? prev.accessibleEnd : 0);

      tr.innerHTML = `
        <td class="sticky-col sticky-col-1"${phaseTip}><span class="phase-pill ${phaseClass}">${escapeHtml(phaseLabel)}</span></td>
        <td class="sticky-col sticky-col-2"${yearTip}>${r.year}</td>
        <td class="sticky-col sticky-col-3"${ageTip}>${r.age}</td>
        <td class="num col-portfolio-end"${portEndTip}>${fmtNum(Math.round(d(r.endPortfolio)))}${portfolioTrend}</td>
        <td class="num col-epf-end"${epfEndTip}>${fmtNum(Math.round(d(r.endEPF)))}${r.epfUnlocked ? '' : ' <span class="cell-note">(locked)</span>'}</td>
        <td class="num"${combinedEndTip}><strong>${fmtNum(Math.round(d(combinedEnd)))}</strong>${combinedTrend}${r.epfUnlocked ? '' : ' <span class="cell-note">(EPF locked)</span>'}</td>
        <td class="num ${r.endDebt > 0 ? 'neg' : ''}"${debtEndTip}>${fmtNum(Math.round(d(r.endDebt)))}</td>
        <td class="num"${accessibleEndTip}><strong>${fmtNum(Math.round(d(r.accessibleEnd)))}</strong>${accessibleTrend}</td>
        <td class="num"${netWorthTip}>${fmtNum(Math.round(d(r.netWorth)))}</td>
        <td class="num col-portfolio-detail col-flows-cell"${portContribTip}>${r.addPortfolio > 0 ? fmtNum(Math.round(d(r.addPortfolio))) : '—'}</td>
        <td class="num col-epf-detail col-flows-cell"${epfContribTip}>${r.addEPF > 0 ? fmtNum(Math.round(d(r.addEPF))) : '—'}</td>
        <td class="num col-portfolio-detail col-flows-cell"${portGrowthTip}>${fmtNum(Math.round(d(r.portfolioGrowth)))}</td>
        <td class="num col-epf-detail col-flows-cell"${epfGrowthTip}>${fmtNum(Math.round(d(r.epfGrowth)))}</td>
        <td class="num col-flows-cell"${combinedReturnTip}>${fmtNum(Math.round(d(combinedReturn)))}</td>
        <td class="num group-start"${withdrawalTip}>${r.withdrawal > 0 ? `${fmtNum(Math.round(d(r.withdrawal)))} <span class="cell-note-muted">(${withdrawalPct.toFixed(1)}%)</span>` : '—'}</td>
        <td class="num ${availableAfterDebtClass}"${availableAfterDebtTip}>${fundedWithdrawal > 0 ? fmtNum(Math.round(d(availableAfterDebt))) : '—'}</td>
        <td class="num ${availableAfterDebtClass}"${availableMonthTip}>${fundedWithdrawal > 0 ? fmtNum(Math.round(d(availableAfterDebt) / 12)) : '—'}</td>
        <td class="num"${spendDayTip}>${fundedWithdrawal > 0 ? fmtNum(Math.round(dailySpend)) : '—'}</td>
        <td class="num ${netChangeClass}"${netChangeTip}>${fmtNum(Math.round(d(netChange)))}</td>
      `;
      frag.appendChild(tr);
    });

    tbody.innerHTML = '';
    tbody.appendChild(frag);
    syncTableGroupUI();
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

    // Build series (colours come from the active theme's CSS tokens)
    const colors = chartColors();
    const seriesDefs = [
      { key: 'netWorth', color: colors.netWorth, width: 2.5, dash: '', get: (r) => displayValue(r.netWorth, r.index, state) },
      { key: 'portfolio', color: colors.portfolio, width: 1.8, dash: '', get: (r) => displayValue(r.endPortfolio, r.index, state) },
      { key: 'epf', color: colors.epf, width: 1.8, dash: '', get: (r) => displayValue(r.endEPF, r.index, state) },
      { key: 'debt', color: colors.debt, width: 1.6, dash: '5 4', get: (r) => displayValue(r.endDebt, r.index, state) }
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
      out += `<line x1="${margin.left}" y1="${yy.toFixed(1)}" x2="${W - margin.right}" y2="${yy.toFixed(1)}" stroke="${colors.grid}" stroke-width="1"/>`;
      out += `<text x="${(margin.left - 10).toFixed(1)}" y="${(yy + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${colors.label}" font-family="DM Sans, sans-serif">${escapeHtml(fmtRMShort(t))}</text>`;
    });

    // X labels
    xTicks.forEach(a => {
      const xx = x(a);
      out += `<line x1="${xx.toFixed(1)}" y1="${margin.top}" x2="${xx.toFixed(1)}" y2="${(margin.top + ih).toFixed(1)}" stroke="${colors.gridV}" stroke-width="1"/>`;
      out += `<text x="${xx.toFixed(1)}" y="${(H - 8).toFixed(1)}" text-anchor="middle" font-size="11" fill="${colors.label}" font-family="DM Sans, sans-serif">${a}</text>`;
    });

    // Zero line
    if (yMin < 0 && yMax > 0) {
      const y0 = y(0);
      out += `<line x1="${margin.left}" y1="${y0.toFixed(1)}" x2="${W - margin.right}" y2="${y0.toFixed(1)}" stroke="${colors.zero}" stroke-width="1"/>`;
    }

    // Retirement marker
    const retireAge = state.retireAge;
    if (retireAge >= xMin && retireAge <= xMax) {
      const xr = x(retireAge);
      out += `<line x1="${xr.toFixed(1)}" y1="${margin.top}" x2="${xr.toFixed(1)}" y2="${(margin.top + ih).toFixed(1)}" stroke="${colors.retireLine}" stroke-width="1" stroke-dasharray="5 4"/>`;
      out += `<text x="${(xr + 6).toFixed(1)}" y="${(margin.top + 12).toFixed(1)}" font-size="10" fill="${colors.retireText}" font-family="DM Sans, sans-serif">Retire ${retireAge}</text>`;
    }

    // EPF unlock marker
    if (EPF_UNLOCK_AGE >= xMin && EPF_UNLOCK_AGE <= xMax && state.currentAge < EPF_UNLOCK_AGE) {
      const xe = x(EPF_UNLOCK_AGE);
      out += `<line x1="${xe.toFixed(1)}" y1="${margin.top}" x2="${xe.toFixed(1)}" y2="${(margin.top + ih).toFixed(1)}" stroke="${colors.epfLine}" stroke-width="1" stroke-dasharray="4 4"/>`;
      out += `<text x="${(xe + 6).toFixed(1)}" y="${(margin.top + 24).toFixed(1)}" font-size="10" fill="${colors.epfText}" font-family="DM Sans, sans-serif">EPF ${EPF_UNLOCK_AGE}</text>`;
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
      out += `<path d="${area}" fill="${colors.netWorth}" fill-opacity="0.06"/>`;
    }

    // End dots
    visible.forEach(s => {
      const last = rows[rows.length - 1];
      const val = s.get(last);
      out += `<circle cx="${x(last.age).toFixed(1)}" cy="${y(val).toFixed(1)}" r="2.8" fill="${s.color}"/>`;
    });

    // Hover layer
    out += `<g id="chartHover" style="display:none">
      <line id="chartHoverLine" x1="0" y1="${margin.top}" x2="0" y2="${margin.top + ih}" stroke="${colors.hoverLine}" stroke-width="1" stroke-dasharray="4 4"/>
      <g id="chartHoverDots"></g>
    </g>`;

    svg.innerHTML = out;

    lastChartMeta = {
      rows,
      state,
      xMin,
      xMax,
      margin,
      iw,
      ih,
      W,
      H,
      yMin,
      yMax,
      seriesDefs,
      visibleKeys: visible.map(s => s.key)
    };
  }

  // --------------------------------------------------
  // Tooltips (formulas / how it's calculated)
  // --------------------------------------------------
  const TOOLTIPS = {
    currentAge: { title: 'Current age', text: 'Used as the starting point for the projection.', formula: 'Years simulated = Plan until age − Current age' },
    currentYear: { title: 'Current year', text: 'Starting calendar year for the table.', formula: 'Year = Current year + (Age − Current age)' },
    retireAge: { title: 'Retirement age', text: 'Age when you stop working. Contributions stop at this age.', formula: 'Years to retirement = Retirement age − Current age' },
    retireYear: { title: 'Stop working year', text: 'Synced with retirement age.', formula: 'Retirement year = Current year + (Retirement age − Current age)' },
    planUntilAge: { title: 'Plan until age', text: 'How far the projection runs (life-expectancy planning horizon).', formula: 'Projection end = Plan until age' },
    currentPortfolio: { title: 'Current portfolio', text: 'Cash + investments you can spend from (your accessible portfolio). EPF is separate.', formula: 'Before 55: Accessible pool = Portfolio − Debt\nFrom 55: Accessible pool = Portfolio + EPF − Debt' },
    currentEPF: { title: 'Current EPF', text: 'EPF balance is tracked separately. It is locked until age 55, then combined into the accessible pool.', formula: 'Before 55: locked (shown only)\nFrom 55: added to combined pool for withdrawal/spending' },
    annualPortfolioAdd: { title: 'Annual addition to portfolio', text: 'Amount added to your portfolio each year while working.', formula: 'Added only when Age < Retirement age' },
    annualEPFAdd: { title: 'Annual addition to EPF', text: 'EPF contribution added each year while working.', formula: 'Added only when Age < Retirement age' },
    portfolioGrowthRate: { title: 'Portfolio growth rate', text: 'Annual return applied to the portfolio.', formula: 'Portfolio growth = (Start portfolio + Annual addition) × Growth rate' },
    epfGrowthRate: { title: 'EPF growth rate', text: 'Annual dividend/return applied to EPF.', formula: 'EPF growth = (Start EPF + EPF contribution) × EPF rate' },
    contributionStart: { title: 'Contributions start at', text: 'Choose when annual portfolio/EPF contributions begin. "Current age + 1" skips contributions in the first projection row.', formula: 'Current age (year 0): contributions apply from the first row\nCurrent age + 1 (year 1): first row contributions = 0, contributions apply from next row onward' },
    growthStart: { title: 'Growth starts at', text: 'Choose when portfolio/EPF growth begins. "Current age + 1" skips growth in the first projection row.', formula: 'Current age (year 0): growth applies from the first row\nCurrent age + 1 (year 1): first row growth = 0, growth applies from next row onward' },
    withdrawalRate: { title: 'Annual withdrawal rate', text: 'Percentage taken from the start-of-year accessible pool.', formula: 'Before 55: Withdrawal = (Portfolio − Debt) × Rate\nFrom 55: Withdrawal = (Portfolio + EPF − Debt) × Rate' },
    withdrawalTiming: { title: 'Withdrawal timing', text: 'Choose whether withdrawals happen every year or only after retirement.', formula: 'After retirement only: applies when Age >= Retirement age' },
    targetSpendingMonthly: { title: 'Target spending', text: 'Used to estimate how much longer you need to work. If inflation is on, this is treated as today’s RM and increases with inflation over time.', formula: 'Target annual = Target monthly × 12\nInflation-adjusted target (nominal) = Target annual × (1 + inflation)^years' },
    inflationRate: { title: 'Inflation rate', text: 'Used to convert between nominal values and today’s RM.', formula: "Today’s RM = Nominal / (1 + Inflation rate)^Years from now" },
    capTrigger: { title: 'Cap starts when', text: 'Choose what triggers the withdrawal cap.', formula: 'Reaches selected age: cap applies from that age\nAvailable/month exceeds cap: cap applies whenever monthly spending would exceed the cap\nEither: cap applies when either condition is met' },
    capStartAge: { title: 'Cap starts at age', text: 'Age when the monthly spending cap begins to apply (used for age-based triggers).', formula: 'If age >= cap start age: spending = min(spending, capped monthly × 12)' },
    capMonthlyAmount: { title: 'Capped monthly withdrawal', text: 'Maximum monthly spending (after this cap applies). Debt payments are still added on top.', formula: 'Total withdrawal = min(calculated spending, cap) + required debt payment' },
    debt_name: { title: 'Debt name', text: 'Label for this debt (for your reference only).', formula: 'No effect on calculation' },
    debt_mode: { title: 'Debt type', text: 'How the debt is paid down.', formula: 'Monthly instalment: Balance − (Monthly instalment × 12) per year until cleared (no interest modelled)\nTotal debt (amortized): uses interest rate + end year' },
    debt_balance: { title: 'Debt balance', text: 'Current outstanding amount for this debt.', formula: 'Total debt = sum of all debt balances' },
    debt_endYear: { title: 'Debt end year', text: 'Target year to finish this debt. For total (amortized) debts the payment is spread to this year. For monthly instalment debts, payments continue until the balance clears — this year is a target, so the debt may finish earlier or later depending on the instalment.', formula: 'Monthly: clears when cumulative instalments reach the balance (~balance / monthly instalment months)\nTotal: amortized payment uses years remaining to end year' },
    debt_monthlyInstalment: { title: 'Monthly instalment', text: 'Fixed monthly payment amount.', formula: 'Annual payment = Monthly instalment × 12' },
    debt_interestRate: { title: 'Debt interest rate', text: 'Annual interest rate for amortized debt mode.', formula: 'Annual payment is recalculated from remaining balance, rate, and remaining years' },

    sum_monthlySpend: { title: 'Monthly spending (after debt)', text: 'How much you can spend per month after debt payments, at key points (start of withdrawals and age 55 onward). Available/month is based on portfolio only before 55 (EPF locked), and on portfolio + EPF from 55 onward. The amount can change because the portfolio, debt, and accessible pool change over time.', formula: 'Before 55: Accessible pool = Portfolio − Debt\nFrom 55: Accessible pool = Portfolio + EPF − Debt\nTotal withdrawal = spending need + required debt payment\nAfter-debt spending = Total withdrawal − Debt payment\nMonthly = After-debt spending / 12' },

    // Table columns
    col_year: { title: 'Year', text: 'Calendar year for this row.', formula: 'Year = Current year + (Age − Current age)' },
    col_age: { title: 'Age', text: 'Your age in this projection year.', formula: 'Age = Current age + row index' },
    col_phase: { title: 'Phase', text: 'Whether you are working, retired, or retired with EPF unlocked.', formula: 'Working when Age < Retirement age\nRetired when Age >= Retirement age\nEPF unlocked at Age >= 55' },
    col_epf_contrib: { title: 'EPF contribution', text: 'Amount added to EPF this year (while working only).', formula: 'If working: Annual EPF addition\nIf retired: 0' },
    col_epf_growth: { title: 'EPF growth', text: 'Return earned on EPF this year.', formula: 'EPF growth = (Start EPF + EPF contribution) × EPF growth rate' },
    col_epf_end: { title: 'EPF (end)', text: 'EPF balance at end of year after contribution, growth, and any withdrawal (after age 55).', formula: 'End EPF = Start EPF + Contribution + Growth − EPF withdrawal (only when unlocked)' },
    col_portfolio_contrib: { title: 'Portfolio contribution', text: 'Amount added to your portfolio this year (while working only).', formula: 'If working: Annual portfolio addition\nIf retired: 0' },
    col_portfolio_growth: { title: 'Portfolio growth', text: 'Return earned on the portfolio this year.', formula: 'Portfolio growth = (Start portfolio + Portfolio contribution) × Portfolio growth rate' },
    col_portfolio_end: { title: 'Portfolio (end)', text: 'Portfolio balance at end of year after contribution, growth, and withdrawal.', formula: 'End portfolio = Start portfolio + Contribution + Growth − Portfolio withdrawal' },
    group_balances: { title: 'Balances (end of year)', text: 'What you own and owe at the end of each year: portfolio, EPF, combined total, debt, accessible (spendable) pool, and net worth.', formula: 'Accessible (end) = Portfolio − Debt before 55\nAccessible (end) = Portfolio + EPF − Debt from 55\nNet worth = Portfolio + EPF − Debt (always includes EPF)' },
    group_flows: { title: "This year's flows", text: 'Money added and earned during the year: contributions first, then growth, then the combined return.', formula: 'Combined return = Portfolio growth + EPF growth' },
    group_spending: { title: 'Spending & outcome', text: 'What is withdrawn, what remains available to spend (per year, per month, per day), and the net change after withdrawal.', formula: 'Available/month = Available after debt / 12\nNet change = Combined return − Withdrawal' },
    col_combined_end: { title: 'Combined P+EPF (end)', text: 'Total of portfolio and EPF at end of year.', formula: 'Combined = Portfolio (end) + EPF (end)\nNote: EPF is still treated as locked until age 55 for withdrawal rules.' },
    col_accessible_end: { title: 'Accessible (end)', text: 'The pool you could actually draw on at year-end. Before 55 EPF is locked and excluded; from 55 EPF is included. Compare with Net worth to see how much is locked in EPF.', formula: 'Before 55: Portfolio (end) − Debt (end)\nFrom 55: Portfolio (end) + EPF (end) − Debt (end)' },
    col_available_month: { title: 'Available/month', text: 'Monthly amount available after debt payments in years with a withdrawal. Based on portfolio only before 55 (EPF locked), and on portfolio + EPF from 55 onward. (Chart hover shows this pool-based amount at any age.)', formula: 'Available/month = Available after debt / 12' },
    col_combined_return: { title: 'Combined return', text: 'Total growth from portfolio and EPF this year.', formula: 'Combined return = Portfolio growth + EPF growth' },
    col_withdrawal: { title: 'Withdrawal', text: 'Amount withdrawn this year based on the withdrawal rule.', formula: 'Before 55: (Start portfolio − Start debt) × Withdrawal rate\nFrom 55: (Start portfolio + Start EPF − Start debt) × Withdrawal rate\nApplied only when timing condition is met (after retirement / every year)' },
    col_available_after_debt: { title: 'Available after debt', text: 'How much of the funded withdrawal remains after debt payments for the year. Withdrawal is based on portfolio only before 55 (EPF locked), and on portfolio + EPF from 55 onward. While working, debt payments are covered by income and are not deducted here. Shown only in years with a funded withdrawal.', formula: 'Before 55: Accessible pool = Portfolio − Debt\nFrom 55: Accessible pool = Portfolio + EPF − Debt\nAvailable after debt = Funded withdrawal − Debt payment\nAvailable/month = Available after debt / 12' },
    col_net_change: { title: 'Net change', text: 'How much the combined balance changed after returns and withdrawal.', formula: 'Net change = Combined return − Withdrawal' },
    col_debt_end: { title: 'Debt (end)', text: 'Total remaining debt across all debts at end of year.', formula: "For each debt: End debt = Start debt + Interest − Payment\nDebt (end) = sum of all debts' end balances" },
    col_net_worth: { title: 'Net worth', text: 'Total assets minus debt at end of year.', formula: 'Net worth = Portfolio (end) + EPF (end) − Debt (end)' },
    col_spend_day: { title: 'Spend / day', text: "Daily spending equivalent of what is available after debt payments.", formula: 'Spend / day = Available after debt / 365' }
  };

  let tooltipEl = null;
  let tooltipTarget = null;

  function ensureTooltip() {
    if (!tooltipEl) tooltipEl = document.getElementById('calcTooltip');
    return tooltipEl;
  }

  function positionTooltip(target) {
    const el = ensureTooltip();
    if (!el || !target) return;
    const rect = target.getBoundingClientRect();
    const tipRect = el.getBoundingClientRect();
    let left = rect.left;
    let top = rect.bottom + 10;
    const maxLeft = window.innerWidth - tipRect.width - 12;
    if (left > maxLeft) left = Math.max(12, maxLeft);
    if (left < 12) left = 12;
    // If not enough space below, show above
    if (top + tipRect.height > window.innerHeight - 8) {
      top = rect.top - tipRect.height - 10;
    }
    if (top < 8) top = 8;
    el.style.left = left + 'px';
    el.style.top = top + 'px';
  }

  function showTooltip(target, keyOrTip) {
    const tip = (keyOrTip && typeof keyOrTip === 'object') ? keyOrTip : TOOLTIPS[keyOrTip];
    const el = ensureTooltip();
    if (!tip || !el) return;
    tooltipTarget = target;
    const fmt = (str) => escapeHtml(String(str || '')).replace(/\n/g, '<br>');
    const title = tip.title ? `<span class="tip-title">${fmt(tip.title)}</span>` : '';
    const text = tip.text ? `<span>${fmt(tip.text)}</span>` : '';
    const formula = tip.formula ? `<span class="tip-formula">${fmt(tip.formula)}</span>` : '';
    el.innerHTML = `${title}${text}${formula}`;
    el.classList.add('show');
    el.setAttribute('aria-hidden', 'false');
    // position after content renders
    requestAnimationFrame(() => positionTooltip(target));
  }

  function hideTooltip() {
    const el = ensureTooltip();
    if (!el) return;
    el.classList.remove('show');
    el.setAttribute('aria-hidden', 'true');
    tooltipTarget = null;
  }

  function getTooltipKeyForElement(el) {
    if (!el) return null;
    if (el.id && TOOLTIPS[el.id]) return el.id;
    const debtField = el.getAttribute && el.getAttribute('data-debt-field');
    if (debtField && TOOLTIPS['debt_' + debtField]) return 'debt_' + debtField;
    const tipKey = el.getAttribute && el.getAttribute('data-tip');
    if (tipKey && TOOLTIPS[tipKey]) return tipKey;
    return null;
  }

  function getDynamicTip(el) {
    if (!el || !el.getAttribute) return null;
    const title = el.getAttribute('data-calc-title');
    const text = el.getAttribute('data-calc-text');
    const formula = el.getAttribute('data-calc-formula');
    if (!title && !text && !formula) return null;
    return { title: title || '', text: text || '', formula: formula || '' };
  }

  function getTooltipTarget(eTarget) {
    if (!eTarget || !eTarget.closest) return null;
    const fieldEl = eTarget.closest('input, select, textarea');
    if (fieldEl) {
      const key = getTooltipKeyForElement(fieldEl);
      if (key) return { el: fieldEl, key };
    }
    // Dynamic calc tooltip (table cells) takes priority for data-calc-* elements
    const calcEl = eTarget.closest('[data-calc-title]');
    if (calcEl) {
      const tip = getDynamicTip(calcEl);
      if (tip) return { el: calcEl, tip };
    }
    const tipEl = eTarget.closest('[data-tip]');
    if (tipEl) {
      const key = getTooltipKeyForElement(tipEl);
      if (key) return { el: tipEl, key };
    }
    return null;
  }

  function initTooltips() {
    // Mark fields that have tips
    Object.keys(TOOLTIPS).forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        const field = el.closest('.field');
        if (field) field.setAttribute('data-has-tip', 'true');
      }
    });

    function handleEnter(e) {
      const found = getTooltipTarget(e.target);
      if (found) showTooltip(found.el, found.tip || found.key);
    }
    function handleLeave(e) {
      const found = getTooltipTarget(e.target);
      if (!found) return;
      // For mouseout, make sure we're actually leaving the tooltip target
      if (e.type === 'mouseout') {
        const related = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest('[data-tip], input, select, textarea') : null;
        if (related === found.el) return;
      }
      if (tooltipTarget === found.el) hideTooltip();
    }

    document.addEventListener('focusin', handleEnter);
    document.addEventListener('focusout', handleLeave);
    document.addEventListener('mouseover', handleEnter);
    document.addEventListener('mouseout', handleLeave);
    // "Hold" support: show on pointerdown too
    document.addEventListener('pointerdown', (e) => {
      const found = getTooltipTarget(e.target);
      if (found) showTooltip(found.el, found.tip || found.key);
    });
    window.addEventListener('scroll', hideTooltip, true);
    window.addEventListener('resize', () => { if (tooltipTarget) positionTooltip(tooltipTarget); });
  }

  // --------------------------------------------------
  // Chart hover
  // --------------------------------------------------
  function initChartHover() {
    const wrap = document.getElementById('chartWrap');
    const svg = ui.chart;
    const tip = document.getElementById('chartHoverTip');
    if (!wrap || !svg || !tip) return;

    function hide() {
      tip.classList.remove('show');
      tip.setAttribute('aria-hidden', 'true');
      const hover = svg.querySelector('#chartHover');
      if (hover) hover.style.display = 'none';
    }

    function showAt(clientX) {
      const meta = lastChartMeta;
      if (!meta || !meta.rows.length) return hide();
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0) return hide();
      const px = clamp(clientX - rect.left, 0, rect.width);
      const svgX = (px / rect.width) * meta.W;
      const age = meta.xMin + ((svgX - meta.margin.left) / meta.iw) * (meta.xMax - meta.xMin);
      const nearest = meta.rows.reduce((best, r) => Math.abs(r.age - age) < Math.abs(best.age - age) ? r : best, meta.rows[0]);

      const xForAge = meta.margin.left + ((nearest.age - meta.xMin) / Math.max(1, meta.xMax - meta.xMin)) * meta.iw;
      const yForVal = (val) => meta.margin.top + meta.ih - ((val - meta.yMin) / (meta.yMax - meta.yMin)) * meta.ih;
      const colors = chartColors();

      const hover = svg.querySelector('#chartHover');
      const hoverLine = svg.querySelector('#chartHoverLine');
      const hoverDots = svg.querySelector('#chartHoverDots');
      if (hover && hoverLine && hoverDots) {
        hover.style.display = '';
        hoverLine.setAttribute('x1', xForAge.toFixed(1));
        hoverLine.setAttribute('x2', xForAge.toFixed(1));
        const visible = meta.seriesDefs.filter(s => activeSeries[s.key]);
        hoverDots.innerHTML = visible.map(s => {
          const val = s.get(nearest);
          return `<circle cx="${xForAge.toFixed(1)}" cy="${yForVal(val).toFixed(1)}" r="4" fill="${s.color}" stroke="${colors.surface}" stroke-width="1.5"/>`;
        }).join('');
      }

      const series = [
        { key: 'netWorth', label: 'Net worth', color: colors.netWorth },
        { key: 'portfolio', label: 'Portfolio', color: colors.portfolio },
        { key: 'epf', label: 'EPF', color: colors.epf },
        { key: 'debt', label: 'Debt', color: colors.debt }
      ].filter(s => activeSeries[s.key]);

      const d = (v) => displayValue(v, nearest.index, meta.state);
      const valueMap = {
        netWorth: d(nearest.netWorth),
        portfolio: d(nearest.endPortfolio),
        epf: d(nearest.endEPF),
        debt: d(nearest.endDebt)
      };
      // Available/month is based on the accessible pool at this age:
      // portfolio only before 55 (EPF locked), portfolio + EPF from 55 onward.
      // spendingNeed already applies that pool (and the withdrawal cap) in simulate().
      // In years with an intended withdrawal, show the funded amount after debt
      // instead, so depleted years don't overstate what is actually available.
      const fundedWithdrawal = (nearest.portfolioWithdraw || 0) + (nearest.epfWithdraw || 0);
      const availableAfterDebt = d(nearest.withdrawal > 0
        ? Math.max(0, fundedWithdrawal - nearest.debtPayment)
        : (nearest.spendingNeed || 0));
      const availableAfterDebtMonthly = availableAfterDebt / 12;
      const availableSource = nearest.epfUnlocked ? 'portfolio + EPF' : 'portfolio';

      tip.innerHTML = `
        <div class="cht-title">Age ${nearest.age} (${nearest.year})</div>
        ${series.map(s => `
          <div class="cht-row">
            <span class="cht-label"><span class="cht-dot" style="background:${s.color}"></span>${s.label}</span>
            <span class="cht-val">${escapeHtml(fmtRM(valueMap[s.key]))}</span>
          </div>
        `).join('')}
        <div class="cht-row">
          <span class="cht-label"><span class="cht-dot" style="background:${colors.cash}"></span>Available after debt</span>
          <span class="cht-val">${escapeHtml(fmtRM(availableAfterDebt))}</span>
        </div>
        <div class="cht-row">
          <span class="cht-label"><span class="cht-dot" style="background:${colors.cash}"></span>Available / month (${escapeHtml(availableSource)})</span>
          <span class="cht-val">${escapeHtml(fmtRM(availableAfterDebtMonthly))}</span>
        </div>
        ${nearest.withdrawal === 0 ? `<div class="cht-note">No withdrawal at this age — available based on accessible pool (${escapeHtml(availableSource)}${nearest.epfUnlocked ? '' : ', EPF locked until 55'}).</div>` : ''}
      `;
      tip.classList.add('show');
      tip.setAttribute('aria-hidden', 'false');

      // position tooltip
      const wrapRect = wrap.getBoundingClientRect();
      const tipRect = tip.getBoundingClientRect();
      let left = px + 16;
      if (left + tipRect.width > wrapRect.width - 8) left = px - tipRect.width - 16;
      if (left < 8) left = 8;
      let top = 12;
      tip.style.left = left + 'px';
      tip.style.top = top + 'px';
    }

    wrap.addEventListener('mousemove', (e) => showAt(e.clientX));
    wrap.addEventListener('mouseleave', hide);
    wrap.addEventListener('touchmove', (e) => {
      if (e.touches && e.touches[0]) {
        showAt(e.touches[0].clientX);
      }
    }, { passive: true });
    wrap.addEventListener('touchend', hide);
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

  function syncInflationUI() {
    if (ui.headerInflationWrap) {
      ui.headerInflationWrap.classList.toggle('hidden', !inflationEnabled);
    }
  }

  function syncCapUI() {
    ui.capToggle.setAttribute('aria-checked', String(capEnabled));
    ui.capToggleLabel.textContent = capEnabled ? 'On' : 'Off';
    ui.capFields.classList.toggle('hidden', !capEnabled);
    const trigger = inputs.capTrigger ? inputs.capTrigger.value : 'age';
    const showAge = trigger !== 'amount';
    if (ui.capStartAgeField) {
      ui.capStartAgeField.classList.toggle('hidden', !showAge);
      inputs.capStartAge.disabled = !showAge;
    }
  }

  function syncTableGroupUI() {
    const table = ui.forecastTable;
    if (table) {
      table.classList.toggle('is-epf-grouped', epfGrouped);
      table.classList.toggle('is-portfolio-grouped', portfolioGrouped);
    }
    if (ui.toggleEpfGroupBtn) {
      ui.toggleEpfGroupBtn.setAttribute('aria-pressed', String(epfGrouped));
      ui.toggleEpfGroupBtn.textContent = epfGrouped ? 'EPF: Grouped' : 'EPF: Detailed';
      ui.toggleEpfGroupBtn.title = epfGrouped
        ? 'Show EPF contribution and growth columns'
        : 'Group EPF into one column (final value only)';
    }
    if (ui.togglePortfolioGroupBtn) {
      ui.togglePortfolioGroupBtn.setAttribute('aria-pressed', String(portfolioGrouped));
      ui.togglePortfolioGroupBtn.textContent = portfolioGrouped ? 'Portfolio: Grouped' : 'Portfolio: Detailed';
      ui.togglePortfolioGroupBtn.title = portfolioGrouped
        ? 'Show Portfolio contribution and growth columns'
        : 'Group Portfolio into one column (final value only)';
    }
    // Shorten the remaining end-value headers while grouped
    const epfHead = document.querySelector('th[data-tip="col_epf_end"] .th-tip');
    if (epfHead) epfHead.textContent = epfGrouped ? 'EPF' : 'EPF (end)';
    const portHead = document.querySelector('th[data-tip="col_portfolio_end"] .th-tip');
    if (portHead) portHead.textContent = portfolioGrouped ? 'Portfolio' : 'Portfolio (end)';
    // Super-header spans follow the hidden detail columns
    const flowsHead = document.querySelector('th[data-group-head="flows"]');
    if (flowsHead) flowsHead.colSpan = 5 - (epfGrouped ? 2 : 0) - (portfolioGrouped ? 2 : 0);
    const balancesHead = document.querySelector('th[data-group-head="balances"]');
    if (balancesHead) balancesHead.colSpan = 6;
    const spendingHead = document.querySelector('th[data-group-head="spending"]');
    if (spendingHead) spendingHead.colSpan = 5;
    // Measure the group header row so the second header row sticks below it
    const groupRow = document.querySelector('#forecastTable .group-head-row');
    if (table && groupRow && groupRow.offsetHeight > 0) {
      table.style.setProperty('--group-head-h', groupRow.offsetHeight + 'px');
    }
    // Put the group separator on the first *visible* flows cell
    const flowCells = document.querySelectorAll('#forecastTable .col-flows-cell');
    let flowSeparatorPlaced = false;
    flowCells.forEach((cell) => {
      const visible = getComputedStyle(cell).display !== 'none';
      if (!flowSeparatorPlaced && visible) {
        cell.classList.add('group-start');
        flowSeparatorPlaced = true;
      } else {
        cell.classList.remove('group-start');
      }
    });
  }

  function updateHints(state) {
    const years = Math.max(0, state.retireAge - state.currentAge);
    ui.yearsToRetireHint.textContent = years === 0
      ? 'You are at retirement age now.'
      : `${years} year${years === 1 ? '' : 's'} until retirement (age ${state.retireAge} in ${state.retireYear}).`;
    ui.debtHint.textContent = describeDebt(state);
  }

  function recalc(opts) {
    const options = Object.assign({ syncRetireYear: true, normalize: false }, opts || {});

    if (options.normalize) {
      const curAge = clamp(Math.round(num(inputs.currentAge)), 18, 90);
      inputs.currentAge.value = curAge;
      const retAge = clamp(Math.round(num(inputs.retireAge)), curAge, 100);
      inputs.retireAge.value = retAge;
      const planUntil = clamp(Math.round(num(inputs.planUntilAge)), retAge, 120);
      inputs.planUntilAge.value = planUntil;
    }

    // keep retire year in sync (unless user is editing retire year directly)
    if (options.syncRetireYear) {
      const curAge = clamp(Math.round(num(inputs.currentAge)), 18, 90);
      const curYear = Math.round(num(inputs.currentYear));
      const retAge = clamp(Math.round(num(inputs.retireAge)), curAge, 100);
      if (Number.isFinite(curAge) && Number.isFinite(curYear) && Number.isFinite(retAge)) {
        inputs.retireYear.value = curYear + (retAge - curAge);
      }
    }

    const state = readState();
    updateHints(state);

    const sim = simulate(state);
    const solver = findEarliestRetirementAge(state);

    renderSummary(state, sim, solver);
    renderChart(state, sim);
    renderTable(state, sim);
  }

  // --------------------------------------------------
  // Theme (light / dark)
  // --------------------------------------------------
  const THEME_STORAGE_KEY = 'retirement-forecast-theme';

  function storedTheme() {
    try {
      const v = localStorage.getItem(THEME_STORAGE_KEY);
      return (v === 'dark' || v === 'light') ? v : null;
    } catch (e) { return null; }
  }

  function systemTheme() {
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }

  function applyTheme(theme, persist) {
    document.documentElement.dataset.theme = theme;
    const dark = theme === 'dark';
    if (ui.themeToggle) {
      ui.themeToggle.setAttribute('aria-pressed', String(dark));
      ui.themeToggle.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      ui.themeToggle.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
    }
    if (persist) {
      try { localStorage.setItem(THEME_STORAGE_KEY, theme); } catch (e) { /* storage unavailable */ }
    }
  }

  function initTheme() {
    // The inline script in <head> already set data-theme (saved choice, else system).
    const initial = document.documentElement.dataset.theme;
    applyTheme(initial === 'dark' || initial === 'light' ? initial : (storedTheme() || systemTheme()), false);

    if (ui.themeToggle) {
      ui.themeToggle.addEventListener('click', () => {
        const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        applyTheme(next, true);
        recalc(); // re-render the chart with the new theme's colours
      });
    }

    // Follow system changes until the user makes an explicit choice.
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onSystemChange = (e) => {
        if (!storedTheme()) {
          applyTheme(e.matches ? 'dark' : 'light', false);
          recalc();
        }
      };
      if (mq.addEventListener) mq.addEventListener('change', onSystemChange);
      else if (mq.addListener) mq.addListener(onSystemChange);
    }
  }

  function cssVar(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  // Colours for the SVG chart, read from the active theme's CSS tokens.
  function chartColors() {
    return {
      netWorth: cssVar('--series-net', '#1f7a6a'),
      portfolio: cssVar('--series-inv', '#4a84c4'),
      epf: cssVar('--series-epf', '#d39a2a'),
      debt: cssVar('--series-debt', '#d06a6a'),
      cash: cssVar('--series-cash', '#7a9a6a'),
      grid: cssVar('--chart-grid', '#e8eeec'),
      gridV: cssVar('--chart-grid-v', '#f0f4f3'),
      label: cssVar('--chart-label', '#7a8789'),
      zero: cssVar('--chart-zero', '#cfdad7'),
      retireLine: cssVar('--chart-retire-line', '#b9cdc8'),
      retireText: cssVar('--chart-retire-text', '#6a8a83'),
      epfLine: cssVar('--chart-epf-line', '#ead9a8'),
      epfText: cssVar('--chart-epf-text', '#a68a3a'),
      hoverLine: cssVar('--chart-hover-line', '#8aa5a0'),
      surface: cssVar('--surface', '#ffffff')
    };
  }

  function bindEvents() {
    // Inputs that trigger recalc
    const allInputs = Object.values(inputs);
    allInputs.forEach((el) => {
      el.addEventListener('input', (e) => {
        const t = e.target;
        if (t === inputs.retireYear) {
          if (t.value === '') { recalc({ syncRetireYear: false }); return; }
          syncRetireAgeFromYear();
          recalc({ syncRetireYear: false });
          return;
        }
        if (t === inputs.currentAge || t === inputs.currentYear || t === inputs.retireAge) {
          if (t.value !== '') syncRetireYearFromAge();
          recalc({ syncRetireYear: t.value !== '' });
          return;
        }
        recalc();
      });
      el.addEventListener('change', (e) => {
        const t = e.target;
        // Normalize on blur/change so typing isn't interrupted.
        if (t === inputs.currentAge) inputs.currentAge.value = clamp(Math.round(num(inputs.currentAge)), 18, 90);
        if (t === inputs.retireAge) {
          const curAge = clamp(Math.round(num(inputs.currentAge)), 18, 90);
          inputs.retireAge.value = clamp(Math.round(num(inputs.retireAge)), curAge, 100);
        }
        if (t === inputs.planUntilAge) {
          const curAge = clamp(Math.round(num(inputs.currentAge)), 18, 90);
          const retAge = clamp(Math.round(num(inputs.retireAge)), curAge, 100);
          inputs.planUntilAge.value = clamp(Math.round(num(inputs.planUntilAge)), retAge, 120);
        }
        if (t === inputs.retireYear) {
          syncRetireAgeFromYear();
          recalc({ syncRetireYear: false, normalize: false });
          return;
        }
        if (t === inputs.currentAge || t === inputs.currentYear || t === inputs.retireAge) {
          syncRetireYearFromAge();
        }
        recalc();
      });
    });

    // Debts
    ui.addDebtBtn.addEventListener('click', () => {
      debts.push(createDebt({ name: `Debt ${debts.length + 1}`, balance: 0, monthlyInstalment: 0, interestRate: 4, endYear: Math.round(num(inputs.currentYear)) + 5 }));
      renderDebts();
      recalc();
    });

    ui.debtsList.addEventListener('input', (e) => {
      const field = e.target.getAttribute('data-debt-field');
      const id = Number(e.target.getAttribute('data-debt-id'));
      if (!field || !id) return;
      readDebtFromElement(id);
      if (field === 'name' || field === 'mode') {
        syncDebtCardVisibility(id);
      }
      recalc();
    });

    ui.debtsList.addEventListener('change', (e) => {
      const field = e.target.getAttribute('data-debt-field');
      const id = Number(e.target.getAttribute('data-debt-id'));
      if (!field || !id) return;
      readDebtFromElement(id);
      if (field === 'mode' || field === 'name') {
        // re-render to show/hide relevant fields cleanly
        renderDebts();
      }
      recalc();
    });

    ui.debtsList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove-debt]');
      if (!btn) return;
      const id = Number(btn.getAttribute('data-remove-debt'));
      debts = debts.filter(d => d.id !== id);
      renderDebts();
      recalc();
    });

    // Inflation toggle
    function setInflation(enabled) {
      inflationEnabled = enabled;
      displayMode = enabled ? 'real' : 'nominal';
      document.querySelectorAll('.segmented-btn[data-display]').forEach(b => {
        const active = b.dataset.display === displayMode;
        b.classList.toggle('active', active);
        b.setAttribute('aria-checked', String(active));
      });
      syncInflationUI();
      recalc();
    }



    function setCap(enabled) {
      capEnabled = enabled;
      syncCapUI();
      recalc();
    }
    ui.capToggle.addEventListener('click', () => setCap(!capEnabled));
    ui.capToggle.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setCap(!capEnabled);
      }
    });
    inputs.capTrigger.addEventListener('change', () => { syncCapUI(); });

    // Display mode
    document.querySelectorAll('.segmented-btn[data-display]').forEach((btn) => {
      btn.addEventListener('click', () => {
        displayMode = btn.dataset.display;
        if (displayMode === 'real' && !inflationEnabled) {
          inflationEnabled = true;
        }
        if (displayMode === 'nominal') {
          inflationEnabled = false;
        }
        document.querySelectorAll('.segmented-btn[data-display]').forEach(b => {
          const active = b.dataset.display === displayMode;
          b.classList.toggle('active', active);
          b.setAttribute('aria-checked', String(active));
        });
        syncInflationUI();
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

    // Table column grouping (EPF / Portfolio)
    if (ui.toggleEpfGroupBtn) {
      ui.toggleEpfGroupBtn.addEventListener('click', () => {
        epfGrouped = !epfGrouped;
        syncTableGroupUI();
      });
    }
    if (ui.togglePortfolioGroupBtn) {
      ui.togglePortfolioGroupBtn.addEventListener('click', () => {
        portfolioGrouped = !portfolioGrouped;
        syncTableGroupUI();
      });
    }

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
        if (key === 'capEnabled') {
          capEnabled = DEFAULTS.capEnabled;
          return;
        }
        if (key === 'debts') return;
        if (inputs[key]) {
          inputs[key].value = DEFAULTS[key];
        }
      });
      inputs.currentYear.value = DEFAULTS.currentYear;
      debts = makeDefaultDebts();
      renderDebts();
      syncInflationUI();
      syncCapUI();
      epfGrouped = false;
      portfolioGrouped = false;
      syncTableGroupUI();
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
        syncTableGroupUI();
      }, 100);
    });
  }

  function init() {
    // Set defaults
    Object.keys(DEFAULTS).forEach((key) => {
      if (key === 'inflationEnabled' || key === 'displayMode' || key === 'capEnabled' || key === 'debts') return;
      if (inputs[key] && (inputs[key].value === '' || inputs[key].value === null)) {
        inputs[key].value = DEFAULTS[key];
      }
    });
    // Ensure current year is current
    inputs.currentYear.value = DEFAULTS.currentYear;

    debts = makeDefaultDebts();
    renderDebts();
    initTheme();
    syncInflationUI();
    syncCapUI();
    syncTableGroupUI();
    syncRetireYearFromAge();
    bindEvents();
    initTooltips();
    initChartHover();
    recalc();
    requestAnimationFrame(() => syncTableGroupUI());
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
