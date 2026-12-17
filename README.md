# DSE Portfolio

A personal dashboard for a Dhaka Stock Exchange portfolio that you track in Google Sheets.
It runs entirely in the browser: you sign in with Google, and the page reads your sheet with
read-only access. No server, no database — the list of sheets, the theme and the last-synced
numbers are stored in your browser only.

Live: https://moazmahmud.com/dse-portfolio/

## Features

- Overview: market value, total return, XIRR, income, a return % chart (1M–All) and where the return comes from
- Holdings: sortable list with role filters, a per-stock detail panel and break-even price after dividends
- Allocation: role donut vs your Ideal weights, distance from ideal per stock, sector split
- Income: dividends by stock (amount or yield on cost), costs, recent trades
- Several sheets: connect more portfolio sheets with the same tabs, switch between them or see them combined
- Light, dark or automatic theme; works on phones (installable as an app) and desktops

## Sheet format

Each portfolio is one Google Sheet. Columns are found by their header names, so their order doesn't matter.

| Tab | Needed | Used for |
| --- | --- | --- |
| `Portfolio` | required | One row per stock: Stock, Role, Company, Sector, Quantity, Cost, %Market, Ideal, Avg Cost, Price, Market Value, Unrealized Gain, Realized Gain, Dividend, Dividend %, Adjusted Cost, Adjusted Rate, ROI, ROI %, XIRR. A row whose Stock is a number and whose Role is empty is read as the totals row. |
| `Statistics` | required | Label/value rows: Net Deposit, Tax on Dividend, Fees, Investment Date, Years, … (CAGR) |
| `ROI_History` | optional | Date and ROI % columns for the return chart |
| `Stock_Transaction` | optional | Record Date, Stock, Type, Quantity, Price, Net Amount, Gain. The top 40 rows are read, so keep the newest trades at the top. |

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

## Run locally

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.
