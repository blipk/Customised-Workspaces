> **Maintenance Mode Notice**
>
> This extension is in **maintenance mode**. Future updates and bugfixes are not guaranteed.
>
> Contributions are welcome! You can submit PRs that address issues identified in the [AUDIT_REPORT.md](AUDIT_REPORT.md).
>
> For GNOME Shell version compatibility PRs, the changes **must be verified by at least 1 other user** in the PR comments before merging.

---

## Customised Workspaces - Gnome Shell Extension

<p align="left">
    <a href="https://extensions.gnome.org/extension/1583/worksets/" >
        <img src="/doc/gnome_logo.svg" width="120px"/>
    </a>
</p>

[![Website](https://img.shields.io/badge/Homepage-blue)](https://github.com/blipk/Customised-Isolated-Workspaces)

Customised Workspaces enables creating isolated and customised workspaces.

* Customise your dash/dock/panel to be unique for each workspace
* Applications will only show on the dash in their active workspace
* Set up a custom background for each workspace
* Set up the custom dash favourites for each workspace
* Add an application to the dash favourites of all workspaces at once, at the position that you choose
* Edit your load settings and save your customised environments


### Usage

Click the icon in the panel to open the menu. Click a custom environment to show its details: its background, the background style and its favourites. In the overview, each workspace with a custom environment shows its name and its background, and a workspace without one has buttons to create or load one.

Click an image to see it at full size.

<table>
  <tr>
    <th colspan="2">Panel Menu & Extension Options</th>
  </tr>
  <tr>
      <td valign="top"><a href="doc/guide/panel-menu.png"><img src="doc/guide/panel-menu.png" width="500" alt="The panel menu with four custom environments and the details of the Primary custom environment. Callouts and a legend tell what each button does."></a></td>
      <td valign="top"><a href="doc/guide/extension-options.png"><img src="doc/guide/extension-options.png" width="240" alt="The Extension Options submenu, with a callout for each option."></a></td>
  </tr>
  <tr>
    <th colspan="2">Overview</th>
  </tr>
  <tr>
      <td colspan="2"><a href="doc/guide/overview.png"><img src="doc/guide/overview.png" width="766" alt="The overview of the Primary custom environment. Callouts show its name, the overlay buttons, the workspace thumbnails and the background of the next custom environment."></a></td>
  </tr>
  <tr>
    <th>Workspace without loaded environment</th>
    <th>Edit a custom environment</th>
  </tr>
  <tr>
     <td valign="top"><a href="doc/guide/empty-workspace.png"><img src="doc/guide/empty-workspace.png" width="380" alt="The overview of an empty workspace, with the menu that loads the Entertainment or the Development custom environment."></a>
     </td>
         <td valign="top"><a href="doc/guide/editor-dialog.png"><img src="doc/guide/editor-dialog.png" width="360" alt="The dialog that edits the name of a custom environment and the workspace where it opens automatically."></a></td>
  </tr>


</table>

#### Usage example

![Usage Example](doc/example.png?raw=true "Customised Workspaces Usage Example")

### Installation

Requires `libwnck` to be installed for extension versions 45 and earlier.

###### Gnome Extensions

<p align="left">
    <a href="https://extensions.gnome.org/extension/1583/worksets/" >
        <img src="/doc/gnome_logo.svg" width="120px"/>
    </a>
</p>
https://extensions.gnome.org/extension/1583/worksets/


###### Git
```
cd ~/.local/share/gnome-shell
git clone https://github.com/blipk/Customised-Workspaces.git extensions
```

###### Clickable installer in the release or run
`chmod +x install.sh && ./install.sh`

### Development

###### End-to-end tests

The extension has end-to-end tests that run it in an isolated headless GNOME Shell, with real pointer and keyboard input: `pnpm run test:e2e`.
See [testing/e2e/README.md](testing/e2e/README.md).

###### Documentation screenshots

The annotated screenshots in [doc/guide/](doc/guide/) come from the same isolated GNOME Shell session. To make them again after a change to the user interface: `pnpm run docs:screenshots`.
See [testing/screenshots/README.md](testing/screenshots/README.md).

### Support

There are versions of the extension for Gnome Shell versions 3.00+ @ extensions.gnome.org

Latest versions only tested and working on Gnome 40+ (3.40)

### License

```
This file is part of the Customised Workspaces Gnome Extension for Gnome 3
Copyright (C) 2026 http://github.com/blipk
```

```
This program is free software: you can redistribute it and/or modify
it under the terms of the BSD 2-clause licence.

This program is distributed in the hope this it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
See the BSD 2-clause License for more details.
```
