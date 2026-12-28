# Option+drag Donut Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hold Option while dragging files in Finder, drop on a donut slice, and get the converted file next to the original.

**Architecture:** A Rust thread polls mouse, modifier and drag-pasteboard state and shows a second transparent window at the cursor. That window is a small React page that receives the native file drop, builds options from `DEFAULT_OPTIONS`, and calls one Tauri command per file. Task 1 is a spike that proves the macOS behaviour; nothing else starts until it passes.

**Tech Stack:** Tauri 2.13, Rust (`objc2` 0.6, `objc2-app-kit` 0.3, `objc2-foundation` 0.3, `tauri-nspanel` 2.1), React 19, `node:test` via `tsx`.

**Spec:** `docs/superpowers/specs/2026-12-28-option-drag-donut-design.md`

## Global Constraints

- macOS only, minimum 11.0. All donut Rust code is `#[cfg(target_os = "macos")]` except pure modules; Windows, Linux and web mode behave as before.
- The main window keeps `dragDropEnabled: false`.
- Existing files are never overwritten; originals are never changed.
- Output names: `name-crisp.ext`, then `name-crisp 2.ext`.
- UI copy is English: `Open CrispPress`, `Donut enabled`, `Quit`.
- Slices are a data array, so profiles can be added later. No profiles, settings screen or flip side in this version.

## Review Focus

- Mouse release reaches the poller before the drop reaches the webview: the drop must still be processed (Task 4).
- Option held while dragging something that is not a file (text, a window, a selection box): no donut (Task 3).
- Second screen with a different scale factor, or cursor at a screen edge: donut fully visible under the cursor (Task 3, Task 1).
- Upper-case extensions (`IMG_1.HEIC`): treated like lower-case (Task 5).
- Source on a read-only volume, or file gone before processing: that file fails by name, the rest continue (Tasks 2, 5).

## File Structure

| File | Responsibility |
|---|---|
| `src-tauri/src/donut/mod.rs` | module root, `setup(app)`, commands |
| `src-tauri/src/donut/naming.rs` | write output without overwriting (pure) |
| `src-tauri/src/donut/drag_watch.rs` | drag state machine (pure) and macOS polling |
| `src-tauri/src/donut/window.rs` | donut window and clamped placement |
| `src-tauri/src/donut/run.rs` | process one file |
| `src-tauri/src/donut/tray.rs` | menu bar icon, enabled flag |
| `donut.html`, `src/donut/{main,Donut}.tsx` | donut page |
| `src/donut/{slices,hit}.ts` | slice data, job building, hit test (pure) |

---

### Task 1: Spike (throwaway, gate for everything else)

**Files:** anything, on branch `spike/donut-drag` cut from the current branch. Never merged.

**Interfaces:**
- Produces: `docs/superpowers/specs/2026-12-28-option-drag-donut-spike.md` (answers, committed on the feature branch) used by Tasks 3 and 4.

- [ ] **Step 1: Branch.** `git switch -c spike/donut-drag`
- [ ] **Step 2: Poller.** A thread that every 50 ms runs on the main thread (`app.run_on_main_thread`) and logs changes of: `NSEvent::pressedMouseButtons() & 1`, `NSEvent::modifierFlags_class().contains(NSEventModifierFlags::Option)`, `changeCount()` of `NSPasteboard::pasteboardWithName(NSPasteboardNameDrag)`, and on change `propertyListForType(NSFilenamesPboardType)` (see `wry-0.58.2/src/wkwebview/drag_drop.rs` for decoding the paths).
- [ ] **Step 3: Window.** When button + Option + new change count: show a `WebviewWindowBuilder` window `donut` (320x320, `transparent(true)`, `decorations(false)`, `always_on_top(true)`, `focused(false)`, `focusable(false)`, `shadow(false)`, `accept_first_mouse(true)`, `visible_on_all_workspaces(true)`) at `app.cursor_position()`. Its page logs `getCurrentWebview().onDragDropEvent` payloads. Needs `macos-private-api` (Cargo feature and `app.macOSPrivateApi: true`), a capability for window `donut`, and `donut.html` in `build.rolldownOptions.input`.
- [ ] **Step 4: Run** `npm run tauri:dev`. The user drags files from Finder; record pass/fail for each of the spec's six questions. Question 6 uses `npm run tauri:build`.
- [ ] **Step 5: Fallbacks, only for what failed.** Detection fails: try `NSEvent::addGlobalMonitorForEventsMatchingMask_handler` (feature `block2`). Focus is stolen, or no window over full-screen Finder: convert the window with `tauri-nspanel = "2.1"` (non-activating panel) and repeat Step 4.
- [ ] **Step 6: Record** the answers, the permission prompts seen, whether `focusable(false)` still receives drops, and whether `nspanel` is needed. Return to the feature branch and commit that file.

