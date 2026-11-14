import test from 'node:test';
import assert from 'node:assert/strict';
import { validateScenario } from '../src/utils/validation.js';
import { pressureToKpa, airflowToCms, normalizeFuel } from '../src/utils/normalization.js';

const almostEqual = (a,b) => assert.ok(Math.abs(a-b) < 1e-6, `${a} !== ${b}`);
test('canonicalizes gravity, oxygen mole fraction, pressure and airflow', () => {
  const scenario = validateScenario({
    gravity: ' Micro-G ', oxygenPct: { value: 0.21, unit: 'fraction' },
    pressureKpa: 1, pressureUnit: 'atm', airflowCms: { value: 0.5, unit: 'm/s' },
    fuel: ' n-Dodecane ',
  });
  assert.equal(scenario.gravity, 'microgravity');
  assert.equal(scenario.oxygenPct, 21);
  almostEqual(scenario.pressureKpa, 101.325);
  assert.equal(scenario.airflowCms, 50);
  assert.equal(scenario.fuel, 'n-dodecane');
});
test('converts pressure and airflow correctly', () => {
  almostEqual(pressureToKpa(1, 'bar'), 100);
  almostEqual(pressureToKpa(14.6959488, 'psi'), 101.325);
  almostEqual(airflowToCms(100, 'mm/s'), 10);
});
test('does not merge different fuels', () => {
  assert.notEqual(normalizeFuel('cotton fabric'), normalizeFuel('cotton'));
});
test('rejects invalid physical ranges, numbers, unknown fields and units', () => {
  for (const scenario of [
    { oxygenPct: 120 }, { pressureKpa: -0.01 }, { pressureKpa: '1' },
    { oxygenPct: Number.NaN }, { pressureKpa: { value: 1, unit: 'gallons' } },
    { oxygenPct: { value: 1.5, unit: 'fraction' } }, { oxygenPct: 21, foo: true },
    { gravity: '' }, {}, { airflowUnit: 'm/s' },
  ]) assert.throws(() => validateScenario(scenario));
});
