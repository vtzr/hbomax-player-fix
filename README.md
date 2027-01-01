# HBO Max Player Fix

A small browser extension that makes the HBO Max web player less annoying.

- **No shading:** the picture no longer goes dark when the mouse moves, the video seeks or it buffers.
- **Controls hide in 2 seconds:** buttons, timeline and cursor disappear shortly after the mouse stops. They stay while the video is paused, a button is hovered or a menu is open. **Skip intro** stays on screen.
- **Arrow keys skip 5 seconds:** instead of 10, no matter which part of the page has focus and without bringing up the controls.

It collects nothing, asks for no extra permissions and only runs on `hbomax.com`.

## Installation

Works in Chromium-based browsers such as Chrome, Edge, Brave and Opera. There is nothing to build.

```sh
git clone https://github.com/vtzr/hbomax-player-fix.git
```

1. Open the extensions page: `chrome://extensions`, or `opera://extensions` in Opera.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the `hbomax-player-fix` folder.
4. Reload the HBO Max tab.

Keep the folder where it is: the browser loads the extension from there.

## Settings

Change the value, then reload the extension and the HBO Max tab.

| Setting | File | Default |
| --- | --- | --- |
| `HIDE_AFTER_MS` | `quick-hide.js` | `2000` |
| `SEEK_SECONDS` | `arrow-seek.js` | `5` |

## How it works

- The shading is a set of layers separate from the buttons. `no-shading.css` hides the gradients and clears the color of the layer that also receives the click to pause. Class names are matched by their stable part, because the rest changes between HBO Max releases.
- `arrow-seek.js` listens for the arrows on the window before the site does, then moves the video directly. Text fields and open menus keep their own arrow keys.
- `quick-hide.js` ignores the mouse events browsers send without real movement, which would otherwise keep the controls on screen.

If HBO Max renames its layers, the shading may come back until the selectors in `no-shading.css` are updated. The extension has not been tested on plans with ads.

## Project structure

```text
manifest.json     Extension manifest
find-video.js     Finds the video being watched
arrow-seek.js     Arrow keys
quick-hide.js     Countdown that hides the controls
quick-hide.css    Hidden state of the controls
no-shading.css    Shading removal
test/             Browser tests on a simulated player
```

## Development

The tests load the extension in a temporary headless Chrome and need Node.js 20 or later:

```sh
node --test
```

If Chrome is not in the default Windows location, set `TEST_BROWSER` to its path.

## Credits

Layer names were checked against [Playback Plus](https://github.com/Atcheee/playback-plus), [Cinema Mode for HBO Max](https://github.com/rootjAnsch/cinema-mode-for-hbo-max), [Kivara Lingo](https://github.com/VALTEL6342/kivara-lingo) and [HBOMax Gradient Remover](https://greasyfork.org/scripts/556797-hbomax-gradient-remover).

Not affiliated with HBO Max.

## License

[MIT](LICENSE)