**Gate:** if drops cannot be received, or detection needs more than one permission, stop and go back to the user. If the answers change interfaces below, update this plan first.

---

### Task 2: Output writing

**Files:** Create `src-tauri/src/donut/{mod.rs,naming.rs}`; modify `src-tauri/src/lib.rs` (`mod donut;`).

**Interfaces:**
- Produces: `pub fn write_new(source: &Path, ext: &str, bytes: &[u8]) -> std::io::Result<PathBuf>`

- [ ] **Step 1: Failing tests** in `naming.rs`, each in its own temp dir:

```rust
#[test]
fn numbers_instead_of_overwriting() {
    let src = dir.join("foto.jpg");
    assert_eq!(write_new(&src, "jpg", b"a").unwrap(), dir.join("foto-crisp.jpg"));
    assert_eq!(write_new(&src, "jpg", b"b").unwrap(), dir.join("foto-crisp 2.jpg"));
    assert_eq!(std::fs::read(dir.join("foto-crisp.jpg")).unwrap(), b"a");
}

#[test]
fn keeps_inner_dots() {
    assert_eq!(write_new(&dir.join("a.b.png"), "webp", b"x").unwrap(), dir.join("a.b-crisp.webp"));
}

#[test]
fn missing_folder_is_an_error() {
    assert!(write_new(Path::new("/no/such/dir/a.png"), "png", b"x").is_err());
}
```

- [ ] **Step 2:** `cargo test --lib --manifest-path src-tauri/Cargo.toml naming` fails (not defined).
- [ ] **Step 3: Implement** with `OpenOptions::new().write(true).create_new(true)`, advancing the number on `AlreadyExists` only.
- [ ] **Step 4:** Same command passes (3 tests).
- [ ] **Step 5: Commit** `Add non-overwriting output writer for the donut`

---

### Task 3: Drag watcher and donut window

**Files:** Create `src-tauri/src/donut/{drag_watch.rs,window.rs}`, `src-tauri/capabilities/donut.json`; modify `donut/mod.rs`, `lib.rs`, `Cargo.toml`, `tauri.conf.json`.

**Interfaces:**
- Produces:
  - `pub struct Sample { pub button_down: bool, pub option: bool, pub change_count: isize }`
  - `pub enum Signal { Start, End }`
  - `pub struct DragTracker` with `pub fn new(change_count: isize) -> Self` and `pub fn step(&mut self, s: Sample) -> Option<Signal>`
  - `pub fn clamp_origin(cursor: (f64, f64), size: (f64, f64), area: (f64, f64, f64, f64)) -> (f64, f64)` (area is x, y, width, height; returns top-left)
  - Events to window `donut`: `donut:drag-started` (no payload), `donut:drag-ended` (no payload)
  - `donut::setup(app: &tauri::App) -> tauri::Result<()>`; `pub static ENABLED: AtomicBool` (default true)

- [ ] **Step 1: Failing tests.**

