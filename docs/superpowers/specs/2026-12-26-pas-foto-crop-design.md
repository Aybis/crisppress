# Pas Foto crop: design

**Why:** turn a photo into a print-ready pas foto (2x3, 3x4, 4x6 cm, or custom), with the user choosing what is inside the frame.

## Behaviour
- New resize mode "Pas Foto" in the control panel.
- Presets 2x3, 3x4, 4x6 (cm) and Custom (width x height, cm or px). Portrait/landscape swap.
- DPI default 300, editable. cm sizes convert as `round(cm / 2.54 * dpi)`.
- A crop frame locked to the chosen ratio sits over the photo. Drag to move, zoom (slider and scroll) to shrink the framed area.
- Output is exactly the target pixel size (upscaling allowed when the source is small). Never stretched.
- DPI is written into JPEG, PNG and PDF output.
- Crop position is stored per image; size settings follow the existing shared/per-file options.

## Non-goals
Print sheet layout, face detection, background colour replacement.

## Approaches
1. Draggable, zoomable crop frame (chosen): full control over face position.
2. Automatic centre crop with top/centre/bottom: less work, little control.
3. 1 plus a 4R print sheet: more than asked.

## Left to the builder
Crop UI layout; browser (sharp) mode follows where it is cheap.
