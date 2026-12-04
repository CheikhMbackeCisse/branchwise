# Interface rules

The screens are already designed. `ui-reference/workspace-desktop.html`,
`ui-reference/workspace-phone.html` and `ui-reference/brand-sheet.html` are the
reference, with matching PNGs. Lift the tokens, the spacing and the markup from
them. Do not invent a different look, and do not reach for a component library's
defaults.

## Tokens

| Token | Value | Used for |
| --- | --- | --- |
| ink | `#15201B` | all body text, dark buttons |
| ink-soft | `#283630` | secondary text that must still read easily |
| grey | `#5B6B64` | labels, captions |
| grey-light | `#8A948F` | placeholders only |
| line | `#D3D9D6` | borders and rules inside content |
| line-soft | `#E2E5E4` | panel edges |
| shell | `#F4F5F5` | the page behind the panels |
| surface | `#FFFFFF` | chat and side panel |
| bubble | `#F1F3F2` | user messages |
| navy | `#01497C` | structure, links, the payment phase |
| teal | `#48929B` | proved, as a fill |
| teal-text | `#1C4C52` | proved, as words |
| orange | `#F18F01` | a shock, as a fill |
| orange-text | `#8A4F00` | a shock, as words |

Radius 8 on controls, 12 to 14 on panels. Border width 1.

## Type

IBM Plex Sans for everything, IBM Plex Mono for every figure, with
`font-variant-numeric: tabular-nums` so columns line up.

| Role | Size / weight |
| --- | --- |
| answer heading | 24 / 600, letter-spacing -0.02em |
| headline figure | 38 to 44 / 600 mono, letter-spacing -0.03em |
| body | 15.5 / 400, line-height 1.6 |
| secondary | 14.5 / 400 |
| caption | 12.5 to 13 / 400 |

Never set body text below 14.5. The earlier draft failed because greys were too
pale, not because text was too small.

## What this interface does not do

These were tried and rejected. Do not reintroduce them.

- No pill badges with uppercase letter-spaced labels.
- No tinted card backgrounds to signal good or bad. Colour goes on a word, a
  small square, or a bar, never on a panel.
- No coloured or filled table headers. Hairline rules only.
- No gradients, no shadows except the one on the profile menu, no emoji.
- No em dashes, anywhere, in any copy.
- No caption line above a heading.

## Layout

Three panels: sidebar 252, conversation flexible, side panel 440, with a drag
handle between the last two. Each panel has its own collapse control in its own
header. Scrollbars are 7px; the tab strip has none.

The side panel holds one thing per tab. Its header is the zone title `Overview`
plus the export, widen and close controls, then the tab strip, then the content.
Tabs close with an x and the plus opens a new one.

Under 900px wide the sidebar becomes a drawer and the side panel becomes a full
screen view reached from the top bar. The composer keeps all four controls:
attach, stance, dictate, send.

## Copy

Short sentences. The verdict is a sentence, not a label: "Keep money aside
first. Two months slower, and provable." Figures carry their unit. The
disclaimer under the composer is lowercase.
