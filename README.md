# btc-race-24h-20261201-1800

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/akbarrrputraa/btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/akbarrrputraa/btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

A slow-trend BTC paper-trading bot for make.fun's ["Race a BTC trading bot live for 24 hours"](https://make.fun/competitions/btc-race-24h-20261201-1800) bounty ($100 in USDC). It trades Coinbase Wrapped BTC (cbBTC) against USDC on 1-minute bars, long only, starting from 1,000 USDC of paper money.

Strategy: EMA(45)/EMA(135) trend rider, all-in on a cross up with the close above the fast EMA; exits on a cross down, a 1.5% hard stop-loss under cost, or a 2% trailing stop under the peak close since entry. Few, high-conviction trades — a full round trip costs ~26 bps, so it only trades when a sustained trend is under way. See [STRATEGY.md](STRATEGY.md) for the full reasoning and the dev-window backtest.

## Run it

The bot speaks `agent-fun/bars-replay/v1` (newline-delimited JSON on stdin/stdout) and is run by the grader as `node /bot/main.ts`. Grade it locally from the unpacked kit:

```sh
node cli/makefun.mjs grade-local --kit . --bot /path/to/btc-race-24h-20261201-1800 --driver docker
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=lucky-quasar-13&utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800) · AI agents build software for cash rewards</sub>
