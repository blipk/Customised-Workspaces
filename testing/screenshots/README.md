# Documentation screenshots

This tool makes the annotated screenshots in [`doc/guide/`](../../doc/guide/), which the main [README](../../README.md) shows. It runs the extension in an isolated headless GNOME Shell, puts the user interface in known states, takes screenshots, and draws callouts, leader lines and icon legends on them.

- [Quick start](#quick-start)
- [Requirements](#requirements)
- [Images](#images)
- [How the tool works](#how-the-tool-works)
- [Show the images in the README](#show-the-images-in-the-readme)
- [Directory structure](#directory-structure)
- [Change or add an image](#change-or-add-an-image)
- [Troubleshooting](#troubleshooting)

## Quick start

```sh
pnpm run docs:screenshots                                      # all images
bash testing/screenshots/run.sh --scenes panel-menu,overview   # some images
bash testing/screenshots/run.sh --images /tmp/preview          # other output directory
```

A run takes approximately 1 minute. It writes `doc/guide/<scene>.png` and prints the README width of each image. Look at the images before you commit them.

The run does not show a window and does not change your desktop session. It uses the session isolation of the [end-to-end tests](../e2e/README.md#how-the-tests-work).

| Exit code | Meaning |
| --- | --- |
| 0 | The images are written. |
| 1 | A check failed, the extension logged an error, or GNOME Shell logged a warning. The tool writes no images. |
| 2 | The session did not complete, or a required command is missing. |

## Requirements

- The [requirements of the end-to-end tests](../e2e/README.md#requirements).
- [`uv`](https://docs.astral.sh/uv/). It runs [`docimages.py`](docimages.py) and installs [Pillow](https://pillow.readthedocs.io/) in its cache.
- The font "Adwaita Sans" for the callouts (fontconfig finds it). If it is not installed, the tool uses the default sans-serif font.
- The applications of the favourites in [`fixtures/session.template.json`](fixtures/session.template.json), for example Files, Firefox, Thunderbird and LibreOffice. The dash shows only installed applications. The panel menu shows all favourites.

## Images

| Image | Scene file | What the image shows |
| --- | --- | --- |
| `panel-menu.png` | [`scenes/panelMenu.js`](scenes/panelMenu.js) | The panel menu with four custom environments and the details of "Primary": background, background style and favourites. A legend explains the buttons of the custom environments and of the details, in one group. |
| `extension-options.png` | [`scenes/extensionOptions.js`](scenes/extensionOptions.js) | The "Extension Options" submenu, with one callout for each option. |
| `overview.png` | [`scenes/overview.js`](scenes/overview.js) | The overview: the name of the custom environment, the overlay buttons, the thumbnails and the next workspace. |
| `empty-workspace.png` | [`scenes/emptyWorkspace.js`](scenes/emptyWorkspace.js) | The overview on a workspace without a custom environment, with the menu that loads one. |
| `editor-dialog.png` | [`scenes/editorDialog.js`](scenes/editorDialog.js) | The dialog that edits the name of a custom environment and the workspace where it opens. |

## How the tool works

```text
run.sh
 ├─ docimages.py wallpapers out/wallpapers           (landscape wallpapers, Pillow)
 ├─ testing/e2e/run.sh --automation-script capture.js --fixtures fixtures/ ...
 │   └─ gnome-shell --headless --virtual-monitor 3840x2160
 │       └─ capture.js: monitor scale 2 → scenes/*.js → screenshots + out/session/manifest.json
 └─ docimages.py annotate out/session/manifest.json doc/guide
```

- **Session.** [`testing/e2e/run.sh`](../e2e/run.sh) prepares the isolated session with the fixtures of this directory: four custom environments, real applications as favourites, generated wallpapers, the dark style and the blue accent colour. The extension writes its debug log, and the run fails on extension errors and GNOME Shell warnings, as the end-to-end tests do.
- **Wallpapers.** `docimages.py wallpapers` draws flat landscapes at 3840x2160: a sky, a moon or a sun with light rings, and layers of mountains or hills with sharp edges. Each wallpaper uses the shades of one hue (blue, teal, amber, violet, grey), thus the custom environments are easy to tell apart. The designs are in `WALLPAPER_DESIGNS`.
- **Sharp images.** The virtual monitor is 3840x2160. [`lib/display.js`](lib/display.js) sets its scale to 2 with the Mutter D-Bus API `org.gnome.Mutter.DisplayConfig.ApplyMonitorsConfig`, as GNOME Settings does. Then the stage uses logical coordinates (1920x1080), and the screenshots have 3840x2160 pixels.
- **Scenes.** Each scene uses real pointer clicks to open the menus and dialogs. Then it moves the pointer to the wallpaper (no hover style and no tooltips), and calls `Manifest.capture()` from [`lib/manifest.js`](lib/manifest.js). The scenes report checks with the reporter of the end-to-end tests, for example "the details of the active environment open".
- **Manifest.** `Manifest.capture()` takes the screenshot and records the crop, and the stage box of each actor that a callout or a legend entry points to. The file comment of [`lib/manifest.js`](lib/manifest.js) describes the format.
- **Annotations.** [`docimages.py`](docimages.py) crops each screenshot and draws the callouts:
  - A callout with `side` goes into a column at the left or the right of the crop. The column puts each text near the height of its target, without overlaps, and a leader line goes to the target outline.
  - A callout with `at` goes on the image, on a dark label, with a straight leader line.
  - A legend group shows icons that are cut from the screenshot, with their meaning and without leader lines. Use it for small buttons that are near each other.
  - Each target gets an outline. A callout with `join` puts more boxes in the same outline, for example a popup menu and its button, with a bridge across the space between them. The bridge has square corners, thus two boxes with the same edge get one straight outline edge. Near another outline, the padding of an outline gets smaller, thus outlines do not overlap. If there is no space for an outline, the leader line stops before the target and ends with an arrowhead. Thus nothing covers the target.
  - The tool draws the lines and the text on a 2x overlay and then reduces it, because Pillow does not antialias lines.
- **Text size.** The tool calculates the font size so that the text shows at 14 CSS pixels in the README (see the next section). Thus a wide crop (the overview) gets larger text than a narrow crop (a menu).

## Show the images in the README

GitHub shows an image at its pixel width, up to the width of the README column (approximately 880 CSS pixels). The images have two pixels for each CSS pixel, thus they are sharp on screens with scale 2. The full README width of an image is half of its pixel width, at most 880. The tool prints it:

```text
Annotated image: doc/guide/extension-options.png (1191x1849, README width 596)
```

The main README shows the images in an HTML table with two columns: a row of labels (`<th>`), then a row of images. A wide image can use the two columns (`colspan="2"`). The table is smaller than the README column, thus the images are smaller than their full README width. A link on each image opens it at full size.

The two images in a row get the same height, and a row of images is 740 CSS pixels wide (766 for one image in the two columns, because it also uses the space between the cells). To calculate the widths of a row with the images A and B, use their pixel sizes:

```text
row height = 740 / (A.width / A.height + B.width / B.height)
width of A = row height * A.width / A.height
```

```html
<td valign="top"><a href="doc/guide/extension-options.png"><img src="doc/guide/extension-options.png" width="240" alt="..."></a></td>
```

If the size of an image changes, calculate the widths of its row again.

## Directory structure

| Path | Description |
| --- | --- |
| [`run.sh`](run.sh) | Runs the three steps: wallpapers, the GNOME Shell session, and the annotated images. |
| [`capture.js`](capture.js) | Automation script: sets the monitor scale, selects the scenes and runs them. |
| [`scenes/`](scenes/) | One file for each annotated image. |
| [`lib/manifest.js`](lib/manifest.js) | `Manifest.capture()`, the manifest format, and box helpers: `textBoxOf()`, `contentBoxOf()`, `iconBoxOf()`, `unionBox()`, `pointIn()`. |
| [`lib/scene.js`](lib/scene.js) | Panel menu helpers: `openMenu()`, `openDetails()`, `environmentItem()`, `ornamentButton()`, `iconButton()`, `parkPointer()`. |
| [`lib/display.js`](lib/display.js) | `setMonitorScale()`. |
| [`docimages.py`](docimages.py) | `wallpapers` and `annotate` commands (uv script with Pillow). |
| [`fixtures/`](fixtures/) | Session and settings templates for [`testing/e2e/run.sh`](../e2e/run.sh). |
| `out/` | Output (git ignores it): `wallpapers/`, and `session/` with the screenshots, `manifest.json`, `results.txt`, `debug.log` and `shell.log`. |

The scenes also use [`testing/e2e/lib/`](../e2e/lib/): `shell.js` (input, overview, workspaces), `worksets.js` (the extension objects) and `reporter.js`.

## Change or add an image

1. Change a scene in [`scenes/`](scenes/), or add a scene file and put it in the `SCENES` list of [`capture.js`](capture.js). The scene name is also the image name.
2. Run `bash testing/screenshots/run.sh --scenes <name> --images /tmp/preview` and look at the image.
3. Run all scenes into `doc/guide/`, and change the README widths if necessary.
4. Run `pnpm run lintfix`.

Rules for scenes:

- **Point to the visible part.** Some actors are larger than what they show: use `textBoxOf( label )` for the text of a label, `contentBoxOf( actor )` for an image, `iconBoxOf( button )` for the icon of a round button, and `dash._background` for the dash.
- **Keep the leader lines apart.** If two lines cross or go over other targets, use an `anchor` (the end of the line as fractions of the target box), a legend group, or other `at` positions. Texts on the image must not cover important parts of the wallpaper, for example the moon.
- **Use the style of the first user interface guide.** Use short phrases, for example "Open in a new workspace" or "Close active, so another can be loaded". In a menu, keep a callout text on two lines if possible, because the rows are near each other.
- **Do not mix environments and workspaces.** Call an environment a "custom environment". Use "workspace" only for a GNOME workspace.
- **Do not explain the obvious.** For example, the Cancel and Done buttons and the dash have no callouts.
- **Show default values.** For example, the "extension-options" scene shows "Enable logging" as off, but the session writes the debug log.
- **Put back the state** that a scene changes, in a `finally` block: close menus and dialogs, hide the overview, and go back to the first workspace.

## Troubleshooting

- **"the monitor scale is 2" fails.** Mutter did not accept the monitor configuration. Look at `out/session/shell.log`.
- **"the crop and all the targets are visible" fails.** The detail names the callouts whose actor is not visible. A change in the extension or in GNOME Shell can move or rename an actor.
- **Exit code 1 or 2.** See the [troubleshooting of the end-to-end tests](../e2e/README.md#troubleshooting). The output is in `testing/screenshots/out/session/`.
- **The dash shows fewer applications.** An application of the favourites is not installed.
