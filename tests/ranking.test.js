import test from 'node:test';
import assert from 'node:assert/strict';
import { compareCondition, rankExperiments } from '../src/services/ranking.service.js';
import { analyzeCoverage } from '../src/services/coverage.service.js';

const experiment = (id, conditions) => ({ id, conditions, dataType: 'experiment' });
test('numeric match occurs at tolerance boundary', () => {
  assert.equal(compareCondition('oxygenPct', 30, 32).status, 'match');
  assert.equal(compareCondition('oxygenPct', 30, 32.01).status, 'outside');
});
test('missing evidence stays unknown, unlike outside tolerance', () => {
  assert.equal(compareCondition('pressureKpa', 100, null).status, 'unknown');
  assert.equal(compareCondition('pressureKpa', 100, 200).status, 'outside');
});
test('ranking scores requested fields, not record row counts', () => {
  const records = [experiment('b', { gravity: 'microgravity', oxygenPct: 21 }),
    experiment('a', { gravity: 'microgravity', oxygenPct: 30 })];
  const ranks = rankExperiments(records, { gravity: 'microgravity', oxygenPct: 30 });
  assert.equal(ranks[0].experiment.id, 'a');
  assert.equal(ranks[0].score, 100);
  assert.equal(ranks[1].score, 50);
});
test('coverage finds combination gap with individually represented conditions', () => {
  const scenario = { gravity: 'earth', fuel: 'fabric' };
  const catalog = [experiment('a', { gravity: 'earth', fuel: 'paper' }),
    experiment('b', { gravity: 'microgravity', fuel: 'fabric' })];
  const c = analyzeCoverage(catalog, scenario);
  assert.deepEqual(c.fieldsWithoutMatches, []);
  assert.equal(c.combinationGap, true);
  assert.equal(c.status, 'combination-gap');
});
test('coverage identifies individual absent values and simulation-only support', () => {
  const catalog = [experiment('one', { fuel: 'cotton', oxygenPct: null }),
    { ...experiment('two', { fuel: 'fabric', oxygenPct: 30 }), dataType: 'simulation' }];
  const c = analyzeCoverage(catalog, { fuel: 'cotton', oxygenPct: 50 });
  assert.deepEqual(c.fieldsWithoutMatches, ['oxygenPct']);
  const s = analyzeCoverage(catalog, { oxygenPct: 30 });
  assert.equal(s.fields[0].experimentalMatches, 0);
  assert.equal(s.fields[0].simulationMatches, 1);
});
