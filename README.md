# Investment Portfolio

A personal dashboard for investments you track in Google Sheets: Dhaka Stock Exchange stocks
plus fixed income (sukuk and sanchayapatra).
It runs entirely in the browser: you sign in with Google, and the page reads your sheet with
read-only access. No server, no database — the list of sheets, the theme and the last-synced
numbers are stored in your browser only.

Live: https://moazmahmud.com/investment-portfolio/

## Features

- Overview: total value (stocks at market value plus fixed income still held), total return, XIRR, income, a stock return % chart (1M–All) and where the return comes from
- Stocks: sortable list with role filters, a per-stock detail panel, break-even price after dividends, closed positions and recent trades
- Fixed income: holdings still held with rate, maturity, coupons and XIRR; closed holdings; recent payments
- Allocation: stocks vs sukuk vs sanchayapatra, role donut vs your Ideal weights, distance from ideal per stock, sector split
- Income: dividends by stock (amount or yield on cost), costs, and income by year (dividends, realized gains, coupons) with the average per year
- Several sheets: connect stock and fixed-income sheets for each person, then view All, one person, one sheet, or any combination you tick in the portfolio menu
- Light, dark or automatic theme; works on phones (installable as an app) and desktops

## Sheet format

Each portfolio is one Google Sheet. Columns are found by their header names, so their order doesn't matter.

| Tab | Needed | Used for |
| --- | --- | --- |
| `Portfolio` | required | One row per stock: Stock, Role, Company, Sector, Quantity, Cost, %Market, Ideal, Avg Cost, Price, Market Value, Unrealized Gain, Realized Gain, Dividend, Dividend %, Adjusted Cost, Adjusted Rate, ROI, ROI %, XIRR. A row whose Stock is a number and whose Role is empty is read as the totals row. |
| `Statistics` | required | Label/value rows: Net Deposit, Tax on Dividend, Fees, Investment Date, Years, … (CAGR) |
| `ROI_History` | optional | Date and ROI % columns for the return chart |
| `Stock_Transaction` | optional | Record Date, Cashflow Date, Stock, Type (Buy, Sell, Cash Dividend), Quantity, Price, Net Amount, Gain. Used for recent trades and income by year. |

Each stock sheet has an **owner** (by default the first word of its name, such as "Moaz"), which you can change in **Sheets & settings**.

### Fixed-income sheet

One Google Sheet of fixed income per person, read with raw values so dates and percentages work whatever their display format.

| Tab | Needed | Used for |
| --- | --- | --- |
| `Holdings` | required | One row per instrument: ID, Type (Sukuk, Sanchayapatra, FDR, DPS, …), Name, Institution, Reference No, Purchase Date, Maturity Date, Rate %. Any formula columns after these are ignored; a row with no Type (the totals row) is skipped. |
| `Transactions` | required | Date, ID, Type (Buy, Coupon, Maturity, Encash), Gross, Tax, Notes. |

The app works out the rest from Transactions: a Buy is money out; coupons, maturity and encashment are money in.
A Maturity or Encash row closes a holding, even when less comes back than was put in (an early-encashment penalty); the shortfall counts as a loss in its return and XIRR. Closed holdings add nothing to the total value.
XIRR counts what is still held at face value today. Every sheet has an owner (set in **Sheets & settings**): a fixed-income sheet shows together with the stock sheet that has the same owner, and everything shows under All portfolios.

## One-time Google setup

The site needs an OAuth client ID so Google can show the sign-in screen.

1. Create a project in the [Google Cloud console](https://console.cloud.google.com/projectcreate).
2. Enable the [Google Sheets API](https://console.cloud.google.com/apis/library/sheets.googleapis.com) for it.
3. In **Google Auth Platform**, configure the consent screen: audience **External**, publishing status **Testing**, and add your Gmail address under **Test users**.
4. Under **Clients**, create a client of type **Web application** and add these **Authorised JavaScript origins**:
   - `https://moazmahmud.com`
   - `http://localhost:8000` (for local testing)
5. Copy the client ID (it ends in `.apps.googleusercontent.com`) into `config.js`, or paste it into the app's **Sheets & settings** screen.

While the consent screen is in Testing, Google shows an "unverified app" notice to test users; choose Continue.
The app only requests `spreadsheets.readonly`.

## How the code is organised

Plain HTML, CSS and JavaScript modules, with no build step: GitHub Pages serves the files as they are.

```
index.html            page structure: sidebar, header, bottom tabs and one <section> per screen
config.js             optional Google OAuth client ID
css/
  base.css            theme colours (light and dark) and shared pieces: cards, buttons, bars
  layout.css          sidebar, phone header and tabs, banners, portfolio picker menu
  screens.css         styles for each screen
js/
  main.js             start-up: draws the current screen, routing (#overview, #holdings…), clicks
  state.js            the app's state in one object, and what is saved in localStorage
  selection.js        owners and the portfolio picker: All, one person, one sheet, or any mix
  model.js            turns loaded sheets into the numbers the screens show
  google.js           Google sign-in and reading sheets through the Sheets API
  sheets.js           connecting, editing and removing sheets
  dom.js, format.js   small helpers: DOM, localStorage, money/percent/date formatting
  data/
    sheet-values.js   reading cells: numbers, dates, columns found by header name
    stocks.js         stock sheets: Portfolio, Statistics, ROI_History, Stock_Transaction
    fixed-income.js   fixed-income sheets: Holdings and Transactions, per-holding maths
    xirr.js           XIRR, on the same basis as Google Sheets
  views/
    shell.js          sidebar, picker menu, navigation, banners, theme
    overview.js, stocks.js, fixed-income.js, allocation.js, income.js, settings.js
```

How a screen gets drawn: `main.js` calls `currentModel()` (model.js) for the picked sheets, then the
screen's `render…()` function in `views/` fills in its part of `index.html`. Anything that changes
data calls `render()` from state.js to redraw.

When you change the CSS or `js/main.js`, bump their `?v=` number in `index.html` so browsers fetch the
new copy straight away. Other files can take up to about 10 minutes to refresh, since GitHub Pages lets
browsers cache them for that long.

## Run locally

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000. (Opening index.html straight from disk won't work, because browsers only load JavaScript modules from a server.)
