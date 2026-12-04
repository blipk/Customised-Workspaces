/*
 * Scene "extension-options": the panel menu with the "Extension Options" submenu open.
 * Annotated image: extension-options.png, with one callout for each option.
 */

// Internal imports
import * as shell from "../../e2e/lib/shell.js"
import * as worksets from "../../e2e/lib/worksets.js"
import * as scene from "../lib/scene.js"
import { unionBox, toBox, textBoxOf } from "../lib/manifest.js"

const CROP_MARGIN = 16
const SUBMENU_SETTLE_MS = 800
const ADD_TO_ALL_LABEL = "Add app to all environments"
// The documentation session writes the debug log, but the image shows the default value of
// the option. The submenu makes its switches from the options when it opens.
const DEBUG_OPTION = "DebugMode"
const DEBUG_OPTION_DEFAULT = false

// Callout text for each option (the option name in the session). Keep the texts short: the
// option rows are near each other, and a text with more than two lines moves the texts below
// it down. The overview and the settings window of the extension (prefs.js) both enable the
// panel indicator again.
const OPTION_TEXTS = {
    ShowNotifications          : "Notify on workspace actions",
    ShowHelpers                : "Show tooltips when hovering over buttons and options",
    IsolateWorkspaces          : "Hide applications running in other workspaces",
    ShowWorkspaceOverlay       : "Show names and actions in the overview",
    ShowOverlayThumbnailLabels : "Show names on the overview thumbnails",
    HideAppList                : "Hide the favourites list in the details",
    DisableWallpaperManagement : "Stop changing backgrounds, useful if configured elsewhere",
    CliSwitch                  : "Run a command when switching workspaces",
    ReverseMenu                : "Reverse the menu order, for a panel on the lower edge",
    DebugMode                  : "Write a log file for debugging",
    GrayscaleIcon              : "Show the panel icon in grayscale",
    ShowPanelIndicator         : "Show this menu in the panel, re-enable from the overview or extension settings",
}
const ADD_TO_ALL_TEXT = "Add an app to the favourites of all custom environments"

export default {
    name: "extension-options",

    async run( t, manifest ) {
        const indicator = scene.indicator()
        const savedDebugOption = worksets.options()[DEBUG_OPTION]
        try {
            t.check( "the panel menu opens", await scene.openMenu() )
            const optionsItem = indicator.optionsMenuItem
            worksets.options()[DEBUG_OPTION] = DEBUG_OPTION_DEFAULT
            await shell.click( optionsItem, scene.LABEL_CLICK_POSITION )
            await shell.sleep( SUBMENU_SETTLE_MS )
            t.check( "the options submenu opens", optionsItem.menu.isOpen )
            await scene.parkPointer()

            const optionItems = indicator.optionsMenuItems.filter( ( item ) => item.optionName )
            const unknownOptions = optionItems.filter( ( item ) => !( item.optionName in OPTION_TEXTS ) ).map( ( item ) => item.optionName )
            t.check( "each option has a callout text", unknownOptions.length === 0, `no text for: ${unknownOptions.join( ", " ) || "none"}` )
            const addToAllItem = indicator.optionsMenuItems.find( ( item ) => item.label?.text === ADD_TO_ALL_LABEL )

            await manifest.capture( t, "extension-options", {
                crop       : unionBox( toBox( indicator ), toBox( indicator.menu.actor ) ),
                cropMargin : CROP_MARGIN,
                callouts   : [
                    ...optionItems.map( ( item ) => ( {
                        side   : "right",
                        target : item._switch ?? item._triangle ?? item,
                        text   : OPTION_TEXTS[item.optionName] ?? item.label.text,
                    } ) ),
                    { side: "right", target: textBoxOf( addToAllItem?.label ), text: ADD_TO_ALL_TEXT },
                ],
            } )
        } finally {
            worksets.options()[DEBUG_OPTION] = savedDebugOption
            await scene.closeMenu()
        }
    },
}
