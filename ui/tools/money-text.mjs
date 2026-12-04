/**
 * For the browser checks: how a person types the sample's raw values. Digit
 * strings only. The app's own conversion is src/state/money.ts; these checks
 * type text and read the engine's answer, so they do not share its code.
 */

/** 1500000 at 2 places is "15000"; 1500050 is "15000.50". */
export function minorToMoneyText(n, places) {
  const s = String(Math.abs(n)).padStart(places + 1, '0')
  const whole = s.slice(0, s.length - places)
  const fraction = s.slice(s.length - places)
  return `${n < 0 ? '-' : ''}${/^0*$/.test(fraction) ? whole : `${whole}.${fraction}`}`
}

/** "0.199" is "19.9"; "0.08" is "8". */
export function decimalToPercentText(text) {
  const [whole = '0', fraction = ''] = text.split('.')
  const f = fraction.padEnd(2, '0')
  const int = `${whole}${f.slice(0, 2)}`.replace(/^0+(?=\d)/, '')
  const rest = f.slice(2).replace(/0+$/, '')
  return rest === '' ? int : `${int}.${rest}`
}