```rust
fn s(button_down: bool, option: bool, change_count: isize) -> Sample { Sample { button_down, option, change_count } }

#[test]
fn starts_once_and_survives_releasing_option() {
    let mut t = DragTracker::new(1);
    assert_eq!(t.step(s(true, true, 2)), Some(Signal::Start));
    assert_eq!(t.step(s(true, false, 2)), None);
    assert_eq!(t.step(s(false, false, 2)), Some(Signal::End));
}

#[test]
fn option_pressed_mid_drag_starts() {
    let mut t = DragTracker::new(1);
    assert_eq!(t.step(s(true, false, 2)), None);
    assert_eq!(t.step(s(true, true, 2)), Some(Signal::Start));
}

#[test]
fn option_drag_without_new_pasteboard_content_is_ignored() {
    let mut t = DragTracker::new(1);
    assert_eq!(t.step(s(true, true, 1)), None);
    // a finished drag must not count for the next one
    t.step(s(true, false, 2));
    t.step(s(false, false, 2));
    assert_eq!(t.step(s(true, true, 2)), None);
}

#[test]
fn origin_is_centred_then_kept_on_screen() {
    let area = (1440.0, 0.0, 1920.0, 1080.0);
    assert_eq!(clamp_origin((2000.0, 500.0), (320.0, 320.0), area), (1840.0, 340.0));
    assert_eq!(clamp_origin((1441.0, 1079.0), (320.0, 320.0), area), (1440.0, 760.0));
}
```

- [ ] **Step 2:** `cargo test --lib --manifest-path src-tauri/Cargo.toml donut` fails.
- [ ] **Step 3: Implement** both pure functions, then the polling and window from the spike's findings (see `docs/superpowers/specs/2026-12-28-option-drag-donut-spike.md`: the window is a `tauri-nspanel` 2.1 panel). On `Signal::Start`, show only if `ENABLED` and the drag pasteboard yields at least one file path (this is what excludes text and window drags). `Signal::End` only emits the event; the page decides when to hide. Convert cursor and monitor coordinates to the same unit using that monitor's scale factor.
- [ ] **Step 4:** Tests pass (4 new).
- [ ] **Step 5: Commit** `Show the donut window on Option+drag`

---

### Task 4: Slices, hit test and donut page

**Files:** Create `donut.html`, `src/donut/{main.tsx,Donut.tsx,slices.ts,hit.ts,donut.test.ts}`; modify `vite.config.ts`.

**Interfaces:**
- Consumes: events from Task 3; `DEFAULT_OPTIONS`.
- Produces:
  - `type SliceId = 'jpg'|'png'|'webp'|'pdf'|'compress'|'photo'`
  - `SLICES: { id: SliceId; label: string }[]` clockwise from the top: JPG, PNG, WebP, PDF, Kompres, Pas 3x4
  - `sliceAt(x: number, y: number, size: number): SliceId | null`
  - `jobFor(slice: SliceId, path: string): { options: CompressionOptions; skipIfNotSmaller: boolean } | null`

- [ ] **Step 1: Failing tests.**

```ts
test('hit test', () => {
  const at = (x: number, y: number) => sliceAt(x, y, 320);
  assert.deepEqual(
    [at(160, 30), at(270, 95), at(270, 225), at(160, 290), at(50, 225), at(50, 95)],
    ['jpg', 'png', 'webp', 'pdf', 'compress', 'photo']
  );
  assert.equal(at(160, 160), null); // centre cancels
  assert.equal(at(5, 5), null); // corner
});

test('jobs', () => {
  assert.equal(jobFor('webp', '/a/x.png')!.options.format, 'webp');
  const photo = jobFor('photo', '/a/x.png')!.options;
  assert.deepEqual(
    [photo.format, photo.resizeMode, photo.photoWidth, photo.photoHeight, photo.photoUnit, photo.dpi, photo.cropZoom, photo.cropX, photo.cropY],
    ['jpg', 'photo', 3, 4, 'cm', 300, 1, 0.5, 0.5]
  );
  const fmt = (p: string) => jobFor('compress', p)?.options.format;
  assert.deepEqual(
    ['a.PNG', 'a.jpeg', 'a.tif', 'IMG_1.HEIC', 'a.psd', 'a.svg'].map(fmt),
    ['png', 'jpeg', 'tiff', 'jpg', 'png', 'png']
  );
  assert.equal(jobFor('compress', 'a.png')!.skipIfNotSmaller, true);
  assert.equal(jobFor('jpg', 'a.png')!.skipIfNotSmaller, false);
  assert.equal(jobFor('jpg', 'doc.pdf'), null);
  assert.equal(jobFor('jpg', 'notes.txt'), null);
});
```

