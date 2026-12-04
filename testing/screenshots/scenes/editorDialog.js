/*
 * Scene "editor-dialog": the dialog that edits a custom environment. The edit button of the
 * overview overlay opens it. Annotated image: editor-dialog.png.
 */

// External imports
import St from "gi://St"
import Clutter from "gi://Clutter"

// Internal imports
import * as shell from "../../e2e/lib/shell.js"
import * as worksets from "../../e2e/lib/worksets.js"
import * as scene from "../lib/scene.js"

const WORKSPACE_INDEX = 0
const DIALOG_SETTLE_MS = 800
const CROP_MARGIN = 48

export default {
    name: "editor-dialog",

    async run( t, manifest ) {
        try {
            t.check( "the first workspace is active", await shell.activateWorkspace( WORKSPACE_INDEX ) )
            t.check( "the overview opens", await shell.showOverview() )

            const [, buttons] = worksets.views().wsvWorkspaces[WORKSPACE_INDEX]?._worksetOverlayBox?.get_children() ?? []
            const editButton = scene.iconButton( buttons, "document-edit-symbolic" )
            if ( !t.check( "the overlay has an edit button", Boolean( editButton ) ) ) return
            await shell.click( editButton )
            await shell.sleep( DIALOG_SETTLE_MS )
            const [dialog] = shell.visibleModalDialogs()
            t.check( "the edit button opens the editor dialog", Boolean( dialog ) )
            if ( !dialog ) return
            await scene.parkPointer()

            const propertyBoxes = dialog._propertyBoxes.filter( ( box ) => box )
            // The row with the "Name" label and the text entry, and the grid of workspaces
            const nameRow = propertyBoxes.find( ( box ) => box._propertyBoxEditorElement instanceof St.Entry )
            const workspaceGrid = propertyBoxes.find( ( box ) => box._boolGrid )?._boolGrid

            await manifest.capture( t, "editor-dialog", {
                crop       : dialog.dialogLayout,
                cropMargin : CROP_MARGIN,
                callouts   : [
                    { side: "left", target: nameRow, text: "Name of the custom environment" },
                    { side: "right", target: workspaceGrid, text: "Opens automatically on the selected workspace" },
                ],
            } )
            await shell.pressKeys( Clutter.KEY_Escape )
            await shell.sleep( DIALOG_SETTLE_MS )
        } finally {
            await shell.hideOverview()
        }
    },
}
