/**
 * A small valid domain the loader tests mutate. It names no shipped domain:
 * a level, a list of items that shrink when paid, one shock.
 */
export function tinyDomain(): Record<string, unknown> {
  return {
    id: 'tiny',
    version: 1,
    title: 'Tiny',
    question: 'Can every item reach zero?',
    step: { unit: 'step', horizon: 4, order: 'move_then_shock' },
    position_schema: {
      level: { type: 'money', label: 'Level', required: true },
      gain: { type: 'money', label: 'Gain', default: 10 },
      items: {
        type: 'list',
        label: 'Items',
        min: 1,
        max: 2,
        item: {
          size: { type: 'money', label: 'Size', required: true },
          rate: { type: 'rate', label: 'Rate', default: 0, max: 0.3 },
        },
      },
    },
    state: [
      { path: 'level', bucket: 1, round: 'down' },
      { path: 'items[].size', bucket: 1, round: 'up' },
    ],
    definitions: [{ id: 'spare', rule: 'r_spare', value: 'gain - shock.dip.amount * shock.dip.active' }],
    goal: { id: 'done', label: 'Done', rule: 'r_goal', when: 'every(items, d => d.size == 0)' },
    ruin: { id: 'broke', label: 'Broke', rule: 'r_ruin', when: 'level + spare < 0' },
    moves: [
      { id: 'pay', label: 'Pay', rule: 'r_pay', effect: ['add(level, spare)', 'transfer(max(0, spare), level, items[].size, d => d.rate)'] },
      { id: 'keep', label: 'Keep', rule: 'r_keep', effect: ['add(level, spare)'] },
    ],
    adversary: {
      label: 'the world',
      declared_by_user: true,
      shocks: [
        {
          id: 'dip',
          label: 'A dip',
          rule: 'r_dip',
          times: { default: 1, max: 2 },
          lasts: { default: 1, max: 1 },
          from_step: { default: 0 },
          params: { amount: { type: 'money', default: 5 } },
        },
      ],
    },
    accrual: { rule: 'r_acc', effect: ['add(items[].size, items[].size * items[].rate / 12)'] },
    evaluation: { rule: 'r_eval', label: 'Score', terms: [{ id: 'lvl', label: 'level', value: 'level', weight: 1 }] },
    readings: {
      favourable: { label: 'F', rule: 'r_f', verdict: { win: 'Done in {steps} steps.', ruin: 'Broke in {steps}.', frontier: 'Open after {steps}.' } },
      typical: { label: 'T', rule: 'r_t', verdict: { win: 'Done in {steps} steps.', ruin: 'Broke in {steps}.', frontier: 'Open after {steps}.' } },
      guaranteed: { label: 'G', rule: 'r_g', verdict: { win: 'Done in at most {steps} steps, guaranteed.', ruin: 'No guarantee: broke by {steps}.', frontier: 'No guarantee after {steps}.' } },
    },
    adjustable: [{ id: 'gain', label: 'gain', rule: 'r_adj', direction: 'up', granularity: 1, max: 100 }],
    readout: {
      metric: { of: 'steps_to_goal', label: 'steps', rule: 'r_goal' },
      tight_point: { of: 'level', take: 'min', label: 'lowest level', rule: 'r_low' },
    },
    rules: ['r_spare', 'r_goal', 'r_ruin', 'r_pay', 'r_keep', 'r_dip', 'r_acc', 'r_eval', 'r_f', 'r_t', 'r_g', 'r_adj', 'r_low'].map((id) => ({ id, text: `text of ${id}` })),
  }
}

export const text = (d: unknown): string => JSON.stringify(d, null, 2)

export const tinyPosition = { level: 20, gain: 10, items: [{ size: 25, rate: 0.12 }, { size: 8 }] }
