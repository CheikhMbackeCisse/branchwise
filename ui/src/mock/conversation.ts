/**
 * MOCK. The sidebar entries and one conversation, as on the reference screen.
 * The model's sentences are written by hand here; in the wired app they come
 * from ui/src/llm/prose.ts, checked by the guard, or from its template.
 */
import type { Ref } from '../../../engine/types'
import type { Turn } from '../model/conversation'
import { ref } from './domain'
import { provedResult, userPlanCalm, userPlanRefuted } from './results'

export interface SidebarEntry {
  readonly id: string
  readonly title: string
}

export const projects = [
  { id: 'my-money', title: 'My money', icon: 'folder' as const },
  { id: 'school-year', title: 'School year', icon: 'folder' as const },
  { id: 'documents', title: 'Documents', icon: 'file' as const, count: 7 },
]

export const pinned: SidebarEntry[] = [
  { id: 'two-loans', title: 'Two loans, variable pay' },
  { id: 'solar-battery', title: 'Solar battery, rainy season' },
]

export const recent: SidebarEntry[] = [
  { id: 'exams', title: 'Exams in five weeks' },
  { id: 'shop-stock', title: 'Shop stock before the holiday' },
  { id: 'clinic', title: 'Clinic supply before delivery' },
  { id: 'rent', title: 'Rent or stay one more year' },
]

export const profile = { initials: 'CC', name: 'Cheikh Cissé', plan: 'Free plan', language: 'Français' }

const failRef: Ref = ref('default_if')

export const twoLoans: readonly Turn[] = [
  {
    kind: 'user',
    text: 'Moto loan of 500 000 at 14%, and 180 000 I owe my cousin, no interest. I earn about 250 000 a month but some months it drops. Charges around 150 000. Should I throw everything at the debt, or keep money aside first?',
  },
  { kind: 'assistant', text: 'One thing decides this answer. You said some months it drops. How far down, and how long?' },
  { kind: 'user', text: 'A third, for two months', short: true },
  {
    kind: 'answer',
    answer: { proved: provedResult, yourPlan: { refuted: userPlanRefuted, calm: userPlanCalm } },
    prose: {
      source: 'model',
      heading: 'Keep money aside first. Two months slower, and provable.',
      body: [
        'Throwing everything at the debt clears it in 17 months, but only if the drop never comes. I tested that plan against the drop landing in every month it could land in. It fails in month 7 ',
        { ref: failRef },
        ', and there is no way back.',
      ],
    },
  },
]

export const followUp = {
  question: 'One more thing would tighten this. Do you have anything you could not stop paying?',
  options: ['School fees', 'Rent', 'Nothing fixed'],
}
