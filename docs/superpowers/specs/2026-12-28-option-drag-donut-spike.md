# Option+drag donut: spike results

Run on the user's Mac (one screen), branch `spike/donut-drag` (never merged).

| Question | Result |
|---|---|
| Detect button, Option and file drag from another app | Pass: polling every 50 ms with `NSEvent::pressedMouseButtons`, `NSEvent::modifierFlags_class` and the drag pasteboard `changeCount`. No global monitor needed |
| Permission prompts | None (release build opened with `open`) |
| File paths during the drag | Pass: `propertyListForType(NSFilenamesPboardType)`. Non-file drags give an empty list |
| Transparent non-activating window receives the drop | Pass; Finder keeps focus |
| Full-screen Finder window | Failed with a plain window; pass after converting to a panel with `tauri-nspanel` 2.1 |
| Two screens | Not tested: only one screen available |
| Transparent in release build | Pass |

## What the build needs

- Create the window hidden at startup, then `to_panel`: level `Status`, style mask `nonactivating_panel`, collection behaviour `can_join_all_spaces` + `full_screen_auxiliary`, `can_become_key_window: false`. Show and hide through the panel.
- `tauri_panel!` imports AppKit names, so it lives in its own module.
- Drop event positions arrive in logical points relative to the window, although typed as `PhysicalPosition`. Do not divide by `devicePixelRatio`.
