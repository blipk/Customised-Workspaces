/*
 * Scene "panel-menu": the panel menu with the custom environments, and the details of the
 * "Primary" custom environment (background, background style, favourites).
 * Annotated image: panel-menu.png.
 *
 * The texts use the style of the first user interface guide of the extension. They call an
 * environment a "custom environment", and use "workspace" only for a GNOME workspace.
 */

// Internal imports
import * as shell from "../../e2e/lib/shell.js"
import * as scene from "../lib/scene.js"
import { unionBox, toBox, textBoxOf, contentBoxOf } from "../lib/manifest.js"

const ACTIVE_ENVIRONMENT = "Primary"
const OTHER_ACTIVE_ENVIRONMENT = "Work"
const INACTIVE_ENVIRONMENT = "Development"
const CROP_MARGIN = 16
// Legend group: buttons that are near each other get a legend, not leader lines
const ENVIRONMENT_BUTTONS = "Environment buttons"

/**
 * @param {string} group - Heading of the legend group
 * @param {St.Button|Clutter.Actor} icon - The button
 * @param {string} text - What the button does
 * @returns {import("../lib/manifest.js").LegendEntry} A legend entry in the right margin
 */
const legendEntry = ( group, icon, text ) => ( { side: "right", group, icon, text } )

export default {
    name: "panel-menu",

    async run( t, manifest ) {
        const indicator = scene.indicator()
        try {
            t.check( "the first workspace is active", await shell.activateWorkspace( 0 ) )
            t.check( "the panel menu opens", await scene.openMenu() )

            const active = scene.environmentItem( ACTIVE_ENVIRONMENT )
            const otherActive = scene.environmentItem( OTHER_ACTIVE_ENVIRONMENT )
            const inactive = scene.environmentItem( INACTIVE_ENVIRONMENT )
            t.check( "the details of the active environment open", await scene.openDetails( active ) )
            await scene.parkPointer()

            const details = active.worksetPopupMenu
            const backgroundItem = active.bgMenuButton
            // The box with the light or dark and favourites buttons, and the box with the
            // background style buttons
            const [backgroundOptions, styleOptions] = backgroundItem.get_children()
                .filter( ( child ) => child.iconButtons )
                .sort( ( first, second ) => first.iconButtons.length - second.iconButtons.length )
            const [darkModeButton, favouritesButton] = backgroundOptions.iconButtons
            const [firstFavourite] = active.favAppsMenuItems
            const sessionItem = indicator.menu.sessionMenuItem

            await manifest.capture( t, "panel-menu", {
                crop       : unionBox( toBox( indicator ), toBox( indicator.menu.actor ) ),
                cropMargin : CROP_MARGIN,
                callouts   : [
                    {
                        side   : "left",
                        target : textBoxOf( sessionItem.label ),
                        text   : "Create a new custom environment from the current favourites",
                    },
                    { side: "left", target: scene.ornamentButton( active ), text: "Active custom environment, click to switch to it" },
                    { side: "left", target: scene.ornamentButton( inactive ), text: "Open in the current workspace" },
                    { side: "left", target: darkModeButton, text: "Toggle light or dark mode background" },
                    { side: "left", target: favouritesButton, text: "Show or hide the favourites list" },
                    // The leader line goes between the two buttons at the left of the image
                    { side: "left", target: contentBoxOf( backgroundItem ), text: "Change the background on the custom environment" },
                    { side: "left", target: textBoxOf( firstFavourite.label ), text: "Click to launch favourited application" },
                    { side: "right", target: sessionItem.iconButtons[0], text: "Import a custom environment from backups" },
                    {
                        side   : "right",
                        target : styleOptions,
                        text   : "Background style: none, wallpaper, centred, scaled, zoom, stretched or spanned",
                    },
                    { side: "right", target: active.infoMenuButton.iconButtons[0], text: "Add an app via the picker" },
                    { side: "right", target: firstFavourite.iconButtons[0], text: "Remove favourited application" },
                ],
                legend: [
                    legendEntry( ENVIRONMENT_BUTTONS, otherActive._triangle, "Show the details" ),
                    legendEntry( ENVIRONMENT_BUTTONS, scene.iconButton( active, "starred-symbolic" ), "The default custom environment" ),
                    legendEntry( ENVIRONMENT_BUTTONS, scene.iconButton( otherActive, "non-starred-symbolic" ), "Set as default" ),
                    legendEntry( ENVIRONMENT_BUTTONS, scene.iconButton( active, "document-edit-symbolic" ), "Edit the custom environment" ),
                    legendEntry( ENVIRONMENT_BUTTONS, scene.iconButton( active, "window-close-symbolic" ), "Close active" ),
                    legendEntry( ENVIRONMENT_BUTTONS, scene.iconButton( inactive, "window-new-symbolic" ), "Open in a new workspace" ),
                    legendEntry( ENVIRONMENT_BUTTONS, scene.iconButton( details, "document-save-symbolic" ), "Save a backup" ),
                    legendEntry( ENVIRONMENT_BUTTONS, scene.iconButton( details, "user-trash-symbolic" ), "Delete custom environment" ),
                ],
            } )
        } finally {
            await scene.closeMenu()
        }
    },
}
