# Option+drag donut: design

**Why:** compress or convert files straight from Finder without opening the CrispPress window. Inspired by [Filee](https://github.com/KnifeLemon/Filee).

**Platform:** macOS only (min 11.0). Windows, Linux and web mode are unchanged.

## Behaviour

1. CrispPress is running (main window open, or only its menu bar icon).
2. The user drags one or more files in Finder while holding **Option**. Option may be pressed before or during the drag.
3. A donut appears centred on the cursor, on the screen the cursor is on (shifted inward near a screen edge), without taking focus from Finder.

```
           JPG
   Pas 3x4      PNG
          ( x )
   Kompres      WebP
           PDF
```

4. Dropping on a slice processes every dragged file. Dropping on the centre does nothing. Releasing the mouse outside the donut hides it and Finder handles the drag as usual.
5. Once shown, the donut stays until the drag ends, even if Option is released.
6. After a drop, the donut shows progress ("2/5"), then a short result (files done, space saved, failures by name) and fades after about 2.5 s. A failure stays until clicked. A new drag while files are still processing shows the slices again, and the new files join the queue.

## Slices

All use the Balanced preset from `shared/types.ts`, at original size unless stated.

| Slice | Result |
|---|---|
| JPG, PNG, WebP | convert to that format |
| PDF | one PDF per image |
| Pas 3x4 | JPG, 3x4 cm at 300 DPI, automatic centre crop |
| Kompres | same format as the source; HEIC becomes JPG, PSD and SVG become PNG. If the result is not smaller, nothing is written and the donut says so |

Accepted input: the image types the app already opens (including HEIC, PSD, SVG). PDF input and folders are skipped and named in the result.

## Output

Saved next to the original as `name-crisp.ext`, then `name-crisp 2.ext` and so on. An existing file is never overwritten. The original is never changed. If the folder is read-only, that file is reported as failed.

## Menu bar

Closing the main window now hides it and leaves the app running. Menu bar icon: **Open CrispPress**, **Donut enabled** (on by default, remembered across restarts), **Quit**. Cmd+Q still quits. Clicking the Dock icon reopens the window.

## Step one: throwaway spike

Nothing else is built until this passes on the user's Mac. It answers, with no real UI:

1. Can the app see, while another app is in front, that the mouse button is down, Option is held and files are being dragged? First try polling the current mouse buttons, modifier flags and the drag pasteboard change count (expected to need no permission; unverified). Second try a global event monitor.
2. Does macOS ask for Accessibility or pasteboard permission?
3. Can file paths be read from the drag pasteboard during the drag?
4. Does a transparent, non-activating window shown mid-drag receive the drop, with paths and drop position, while Option (copy operation) is held?
5. Does it work across two screens and over a full-screen Finder window?
6. Is the window still transparent in a release build?

**If it fails:** needing one permission is acceptable (the menu bar menu then explains how to grant it). If the drop cannot be received, stop and come back to choose between a Swift helper and a shortcut.

## Parts

| Part | Job |
|---|---|
| `src-tauri/src/donut/drag_watch.rs` | macOS: watch for Option+file drag, emit start (cursor, paths) and end |
| `src-tauri/src/donut/window.rs` | create, position, show and hide the donut window |
| `src-tauri/src/donut/run.rs` | read paths, call `compress_image_bytes` one file at a time, write outputs, report progress |
| `src-tauri/src/donut/naming.rs` | pure output-path rule, unit tested |
| `src/donut/` | React donut: slices, hit test by angle (unit tested), slice to options, result view |
| `src-tauri/src/lib.rs` | menu bar icon, hide-on-close, start the watcher, new command |
| `tauri.conf.json`, capabilities | `donut` window, `macOSPrivateApi` |

The options are built in TypeScript from `DEFAULT_OPTIONS`, so presets have one source. The main window keeps `dragDropEnabled: false`; only the donut window uses native file drop.

Likely new dependencies: Tauri features `tray-icon` and `macos-private-api`, `objc2-app-kit`, and [tauri-nspanel](https://github.com/ahkohd/tauri-nspanel) if the spike shows a normal window steals focus.

## Constraints

`macOSPrivateApi` rules out the Mac App Store.

## Non-goals

Using the main window's current settings, editing slices, custom presets, manual crop from the donut, combined multi-page PDF, PDF input, folders, launch at login, other modifier keys.

## Approaches

1. **Inside CrispPress (chosen):** one app, reuses the engine. Needs some native macOS code, and the riskiest part is unproven until the spike.
2. **Separate Swift helper:** most native feel, but two apps, duplicated options and an engine that needs a command line.
3. **Global shortcut on the Finder selection:** simplest, but no drag, and needs permission to read Finder's selection.

## Left to the builder

Donut size, colours, icons and animation; poll interval; drag distance before showing.