- [ ] **Step 2:** `npx tsx --test src/donut/donut.test.ts` fails.
- [ ] **Step 3: Implement** `slices.ts` and `hit.ts`. Ring: outer radius `size/2`, inner radius `0.36 * size/2`, six 60° sectors with JPG centred on the top. Accepted extensions are those in the `accept` list of `src/components/DropZone.tsx` (plus png, jpg, jpeg, gif, ico), minus pdf.
- [ ] **Step 4:** Test passes.
- [ ] **Step 5: Page.** `Donut.tsx` draws the ring from `SLICES`, centre shows the file count, hovered sector is highlighted (event position is already in logical points: use it as is). On `donut:drag-ended`, hide after 300 ms unless a `drop` arrived. Drop on `null` hides without processing.
- [ ] **Step 6:** `npm run typecheck && npm run build` succeed and `dist/donut.html` exists.
- [ ] **Step 7: Commit** `Add donut page with slices and hit testing`

---

### Task 5: Processing and results

**Files:** Create `src-tauri/src/donut/run.rs`; modify `donut/mod.rs`, `lib.rs`, `src/donut/Donut.tsx`.

**Interfaces:**
- Consumes: `write_new` (Task 2), `jobFor` (Task 4), `compressor::compress_image_bytes`.
- Produces: command `donut_process_file(path: String, options: CompressionOptions, skip_if_not_smaller: bool) -> Result<FileResult, String>`, with `pub enum FileResult { Saved { output: String, saved_bytes: i64 }, NotSmaller }` serialized as `{"status":"saved","output":...,"savedBytes":...}` / `{"status":"notSmaller"}`.

- [ ] **Step 1: Failing tests** in `run.rs`, on a generated 64x64 PNG in a temp dir:
  - `converts_next_to_source`: webp options give `Saved`, `x-crisp.webp` exists, source bytes unchanged.
  - `not_smaller_writes_nothing`: a 1x1 PNG with PNG options and `skip_if_not_smaller` gives `NotSmaller`, directory still holds one file.
  - `folder_and_missing_file_fail`: both return `Err` containing the file name.
- [ ] **Step 2:** `cargo test --lib --manifest-path src-tauri/Cargo.toml run` fails.
- [ ] **Step 3: Implement** as a plain function plus a `spawn_blocking` command wrapper.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5: Page.** One sequential queue; a drop during processing appends to it, and a new drag shows the ring again. Show `n/total`, then files done, bytes saved, "Already small" count and failed or skipped names. Fade after 2.5 s; stay until clicked if anything failed.
- [ ] **Step 6:** `npm run typecheck` succeeds; in `npm run tauri:dev`, drop two images on WebP and see two `-crisp.webp` files.
- [ ] **Step 7: Commit** `Process files dropped on the donut`

---

### Task 6: Menu bar and background running

**Files:** Create `src-tauri/src/donut/tray.rs`; modify `donut/mod.rs`, `lib.rs`, `Cargo.toml` (feature `tray-icon`), `README.md`.

**Interfaces:**
- Consumes: `ENABLED` (Task 3).
- Produces: `pub fn load_enabled(dir: &Path) -> bool`, `pub fn save_enabled(dir: &Path, on: bool) -> std::io::Result<()>` (file `donut.json`).

- [ ] **Step 1: Failing test:** empty dir loads `true`; after `save_enabled(dir, false)` loads `false`; a corrupt file loads `true`.
- [ ] **Step 2:** `cargo test --lib --manifest-path src-tauri/Cargo.toml tray` fails.
- [ ] **Step 3: Implement** persistence, `TrayIconBuilder` with the three items (`Donut enabled` is a `CheckMenuItem`), hide on `CloseRequested` for `main` with `api.prevent_close()`, and reopen on `RunEvent::Reopen` (switch `lib.rs` to `.build(..)?.run(|app, event| ..)`).
- [ ] **Step 4:** Test passes.
- [ ] **Step 5:** Add a short "Option+drag donut" section to `README.md`.
- [ ] **Step 6: Verify in the app** (user): close window then drag (donut appears); Dock click reopens; Cmd+Q quits; disabled toggle survives restart. Then `npm run tauri:build`, repeat one drop, and check transparency.
- [ ] **Step 7: Commit** `Keep CrispPress in the menu bar for the donut`
