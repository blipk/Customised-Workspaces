/*
 * Scene "overview": the overview on the workspace of the "Primary" custom environment, with
 * the overlay and the workspace thumbnails. Annotated image: overview.png.
 */

// External imports
import * as Main from "resource:///org/gnome/shell/ui/main.js"

// Internal imports
import * as shell from "../../e2e/lib/shell.js"
import * as worksets from "../../e2e/lib/worksets.js"
import * as scene from "../lib/scene.js"
import { pointIn, toBox, unionBox } from "../lib/manifest.js"

const WORKSPACE_INDEX = 0
// The wallpapers of the thumbnails load in the background
const WALLPAPER_SETTLE_MS = 1500
// Centres of the callout texts, as fractions of the workspace preview. The texts must not
// overlap each other, or the moon of the wallpaper (at the top right).
const NAME_TEXT_POSITION = [0.15, 0.3]
const THUMBNAILS_TEXT_POSITION = [0.42, 0.12]
const BUTTONS_TEXT_POSITION = [0.84, 0.5]
const NEXT_WORKSPACE_TEXT_POSITION = [0.84, 0.75]

export default {
    name: "overview",

    async run( t, manifest ) {
        try {
            t.check( "the first workspace is active", await shell.activateWorkspace( WORKSPACE_INDEX ) )
            t.check( "the overview opens", await shell.showOverview() )
            await shell.sleep( WALLPAPER_SETTLE_MS )
            await scene.parkPointer()

            const views = worksets.views()
            const view = views.wsvWorkspaces[WORKSPACE_INDEX]
            const nextView = views.wsvWorkspaces[WORKSPACE_INDEX + 1]
            const [label, buttons] = view?._worksetOverlayBox?.get_children() ?? []
            const preview = toBox( view )
            const thumbnails = views.thumbnailBoxes.map( ( thumbnail ) => toBox( thumbnail ) ).filter( ( box ) => box )
            t.check( "the overview shows the environment overlay", Boolean( label && buttons && preview ) )
            t.check( "the overview shows the workspace thumbnails", thumbnails.length > 0 )
            if ( !preview || thumbnails.length === 0 ) return
            const textAt = ( [x, y] ) => pointIn( preview, x, y )
            const { width, height } = Main.layoutManager.primaryMonitor

            await manifest.capture( t, "overview", {
                crop     : { x: 0, y: 0, width, height },
                callouts : [
                    { at: textAt( NAME_TEXT_POSITION ), target: label, text: "Name of the custom environment" },
                    {
                        at     : textAt( THUMBNAILS_TEXT_POSITION ),
                        target : unionBox( ...thumbnails ),
                        text   : "Thumbnails show each custom environment name and background",
                    },
                    {
                        at     : textAt( BUTTONS_TEXT_POSITION ),
                        target : buttons,
                        text   : "Edit the custom environment, change its background, or close it",
                    },
                    { at: textAt( NEXT_WORKSPACE_TEXT_POSITION ), target: nextView, text: "Each custom environment has its own background" },
                ],
            } )
        } finally {
            await shell.hideOverview()
        }
    },
}
