# HBO Max Player Fix

A Manifest V3 browser extension that fixes three problems in the HBO Max web player: keyboard shortcuts that stop responding, a dark overlay that covers the picture, and controls that take too long to hide.

**[Download the latest version](https://github.com/vtzr/hbomax-player-fix/releases/latest/download/hbomax-player-fix.zip)**

## What it fixes

### Keyboard shortcuts that stop responding

**Problem:** after a while, Space, the arrows and the other shortcuts stop working until the player is clicked again.

**Cause:** key events only reach the player while focus is inside its root element, `#overlay-root`. Clicking a control moves focus to that button. When the controls hide, the focused button is hidden with them, the browser returns focus to `<body>`, and the next key presses happen outside the player.

**Fix:** a `keydown` listener on `window`, registered at `document_start` in the capture phase, runs before the site's own handlers and does not depend on focus. Known shortcuts act on the `<video>` element or trigger the matching player button. Any other key pressed while nothing is focused is forwarded to the player, which also gets its focus back, so native shortcuts such as `C` keep working.

### Dark overlay

**Problem:** moving the mouse or seeking darkens the whole picture until the controls fade out.

**Fix:** the gradients are hidden and the overlay background is cleared with CSS. The overlay itself stays in place because it receives the click that pauses the video. Selectors match only the stable part of the generated class names, since the suffix changes between releases.

### Controls that take too long to hide

**Problem:** buttons, timeline and cursor stay on screen long after the mouse stops.

**Fix:** a separate idle timer hides them after 2 seconds. It ignores the `mousemove` events browsers fire without real movement, and waits while the video is paused, a control is hovered or a menu is open. **Skip intro** stays visible.

## Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play or pause |
| `←` / `→` | Skip 5 seconds, instead of the original 10 |
| `↑` / `↓` | Volume up or down by 5% |
| `M` | Mute |
| `F` | Full screen |
| `C` | Audio and subtitles |

Text fields, menus and dialogs keep their own keys.

## Installation

Works in Chromium-based browsers such as Chrome, Edge, Brave and Opera.

1. [Download the ZIP](https://github.com/vtzr/hbomax-player-fix/releases/latest/download/hbomax-player-fix.zip) and extract it.
2. Open the extensions page: `chrome://extensions`, or `opera://extensions` in Opera.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the extracted folder.
5. Reload the HBO Max tab.

Keep the folder where it is: the browser loads the extension from there.

## Settings

Click the extension icon to change them. Open tabs are updated right away.

| Setting | Default | Range |
| --- | --- | --- |
| Arrow keys skip | 5 sec | 1 to 60 |
| Hide controls after | 2 sec | 0.5 to 10 |

The extension only runs on `hbomax.com`. Its single permission, `storage`, keeps these settings in the browser. No data is collected or sent.

## Limitations

- If HBO Max renames its layers, the overlay may come back until the selectors in `no-shading.css` are updated.
- Not tested on plans with ads.

## Project structure

```text
manifest.json     Extension manifest
settings.js       Default values, limits and storage
find-video.js     Finds the video being watched
shortcuts.js      Keyboard shortcuts
quick-hide.js     Idle timer for the controls
quick-hide.css    Hidden state of the controls
no-shading.css    Overlay removal
popup/            Settings panel
test/             Browser tests on a simulated player
```

## Development

The tests load the extension in a temporary headless Chrome and need Node.js 20 or later:

```sh
node --test
```

If Chrome is not in the default Windows location, set `TEST_BROWSER` to its path.

## License

[MIT](LICENSE)
