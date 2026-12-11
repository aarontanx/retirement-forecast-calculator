# Retirement Forecast Calculator

A simple, interactive retirement forecast calculator (Malaysia/EPF-friendly).
It projects your portfolio, EPF, debts, withdrawals and spending year by year,
estimates how long your money lasts, and works out how much longer you may need
to work to support a target monthly spending.

**Live site:** https://aarontanx.github.io/retirement-forecast-calculator/

Runs entirely in your browser — no backend, no build step, and your numbers are
never sent anywhere. All calculations happen locally in JavaScript.

## What it does

- **Projects your finances year by year** from your current age to your plan-until age: portfolio, EPF, debts, and net worth.
- **Estimates spending** at retirement and at age 55 onwards: per month, per day, and as a simple principal-spread amount.
- **Shows how long your money lasts**, and when accessible funds would run out.
- **Estimates how much longer you need to work** — it solves for the earliest retirement age that can sustain your target monthly spending to the plan-until age.
- **Models debts realistically**: multiple debts, each as a monthly instalment or an amortized total debt. While you are working, debt payments are assumed covered by income/cashflow; after retirement they are funded from your withdrawal.
- **Models EPF lock-in**: EPF is tracked separately and only becomes part of the spendable (accessible) pool from age 55.
- **Optional withdrawal cap**: limit monthly spending from a chosen age, when available/month exceeds the cap, or either — as a fixed nominal amount or inflation-adjusted.
- **Inflation-aware display**: switch between nominal RM and today's RM from the fixed toggle at the top-right of the page (the inflation rate is editable there when Today's RM is selected).
- **Light / dark mode**: use the sun/moon toggle next to the Nominal/Today's RM switch (top-right). It follows your system preference by default, and your choice is remembered in the browser (`localStorage`) across visits. Printing always uses the light theme.

## How the calculations work

- **Annual simulation** from current age to plan-until age. Hover (or hold) any input, table header, summary card, or table cell to see the formula used.
- **Contributions & growth**: annual additions to portfolio and EPF while working (age < retirement age), with separate *"starts at current age"* vs *"current age + 1"* toggles for contributions and for growth. Growth is applied to (start-of-year balance + that year's contribution).
- **Withdrawal rule** (when withdrawals are active — after retirement, or every year if selected):
  - Accessible pool at start of year = **portfolio − debt** before age 55; **portfolio + EPF − debt** from age 55.
  - Spending need = max(minimum RM 4,000/month, your target monthly spending, withdrawal rate % of the accessible pool), then limited by the withdrawal cap if it triggers.
  - Total withdrawal = spending need + that year's debt payment. It is taken from the portfolio first, then from EPF only when unlocked (age 55+).
  - "Available after debt" (per year, per month, per day) is based on the amount **actually funded** that year, after debt payments.
- **Debts**:
  - *Monthly instalment*: fixed instalment (no interest modelled); payments continue until the balance clears, which may be before or after the end-year target.
  - *Total debt (amortized)*: an annual payment is calculated from the balance, interest rate, and years remaining to the end year, so the debt finishes at the end year.
- **Key balances**:
  - *Net worth* = portfolio + EPF − debt (always includes EPF).
  - *Accessible (end)* = portfolio − debt before 55, then portfolio + EPF − debt. Comparing the two shows how much is still locked in EPF.
- **"How much longer to work" solver**: tries each candidate retirement age from now upwards and checks whether target spending (inflation-adjusted if enabled) can be funded every year to the plan-until age without unmet withdrawals or debt payments.

## Reading the results

- **Summary cards**: years to retirement, net worth/accessible today and projected at retirement, monthly spending after debt (at first withdrawal, at 55, and at plan end), principal spread per month, and the age your money lasts until.
- **Readiness banner**: whether your current plan is on track for your target spending, or how many more years of work may be needed.
- **Chart**: portfolio, EPF, debt, and net worth over time. Click legend items to show/hide series, and hover the chart to see balances, available-after-debt, and available/month at any age (based on portfolio only before 55, portfolio + EPF from 55). Before retirement, the hover available/month is a pool-based preview even though no withdrawal is taken yet.
- **Year-by-year table**, organised into three groups:
  - **Balances (end of year)** — Portfolio, EPF, Combined P+EPF, Debt, Accessible, Net worth
  - **This year's flows** — contributions, growth, and combined return
  - **Spending & outcome** — Withdrawal (%), Available after debt, Available/month, Spend/day, Net change

  Use the **EPF: Detailed/Grouped** and **Portfolio: Detailed/Grouped** buttons above the table to collapse each account's contribution/growth columns and show only its final (end) value; click again to expand. Phase codes: `W` working, `R` retired, `R55+` retired with EPF unlocked.
- **Layout**: on desktop the inputs (left) and results (right) panels scroll independently, so you can edit inputs while keeping the chart in view. The Nominal/Today's RM toggle stays fixed at the top-right while scrolling.

## Example values (defaults)

Clicking **Reset example** restores these:

| Item | Default |
| --- | --- |
| Current age / year | 34 / current calendar year |
| Retirement age | 55 |
| Plan until age | 90 |
| Current portfolio / EPF | RM 1,000,000 / RM 750,000 |
| Annual additions (portfolio / EPF) | RM 120,000 / RM 60,000 |
| Growth rates (portfolio / EPF) | 5% / 5% p.a. |
| Contributions & growth start | Current age + 1 (year 1) |
| Withdrawal rate / timing | 4% of accessible pool / after retirement only |
| Target spending | RM 4,000/month |
| Withdrawal cap | Off; if on: starts at age 60 or when available/month exceeds RM 7,000, nominal |
| Debts | Home loan RM 200,000 and Car loan RM 140,000, RM 1,800/month each, end-year target 2035 |
| Inflation | Off when Nominal selected; 3% p.a. default when Today's RM is selected |

## Use locally

Open `index.html` in a browser, or serve the folder statically, e.g.:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Files

- `index.html` — page structure
- `style.css` — styles
- `script.js` — simulation, solver, chart, table, and UI logic
- `.github/workflows/deploy.yml` — GitHub Pages deployment (Actions, on push to `main`)

## Deployment

Pushing to `main` deploys the site to GitHub Pages automatically via GitHub Actions.

## Assumptions & disclaimer

This is a simplified planning estimate, not financial advice. Returns are assumed constant each year, contributions are added annually while working, and withdrawals are calculated from the start-of-year accessible pool. Taxes, fees, EPF contribution-rule changes, salary growth, and variable market returns are not modelled. Actual results will vary — use it to explore trade-offs (work longer, spend less, save more), not as a guarantee.
