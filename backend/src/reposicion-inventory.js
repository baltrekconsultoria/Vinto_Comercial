// Cálculo exacto del estado de inventario con enteros (sin coma flotante): no hay redondeo previo.
// jabas_góndola = packs / packs_por_jaba; total = jabas_góndola + jabas_almacén.
// CRÍTICO: total <= mínimo. BAJO: mínimo < total <= punto medio. SUFICIENTE: por encima. Sin mínimo o máximo: SIN_PARAMETROS.
const decimal = /^(\d+)(?:\.(\d{1,2}))?$/;
export const scaled = value => { const m = decimal.exec(String(value)); if (!m) throw new TypeError('decimal inválido'); return BigInt(m[1]) * 100n + BigInt((m[2] ?? '').padEnd(2, '0')); };
const fixed4 = (numerator, denominator) => { const q = (numerator * 20000n / denominator + 1n) / 2n; const whole = q / 10000n, frac = (q % 10000n).toString().padStart(4, '0'); return `${whole}.${frac}`; };
export function computeInventory({ packs, crates, packsPerCrate, min = null, max = null }) {
  const p = scaled(packs), c = scaled(crates), k = scaled(packsPerCrate);
  if (k <= 0n) throw new RangeError('packs por jaba debe ser positivo');
  const left = p * 100n + c * k; // total real × (100 × k)
  const cratesShelf = fixed4(p, k), total = fixed4(left, 100n * k);
  let inventory = 'SIN_PARAMETROS';
  if (min !== null && max !== null) {
    const mn = scaled(min), mx = scaled(max);
    inventory = left <= mn * k ? 'CRITICO' : 2n * left <= (mn + mx) * k ? 'BAJO' : 'SUFICIENTE';
  }
  return { cratesShelf, total, inventory };
}
