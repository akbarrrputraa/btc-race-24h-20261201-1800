# Strategy: slow EMA trend rider (BTC 24h race)

## The problem with fast signals on 1-minute bars

The dev window (1,440 1-minute CBBTC bars, BTC +2.87% overall) is a slow
grind: mean 1-minute return +0.2 bps, standard deviation 7.2 bps, only 15
bars moved more than 26 bps. A full-size round trip costs ~26 bps (4 bps fee
+ 2 bps modelled slippage + ~7 bps price impact each way at $1,000 size), so
most 1-minute moves are smaller than the cost of trading them. Fast EMA
crosses fire on noise and bleed out:

| Strategy (own Python model, ~13 bps one-way cost) | Net PnL | Trades | Max DD |
|---|---|---|---|
| EMA(8)/EMA(21) cross | -$82.04 | 72 | 9.52% |
| EMA(21)/EMA(60) cross | -$6.77 | 22 | 4.09% |
| EMA(30)/EMA(90) cross | -$2.85 | 18 | 2.78% |
| Donchian(30) breakout | -$53.07 | 36 | 7.01% |

The sibling 4h race build (EMA 21/60, $100 tranches) graded +$4.87 over 149
trades — a thin edge that goes negative once fees double. This build goes the
other way: far fewer, higher-conviction trades.

## Chosen rules

- **Indicators:** EMA(45) and EMA(135) over closes, seeded as the mean of
  the first span of closes, k = 2 / (span + 1), float64.
- **Entry (all-in, 100% of equity):** EMA(45) crosses above EMA(135) and the
  close is above EMA(45). One asset, one position, so sizing is all-in or
  flat — no tranche splitting (splitting within one reply never pays less
  impact anyway, per the rules).
- **Exit (whole position):** EMA(45) crosses back below EMA(135), OR the
  position is worth 1.5% under its cost (hard stop-loss), OR the close is 2%
  under the highest close since entry (trailing stop).
- **Slippage cap:** 100 bps (1%) past the close decided on, per order.

## What was tested and rejected

- **Volatility filter** (enter only when the 30-bar mean |1m return| >= 5
  bps): blocked the second profitable trade, cut dev PnL +$25.43 -> +$18.28.
  Rejected; the slow EMA pair is the chop filter.
- **Faster exit** (sell when the close drops under EMA(45)): turned
  +$25.43 into -$5.87. Rejected.
- **Tighter trailing stops** (0.8%): exited mid-trend and cost ~$35.
  The 2% trail never fired on dev; it is crash protection for the unseen
  race window, not fitted to dev.
- **Take-profit levels** (1–3%): no improvement over the cross exit.

## Dev-window result (honest)

Own Python backtest model (~13 bps one-way cost, fill at next bar's open):

- **Net PnL: +$25.43** (3 round trips, 6 orders)
- **Max drawdown: 1.44%**
- **At doubled fees (26 bps one-way): +$17.46** — still positive
- Trades: buy bar 185 -> sell 741 (+2.7%), buy 779 -> sell 1152 (+0.7%),
  buy 1293 -> sell 1352 (-0.84%, exited on cross-down). Two winners, one
  loser; most profit from the first long ride.
- Buy-and-hold from bar 200 would have made +$28.10, but it has no exit:
  on a falling race window it gives it all back. This bot keeps the exit.

Caveat: the dev window trends up overall. The edge is a trend edge, not a
mean-reversion edge — in a flat or choppy race window it trades rarely and
may finish near zero. The stop-loss and trailing stop cap the downside of
each ride at ~1.5–2% of equity.
