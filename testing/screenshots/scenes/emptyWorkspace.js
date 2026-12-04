/*
 * Scene "empty-workspace": the overview on a workspace that has no custom environment, with
 * the menu that loads a custom environment on it. Annotated image: empty-workspace.png.
 */

/* global global */

// Internal imports
import * as shell from "../../e2e/lib/shell.js"
import * as worksets from "../../e2e/lib/worksets.js"
import * as scene from "../lib/scene.js"
import { toBox, iconBoxOf } from "../lib/manifest.js"

// GNOME keeps one empty workspace after the workspaces of the environments
const EMPTY_WORKSPACE_INDEX = 2
const MENU_SETTLE_MS = 600
// Crop: from the thumbnail of the workspace to the right edge of its preview, and below
// the menu so that the moon of the wallpaper shows fully
const CROP_LEFT_OF_THUMBNAIL = 180
const CROP_ABOVE_THUMBNAIL = 20
const CROP_RIGHT_MARGIN = 30
const CROP_BELOW_MENU = 190
// Distances from the centres of the callout texts to their targets. The texts are at the
// left of the buttons and of the menu. Thus the leader lines do not cross the menu.
const THUMBNAIL_TEXT_BELOW = 100
const NEW_BUTTON_TEXT_LEFT = 260
const MENU_TEXT_LEFT = 160

export default {
    name: "empty-workspace",

    async run( t, manifest ) {
        let chooseButton = null
        try {
            t.check( "the empty workspace is active", await shell.activateWorkspace( EMPTY_WORKSPACE_INDEX ) )
            t.check( "the overview opens", await shell.showOverview() )

            const views = worksets.views()
            const view = views.wsvWorkspaces[EMPTY_WORKSPACE_INDEX]
            const [, buttons] = view?._worksetOverlayBox?.get_children() ?? []
            const newButton = scene.iconButton( buttons, "document-new-symbolic" )
            chooseButton = scene.iconButton( buttons, "go-jump-symbolic" )
            t.check( "the overlay has the buttons of an empty workspace", Boolean( newButton && chooseButton ) )
            if ( !chooseButton ) return

            await shell.click( chooseButton )
            await shell.sleep( MENU_SETTLE_MS )
            const menu = chooseButton.menu
            t.check( "the button opens the menu of the environments", menu?.isOpen === true )
            await scene.parkPointer()

            const preview = toBox( view )
            const thumbnail = toBox( views.thumbnailBoxes[EMPTY_WORKSPACE_INDEX] )
            // The round buttons are near each other: the outlines go around their icons
            const newBox = iconBoxOf( newButton )
            const chooseBox = iconBoxOf( chooseButton )
            const menuBox = toBox( menu?.box )
            const visible = Boolean( preview && thumbnail && newBox && chooseBox && menuBox )
            if ( !t.check( "the preview, the thumbnail, the buttons and the menu are visible", visible ) )
                return

            // The outline of the menu goes to the right edge of the button that opens it.
            // Then the two outlines become one shape, with one straight right edge.
            const chooseRight = chooseBox.x + chooseBox.width
            const menuOutline = { ...menuBox, width: Math.max( menuBox.x + menuBox.width, chooseRight ) - menuBox.x }

            const left = thumbnail.x - CROP_LEFT_OF_THUMBNAIL
            const top = thumbnail.y - CROP_ABOVE_THUMBNAIL
            const right = Math.min( global.stage.width, Math.max( menuBox.x + menuBox.width, preview.x + preview.width ) + CROP_RIGHT_MARGIN )
            const bottom = menuBox.y + menuBox.height + CROP_BELOW_MENU
            await manifest.capture( t, "empty-workspace", {
                crop     : { x: left, y: top, width: right - left, height: bottom - top },
                callouts : [
                    {
                        at     : { x: thumbnail.x + thumbnail.width / 2, y: thumbnail.y + thumbnail.height + THUMBNAIL_TEXT_BELOW },
                        target : thumbnail,
                        text   : "Workspaces without a custom environment show the default background",
                    },
                    {
                        at     : { x: newBox.x - NEW_BUTTON_TEXT_LEFT, y: newBox.y + newBox.height / 2 },
                        target : newBox,
                        text   : "Create a new custom environment here",
                    },
                    {
                        // One outline around the menu and the button that opens it
                        at     : { x: menuBox.x - MENU_TEXT_LEFT, y: menuBox.y + menuBox.height / 2 },
                        target : menuOutline,
                        join   : [chooseBox],
                        text   : "Choose a custom environment to load here",
                    },
                ],
            } )
        } finally {
            chooseButton?.menu?.bye()
            await shell.hideOverview()
            await shell.activateWorkspace( 0 )
        }
    },
}
