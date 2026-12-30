import { expect, test } from 'vitest';
import { currentPeriod, currentRange, periodOf, rangeOf } from './period.js';

test('semana actual de Bolivia: lunes a domingo, con límites de medianoche, mes y año', () => {
  const week = iso => currentRange(new Date(iso));
  const dec21 = { desde: '2026-12-21', hasta: '2026-12-27' };
  expect(week('2026-12-21T04:00:00Z')).toEqual(dec21); // lunes 00:00 en La Paz
  expect(week('2026-12-28T03:59:59Z')).toEqual(dec21); // domingo 23:59, aunque en UTC ya es lunes
  expect(week('2026-12-28T04:00:00Z')).toEqual({ desde: '2026-12-28', hasta: '2027-01-03' });
  expect(week('2027-01-01T04:00:00Z')).toEqual({ desde: '2026-12-28', hasta: '2027-01-03' }); // cruza mes y año
  expect(week('2027-01-04T12:00:00Z')).toEqual({ desde: '2027-01-04', hasta: '2027-01-10' });
  expect(week('2028-02-29T12:00:00Z')).toEqual({ desde: '2028-02-28', hasta: '2028-03-05' }); // año bisiesto
  expect(currentPeriod(new Date('2026-12-28T03:59:59Z'))).toEqual({ vista: 'semana', fecha: '2026-12-27' });
});
test('día, semana y mes se reconocen por el rango que generan', () => {
  for (const [vista, fecha, desde, hasta] of [['dia', '2026-12-30', '2026-12-30', '2026-12-30'], ['semana', '2026-12-30', '2026-12-28', '2027-01-03'], ['mes', '2026-12-30', '2026-12-01', '2026-12-31'], ['mes', '2027-02-15', '2027-02-01', '2027-02-28']]) {
    expect(rangeOf(vista, fecha)).toEqual({ desde, hasta });
    expect(periodOf({ desde, hasta })).toEqual({ vista, fecha: desde });
  }
});
