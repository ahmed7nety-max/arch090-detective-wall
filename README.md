# ARCH090 investigation wall

Serve this directory over HTTP: `python -m http.server 8770 -d site` from the project root, then open http://localhost:8770. Alternatively `node serve.cjs` from the project root. Stop with Ctrl+C.

The plain URL is the professor view. Add `?edit=1`, click Edit wall and enter a name for local editing. When config.js contains Supabase credentials, the shared team passphrase is also required and verified by Supabase Auth. See SITE-BACKEND.md for precise free signup, SQL and deployment instructions. Do not put passwords or service-role keys in config.js.

Click a section to zoom; wheel or +/− zoom freely; drag empty board to pan; Wall or Esc returns. Sound begins muted and can be enabled. Each section lifts and glows on hover; reduced-motion settings suppress transitions and parallax.

In the studio, drag a toolbar piece onto the board or click it to add at the center (also works on phones). Drag a card by its paper margin; type directly into its writing fields. A selected card has a bottom-right resize handle and a top rotation handle. Use the bottom toolbar for ink, type size, layers, duplicate and delete. Select Red string or Suspected link, then select two cards. Strings follow their pins and can be selected/deleted. Escape cancels a connection.

Drop an image onto or near a printed photo slot to fill it. Or select a photo card and click Photo. Images are cropped to fill, compressed to JPEG at a maximum 1000 pixels, and stored locally or uploaded to Supabase. Dragging a photo on empty space creates a polaroid.

Undo/Redo or Ctrl+Z / Ctrl+Y applies to local transactions; text fields use native text undo while focused. Local edits autosave immediately. Export downloads version 3 state.json. Import merges that snapshot (including tombstones) into the current wall. Export regularly; localStorage has finite capacity. Existing v1 array-based state.json exports can also be loaded as a published seed. Existing v1 browser-only edits should be exported from the old version before switching.

Generate assets again with `python export_layout.py` (Pillow and NumPy required). It reads wall.py without changing the original renderer, exports 114 pieces without baked drop shadows, templates, cork.jpg, layout.json and slots.json. Coordinates in slots.json are item-local with wall origin and rotation center; rotate a local point around the provided center to obtain its wall coordinate. Layout and rendered pieces use the same rotations.

The board uses CSS preserve-3d, per-piece heights, camera transforms, live lamp shadows, and raised SVG strings. This is a lightweight 3D scene, not a WebGL physics simulation. The supplied large flat wall images are retained for compatibility but are no longer loaded.

For publication, put the contents of site/ at the root of a public GitHub repository, then Settings → Pages → main → /(root). The full procedure and backend quotas are in SITE-BACKEND.md.

## Verification record

The functional headless session passed eight of ten grouped checks: asset loading/professor UI, zone hover/zoom/back, wheel/pan, note editing/duplicate/undo/redo, photo chooser/drop snapping, string creation, export/reload persistence, and absence of JavaScript errors. Resize-handle access and mobile toolbar clicks exposed overlap bugs; these were patched afterward. Final JavaScript/Python syntax and slot metadata checks passed. Those UI fixes, subsequent depth/pin alignment polish, audible sound, 60 fps performance, real phones, and live Supabase integration were not browser-retested. One initial harness launch aborted on a visibility assertion before the functional session. See SITE-TEST-RESULTS.json at the project root. All test browser/server processes were closed. Temporary browser artifacts remain in the ignored .browser-check directory because automated policy blocked recursive cleanup.

## Audio credit

The board uses short edits of six CC0 recordings. The sound setting also controls hover playback.

- Scene and Sensory Traces use [a loose sheet by stevielematt](https://freesound.org/people/stevielematt/sounds/707835/).
- Evidence and Suspects use [shuffling lined paper by 12beesinatrenchcoat](https://freesound.org/people/12beesinatrenchcoat/sounds/653953/).
- Witnesses and Timeline use [notebook pages by Mihacappy](https://freesound.org/people/Mihacappy/sounds/814247/).
- Case and Verdict use [folding paper by Anthousai](https://freesound.org/people/Anthousai/sounds/398896/).
- Theory and Precedents use [Paper Rustle by BenjaminNelan](https://freesound.org/people/BenjaminNelan/sounds/353125/).
- Leads uses [crumpled paper by HenKonen](https://freesound.org/people/HenKonen/sounds/757230/).
