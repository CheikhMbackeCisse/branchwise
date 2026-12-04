# UI reference

These files are the source of truth for the look of Branchwise.

- `workspace-desktop.html` and `workspace-desktop.png`: the workspace at desktop width.
- `workspace-phone.html` and `workspace-phone.png`: the workspace under 900px wide.
- `brand-sheet.html` and `brand-sheet.png`: colours, type and usage rules.

They are plain HTML with inline styles, so every colour, size and spacing value can be read directly from them. Build the interface from them; do not redesign or substitute a component library's look.

The tokens are listed in `.kiro/steering/interface.md`.

Do not edit these files. If the design changes, it changes here first.
