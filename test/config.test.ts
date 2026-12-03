import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { deepMerge, loadConfig, validateConfig } from '../src/config.ts';
import type { ScannerConfig } from '../src/types.ts';
import { config } from './fixtures.ts';

const defaultPath = fileURLToPath(new URL('../config/default.json', import.meta.url));

test('objects merge key by key and arrays are replaced', () => {
  const merged = deepMerge({ dte: { min: 35, max: 45 }, tags: ['a'] }, { dte: { min: 37 }, tags: ['b', 'c'] });
  assert.deepEqual(merged, { dte: { min: 37, max: 45 }, tags: ['b', 'c'] });
});

test('the committed defaults load and pass validation', () => {
  const cfg = loadConfig(defaultPath);
  assert.ok(cfg.delta.min < cfg.delta.max);
  assert.ok(cfg.width.min <= cfg.width.max);
});

test('a local file that does not exist is not an error', () => {
  assert.deepEqual(loadConfig(defaultPath, '/nonexistent/local.json'), loadConfig(defaultPath));
});

test('nonsense is rejected', () => {
  assert.throws(() => validateConfig(config({ delta: { min: 0.3, max: 0.2 } })), /delta/);
  assert.throws(() => validateConfig(config({ delta: { min: 0.15, max: 0.5 } })), /delta/);
  assert.throws(() => validateConfig(config({ dte: { min: 45, max: 37 } })), /dte/);
  assert.throws(() => validateConfig(config({ width: { min: 0, max: 10 } })), /width/);
  assert.throws(() => validateConfig(config({ width: { min: 11, max: 10 } })), /width/);
  assert.throws(() => validateConfig(config({ maxLegSpreadPct: 0 })), /maxLegSpreadPct/);
});

test('a display time zone that is not one is rejected, and the committed default is accepted', () => {
  const base = config();
  assert.doesNotThrow(() => validateConfig({ ...base, display: { timeZone: 'Europe/London' } }));
  assert.throws(() => validateConfig({ ...base, display: { timeZone: 'Mountain' } }), /display\.timeZone/);
});

test('the funnel settings are checked', () => {
  const base = config();
  assert.doesNotThrow(() => validateConfig({ ...base, universe: { minLiquidityRating: 0, maxNames: 1 } }));
  assert.throws(() => validateConfig({ ...base, universe: { minLiquidityRating: 6, maxNames: 10 } }), /minLiquidityRating/);
  assert.throws(() => validateConfig({ ...base, universe: { minLiquidityRating: 4, maxNames: 0 } }), /maxNames/);
  assert.throws(() => validateConfig({ ...base, universe: { minLiquidityRating: 4, maxNames: 2.5 } }), /maxNames/);
});

test('the rate must be an annual fraction, not a percent', () => {
  const base = config();
  assert.doesNotThrow(() => validateConfig({ ...base, strikeSelection: { ...base.strikeSelection, rate: 0.039 } }));
  assert.throws(() => validateConfig({ ...base, strikeSelection: { ...base.strikeSelection, rate: 3.9 } }), /strikeSelection\.rate/);
});

test('the report\'s starting filters are checked: known names, numbers, nothing negative', () => {
  const base = config();
  const withFilters = (filters: Record<string, unknown>) => ({ ...base, display: { ...base.display, filters } }) as unknown as ScannerConfig;
  assert.doesNotThrow(() => validateConfig(withFilters({ minIvPercentile: 30, maxLegSpread: 20 })));
  assert.doesNotThrow(() => validateConfig(base), 'no filters at all is the usual case');
  assert.throws(() => validateConfig(withFilters({ minIvPercentil: 30 })), /display\.filters\.minIvPercentil/);
  assert.throws(() => validateConfig(withFilters({ minPop: '70' })), /minPop must be a number/);
  assert.throws(() => validateConfig(withFilters({ minReturn: -5 })), /minReturn must be a number/);
  assert.doesNotThrow(() => validateConfig(withFilters({ maxIvPercentile: 95, minLegActivity: 25 })), 'every filter the page has can start from the config');
  assert.throws(() => validateConfig(withFilters({ maxIvPercentile: 150 })), /maxIvPercentile is a percentile/);
});

test('spread-book\'s URL, when set, must be a full http(s) or file URL', () => {
  const base = config();
  const withBook = (spreadBookUrl: unknown) => ({ ...base, display: { ...base.display, spreadBookUrl } }) as unknown as ScannerConfig;
  assert.doesNotThrow(() => validateConfig(base), 'no URL, no button');
  assert.doesNotThrow(() => validateConfig(withBook('https://spreads.example.com/')));
  assert.doesNotThrow(() => validateConfig(withBook('file:///home/someone/spread-book/reports/index.html')));
  assert.throws(() => validateConfig(withBook('spreads.example.com')), /display\.spreadBookUrl/);
  assert.throws(() => validateConfig(withBook('javascript:alert(1)')), /display\.spreadBookUrl/);
});

test('display.tickets, when set, is a boolean', () => {
  const base = config();
  const withTickets = (tickets: unknown) => ({ ...base, display: { ...base.display, tickets } }) as unknown as ScannerConfig;
  assert.doesNotThrow(() => validateConfig(withTickets(true)));
  assert.doesNotThrow(() => validateConfig(withTickets(false)));
  assert.throws(() => validateConfig(withTickets('yes')), /display\.tickets/);
});
