// Slow-trend rider for the 24h BTC race (bars-replay/v1, CBBTC/USDC, 1m bars).
//
// Idea: on 1-minute bars BTC mostly grinds; a full round trip costs ~26 bps
// (4 bps fee + 2 bps slippage + ~7 bps impact each way at $1,000 size), so a
// trade must catch a move bigger than that. Fast EMA crosses whipsaw badly
// here (EMA 8/21 lost $82 on the dev window, EMA 21/60 lost $7): every cross
// is noise at this cost level. Slow EMAs only fire on sustained trends, which
// is what the dev window actually rewarded.
//
//   - Indicators: EMA(45) and EMA(135) over closes, each seeded as the mean
//     of its first span of closes, then k = 2 / (span + 1). Float64, so the
//     same bars give the same orders on every run.
//   - Entry, all-in (100% of equity, single asset, max 1 position): EMA(45)
//     crosses above EMA(135) with the close above EMA(45).
//   - Exit, whole position: EMA(45) crosses back below EMA(135), or the
//     position falls 1.5% under its cost (hard stop-loss), or the close falls
//     2% under the highest close since entry (trailing stop). The two guards
//     never fired on the dev window; they are crash protection for the unseen
//     race window, not fitted to dev.
//   - A volatility filter was tested and REJECTED: requiring the 30-bar mean
//     |1m return| >= 5 bps blocked the second profitable trade and cut dev
//     PnL from +$25.43 to +$18.28, so no volatility gate is applied.
//   - Orders cap slippage at 100 bps (1%) past the close decided on; a
//     refused order is simply re-decided on the next bar while its reason
//     still holds.
//
// Dev-window backtest (own Python model, ~13 bps one-way cost): +$25.43 net
// PnL, 3 round trips (6 orders), max drawdown 1.44%. At doubled fees
// (26 bps one-way) it still makes +$17.46. The sibling 4h race build used
// EMA(21)/EMA(60) with $100 tranches and graded +$4.87 over 149 trades;
// this build trades far less often for a thicker edge per trade.

import { BPS, runBars, type Bar, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const FAST_SPAN = 45;
const SLOW_SPAN = 135;
/** Hard stop-loss: exit when the position is worth 1.5% under its cost. */
const STOP_LOSS_BPS = 150;
/** Trailing stop: exit when the close is 2% under the peak close since entry. */
const TRAIL_BPS = 200;
const MAX_SLIPPAGE_BPS = 100;

/** One EMA: the closes it has seen until it starts, then its value. */
interface Ema {
  span: number;
  warm: number[];
  value: number | null;
}

interface Series {
  fast: Ema;
  slow: Ema;
  /** fast - slow after the symbol's bar before this one, once both are set. */
  gap: number | null;
  /** The same after this bar. */
  now: number | null;
  /** Highest close (raw price units) seen while holding, 0n when flat. */
  peak: bigint;
}

const series = new Map<string, Series>();

function step(e: Ema, close: number): void {
  if (e.value !== null) {
    e.value += (2 / (e.span + 1)) * (close - e.value);
    return;
  }
  e.warm.push(close);
  if (e.warm.length === e.span) e.value = e.warm.reduce((a, x) => a + x, 0) / e.span;
}

function push(bar: Bar): Series {
  let s = series.get(bar.symbol);
  if (s === undefined) {
    s = {
      fast: { span: FAST_SPAN, warm: [], value: null },
      slow: { span: SLOW_SPAN, warm: [], value: null },
      gap: null,
      now: null,
      peak: 0n,
    };
    series.set(bar.symbol, s);
  }
  const c = Number(bar.c);
  step(s.fast, c);
  step(s.slow, c);
  s.gap = s.now;
  s.now = s.fast.value !== null && s.slow.value !== null ? s.fast.value - s.slow.value : null;
  return s;
}

/** Whether a held position exits on this close: the cross down, the hard stop-loss, or the trailing stop. */
function exits(state: BarsState, symbol: string, held: { qty: bigint; cost: bigint }, s: Series): boolean {
  if (s.gap !== null && s.now !== null && s.now < 0 && s.gap >= 0) return true;
  const value = state.value(symbol, held.qty);
  // Hard stop-loss: worth 1.5% under its cost.
  if (value * 10000n <= held.cost * BigInt(10000 - STOP_LOSS_BPS)) return true;
  // Trailing stop: latest close 2% under the peak close since entry.
  const close = state.close(symbol);
  if (close !== null && s.peak > 0n && close * 10000n <= s.peak * BigInt(10000 - TRAIL_BPS)) return true;
  return false;
}

await runBars({
  onBatch(state, batch) {
    const crossUp = new Set<string>();
    const fresh = new Set<string>();
    for (const bar of batch.bars) {
      const s = push(bar);
      fresh.add(bar.symbol);
      if (s.gap === null || s.now === null) continue;
      if (s.now > 0 && s.gap <= 0) crossUp.add(bar.symbol);
    }
    if (state.warmingUp) return [];
    const { caps, fees } = state.hello;
    const sells: SellInput[] = [];
    const entries: string[] = [];
    for (const { symbol } of state.hello.symbols) {
      if (!fresh.has(symbol)) continue;
      const s = series.get(symbol)!;
      const held = state.positions.get(symbol);
      if (held !== undefined) {
        // Track the peak close while holding, for the trailing stop.
        const close = state.close(symbol);
        if (close !== null && close > s.peak) s.peak = close;
        if (exits(state, symbol, held, s)) {
          sells.push({ side: 'sell', symbol, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
          s.peak = 0n;
        }
      } else if (crossUp.has(symbol)) {
        // Entry needs the close above the fast EMA: no chasing a cross that
        // already rolled over within the bar.
        const close = state.close(symbol);
        if (close !== null && s.fast.value !== null && Number(close) > s.fast.value) entries.push(symbol);
      }
    }

    const orders: (SellInput | BuyInput)[] = sells.slice(0, caps.max_orders_per_bar);
    const slots = Math.min(state.hello.symbols.length, caps.max_open_positions);
    const stake = state.equity / BigInt(slots);
    const byWeight = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
    let room = slots - state.positions.size;
    let cash = state.cash;
    for (const symbol of entries) {
      if (room <= 0 || orders.length >= caps.max_orders_per_bar) break;
      let slice = stake < byWeight ? stake : byWeight;
      if (cash < slice) slice = cash;
      if (slice === 0n || slice < BigInt(fees.min_notional_quote_units)) break;
      orders.push({ side: 'buy', symbol, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS });
      cash -= slice;
      room--;
    }
    return orders;
  },
});
