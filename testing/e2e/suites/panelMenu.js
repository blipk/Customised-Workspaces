/*
 * Suite "panel-menu": the panel menu, the option items, the "Add app to all environments" flow
 * (choose the application, then its position) and the overview overlay buttons work with real
 * pointer and keyboard input. GNOME Shell 51 changed the menu APIs and moved menu input handling
 * to Clutter gestures and key controllers.
 */

// External imports
import St from "gi://St"
import Clutter from "gi://Clutter"

// Internal imports
import * as shell from "../lib/shell.js"
import * as worksets from "../lib/worksets.js"

const MENU_SETTLE_MS = 800
const SUBMENU_SETTLE_MS = 500
const DIALOG_SETTLE_MS = 600
// Click on the label part of a menu item, not on its icon buttons
const LABEL_CLICK_POSITION = { x: 0.25 }
const POSITION_KEY = "all-environments-app-position"
const ADD_TO_ALL_LABEL = "Add app to all environments"
// The position dialog selects the last position, thus typing replaces it
const TYPED_POSITION = 2
const TYPE_POSITION_KEYS = [Clutter.KEY_2, Clutter.KEY_Return]
const CHOSEN_APP = { name: "org.gnome.Calculator.desktop", displayName: "Calculator", icon: "", exec: "gnome-calculator" }
const CANCELLED_APP = { name: "org.gnome.Settings.desktop", displayName: "Settings", icon: "", exec: "gnome-control-center" }

// The editor dialog shows the first ten workspaces in two rows
const WORKSPACE_CHECK_BOX_COUNT = 10
const WORKSPACE_CHECK_BOX_COLUMNS = 5
// Check boxes to click: one in each row
const FIRST_ROW_CHECK_BOX = 2
const SECOND_ROW_CHECK_BOX = 6
// Maximum difference in pixels between centres or edges that must be aligned
const ALIGNMENT_TOLERANCE = 1

// Order of the options in the "Extension Options" submenu (OPTION_MENU_ORDER in
// panelIndicator.js). The saved options keep their own order.
const OPTION_MENU_ORDER = [
    "ShowNotifications",
    "ShowHelpers",
    "IsolateWorkspaces",
    "ShowWorkspaceOverlay",
    "ShowOverlayThumbnailLabels",
    "HideAppList",
    "DisableWallpaperManagement",
    "CliSwitch",
    "ReverseMenu",
    "DebugMode",
    "GrayscaleIcon",
    "ShowPanelIndicator",
]

const describeClick = ( { hit, picked } ) => ( hit ? "" : `pointer was on ${picked}` )

/**
 * @param {Clutter.Actor} actor - An actor on the stage
 * @returns {{top: number, bottom: number}} The top and bottom edges of the actor on the stage
 */
const verticalEdges = ( actor ) => {
    const [, y] = actor.get_transformed_position()
    const [, height] = actor.get_transformed_size()
    return { top: y, bottom: y + height }
}

/**
 * Checks the two button columns at the sides of the background image in the details of an
 * environment. The left column has the height of the image, with the light or dark mode
 * button at the top and the favourites button at the bottom.
 * @param {import("../lib/reporter.js").Reporter} t - The reporter
 * @param {PopupMenu.PopupMenuItem} workItem - The environment item, with its details open
 */
const checkBackgroundButtonColumns = ( t, workItem ) => {
    // The left column has two buttons, and the right column has the background styles
    const [leftColumn, rightColumn] = ( workItem?.bgMenuButton?.get_children() ?? [] )
        .filter( ( child ) => child.iconButtons )
        .sort( ( first, second ) => first.iconButtons.length - second.iconButtons.length )
    if ( !t.check( "the details show the button columns at the sides of the background", Boolean( leftColumn && rightColumn ) ) )
        return
    const [darkModeButton, favouritesButton] = leftColumn.iconButtons
    const column = verticalEdges( leftColumn )
    const image = verticalEdges( rightColumn )
    const darkMode = verticalEdges( darkModeButton )
    const favourites = verticalEdges( favouritesButton )
    const aligned = ( first, second ) => Math.abs( first - second ) <= ALIGNMENT_TOLERANCE
    t.check( "the left button column has the height of the background", aligned( column.top, image.top ) && aligned( column.bottom, image.bottom ),
        `column ${column.top}-${column.bottom}, right column ${image.top}-${image.bottom}` )
    t.check( "the light or dark mode button is at the top, and the favourites button is at the bottom",
        aligned( darkMode.top, column.top ) && aligned( favourites.bottom, column.bottom ),
        `light or dark mode top ${darkMode.top}, favourites bottom ${favourites.bottom}, column ${column.top}-${column.bottom}` )
}

/**
 * Checks the workspace check boxes of the editor dialog: they are aligned in a grid, and only
 * one can be selected.
 * @param {import("../lib/reporter.js").Reporter} t - The reporter
 * @param {Clutter.Actor} dialog - The open editor dialog
 */
const checkWorkspaceCheckBoxes = async ( t, dialog ) => {
    const boxes = dialog?._propertyBoxes?.find( ( box ) => box?._boolBox )?._boolBox ?? []
    if ( !t.check( "the editor dialog has one group of ten workspace check boxes", boxes.length === WORKSPACE_CHECK_BOX_COUNT, `${boxes.length}` ) )
        return
    const centreX = ( actor ) => shell.actorCenter( actor ).x
    const misaligned = boxes.filter( ( box, index ) =>
        Math.abs( centreX( box._boolBoxMessage ) - centreX( box._boolBoxEditorElement ) ) > ALIGNMENT_TOLERANCE ||
        ( index >= WORKSPACE_CHECK_BOX_COLUMNS &&
          Math.abs( centreX( box ) - centreX( boxes[index - WORKSPACE_CHECK_BOX_COLUMNS] ) ) > ALIGNMENT_TOLERANCE ) )
    t.check( "each workspace label is centred above its check box, and the columns of the rows are aligned", misaligned.length === 0,
        `misaligned: ${misaligned.map( ( box ) => box._boolBoxMessage.text ).join( ", " ) || "none"}` )

    // The indexes of the selected check boxes, for example "2"
    const selected = () => boxes.map( ( box, index ) => ( box._boolBoxEditorElement.checked ? index : -1 ) )
        .filter( ( index ) => index > -1 ).join( "," )
    const clickCheckBox = async ( index ) => describeClick( await shell.click( boxes[index]._boolBoxEditorElement ) )
    let detail = await clickCheckBox( FIRST_ROW_CHECK_BOX )
    t.check( "a click on a workspace check box selects only that workspace",
        selected() === String( FIRST_ROW_CHECK_BOX ), `${selected()} ${detail}` )
    detail = await clickCheckBox( SECOND_ROW_CHECK_BOX )
    t.check( "a click on a check box in the other row clears the first row",
        selected() === String( SECOND_ROW_CHECK_BOX ), `${selected()} ${detail}` )
    detail = await clickCheckBox( SECOND_ROW_CHECK_BOX )
    t.check( "a second click clears the check box", selected() === "", `${selected()} ${detail}` )
}

const hasFavourite = ( app ) => worksets.session().Worksets.some( ( workset ) => workset.FavApps.some( ( favApp ) => favApp.name === app.name ) )

export default {
    name: "panel-menu",

    async run( t ) {
        const indicator = worksets.instance().worksetsIndicator
        const session = worksets.session()
        const savedPosition = worksets.options().AllEnvironmentsAppPosition
        const savedNotifications = worksets.options().ShowNotifications
        const savedFavourites = session.Worksets.map( ( workset ) => workset.FavApps.map( ( favApp ) => ( { ...favApp } ) ) )
        const savedOptionOrder = Object.keys( worksets.options() ).join( "," )
        // Open the menu as a user does, with a click on the panel icon
        const openMenu = async () => {
            const result = await shell.click( indicator )
            await shell.sleep( MENU_SETTLE_MS )
            return result
        }
        await shell.hideOverview()

        try {
            let clickResult = await openMenu()
            t.check( "a click on the panel icon opens the panel menu", indicator.menu.isOpen, describeClick( clickResult ) )

            // Extension Options submenu
            const optionsItem = indicator.optionsMenuItem
            const emissions = await shell.recordSignals(
                [[optionsItem, "button-press-event"], [optionsItem, "button-release-event"], [optionsItem.menu, "open-state-changed"]],
                async () => { clickResult = await shell.click( optionsItem, LABEL_CLICK_POSITION ) }
            )
            await shell.sleep( SUBMENU_SETTLE_MS )
            t.check( "the click lands on 'Extension Options'", clickResult.hit, describeClick( clickResult ) )
            t.check( "the panel menu stays open", indicator.menu.isOpen )
            t.check( "the options submenu opens", optionsItem.menu.isOpen, `signals: ${emissions.join( " " ) || "none"}` )
            t.check( "the options submenu has the 'Add app to all environments' item",
                indicator.optionsMenuItems.some( ( item ) => item.label?.text === ADD_TO_ALL_LABEL ), `${indicator.optionsMenuItems.length} items` )
            const menuOrder = indicator.optionsMenuItems.filter( ( item ) => item.optionName ).map( ( item ) => item.optionName ).join( "," )
            const expectedOrder = OPTION_MENU_ORDER.filter( ( optionName ) => optionName in worksets.options() ).join( "," )
            t.check( "the options submenu shows the options in the menu order, with 'Show panel indicator' last",
                menuOrder === expectedOrder, menuOrder )
            t.check( "'Add app to all environments' is the last item of the options submenu",
                indicator.optionsMenuItems.at( -1 )?.label?.text === ADD_TO_ALL_LABEL )
            t.check( "the saved options keep their order", Object.keys( worksets.options() ).join( "," ) === savedOptionOrder,
                Object.keys( worksets.options() ).join( "," ) )
            await t.screenshot( "options" )

            const notificationsItem = indicator.optionsMenuItems.find( ( item ) => item.optionName === "ShowNotifications" )
            clickResult = await shell.click( notificationsItem, LABEL_CLICK_POSITION )
            t.check( "a click on a switch option toggles it", worksets.options().ShowNotifications === !savedNotifications,
                `${savedNotifications} -> ${worksets.options().ShowNotifications} ${describeClick( clickResult )}` )
            clickResult = await shell.click( notificationsItem, LABEL_CLICK_POSITION )
            t.check( "a second click toggles it back", worksets.options().ShowNotifications === savedNotifications,
                `${worksets.options().ShowNotifications} ${describeClick( clickResult )}` )

            // "Add app to all environments": one click, then the application chooser, then the position dialog.
            // The application chooser is a separate GTK process, thus the suite gives the chosen application.
            t.check( "the options submenu has no separate position option",
                !indicator.optionsMenuItems.some( ( item ) => item.optionName === "AllEnvironmentsAppPosition" ) )
            const addToAllItem = indicator.optionsMenuItems.find( ( item ) => item.label?.text === ADD_TO_ALL_LABEL )
            indicator._chooseApplication = ( _targetName, onChosen ) => onChosen( CHOSEN_APP )
            clickResult = await shell.click( addToAllItem, LABEL_CLICK_POSITION )
            await shell.sleep( DIALOG_SETTLE_MS )
            const [dialog] = shell.visibleModalDialogs()
            t.check( "one click on 'Add app to all environments' opens the position dialog after the application is chosen",
                Boolean( dialog ), describeClick( clickResult ) )
            t.check( "the position dialog names the application",
                Boolean( shell.findActor( dialog, ( actor ) => actor instanceof St.Label && actor.text?.includes( CHOSEN_APP.displayName ) ) ) )
            const entryText = dialog?.stEntryUText?.get_text()
            const selectedText = dialog?.stEntryUText?.clutter_text.get_selection()
            t.check( "the position dialog shows the last position, selected",
                entryText === String( savedPosition ) && selectedText === entryText, `text '${entryText}', selected '${selectedText}'` )
            await t.screenshot( "position-dialog" )

            await shell.pressKeys( ...TYPE_POSITION_KEYS )
            await shell.sleep( DIALOG_SETTLE_MS )
            t.check( "the application is added at the typed position in all environments",
                session.Worksets.every( ( workset ) => workset.FavApps[TYPED_POSITION - 1]?.name === CHOSEN_APP.name ),
                session.Worksets.map( ( workset ) => workset.FavApps.map( ( favApp ) => favApp.name ).join( "|" ) ).join( " ; " ) )
            const savedSetting = worksets.settings().get_int( POSITION_KEY )
            t.check( "the typed position is kept as the last position",
                worksets.options().AllEnvironmentsAppPosition === TYPED_POSITION && savedSetting === TYPED_POSITION,
                `option ${worksets.options().AllEnvironmentsAppPosition}, setting ${savedSetting}` )
            t.check( "the position dialog closes", shell.visibleModalDialogs().length === 0, `${shell.visibleModalDialogs().length} visible` )

            // Cancel in the position dialog adds nothing
            indicator._chooseApplication = ( _targetName, onChosen ) => onChosen( CANCELLED_APP )
            indicator._addApplicationToAllEnvironments()
            await shell.sleep( DIALOG_SETTLE_MS )
            t.check( "the position dialog opens again", shell.visibleModalDialogs().length === 1 )
            await shell.pressKeys( Clutter.KEY_Escape )
            await shell.sleep( DIALOG_SETTLE_MS )
            t.check( "Cancel closes the position dialog", shell.visibleModalDialogs().length === 0, `${shell.visibleModalDialogs().length} visible` )
            t.check( "Cancel adds the application to no environment", !hasFavourite( CANCELLED_APP ) )

            // Details of an environment
            indicator.menu.close()
            await shell.sleep( SUBMENU_SETTLE_MS )
            await openMenu()
            const workItem = indicator._worksetMenuItemsGetAll().find( ( item ) => item.workset?.WorksetName === worksets.WORK.name )
            clickResult = await shell.click( workItem, LABEL_CLICK_POSITION )
            await shell.sleep( SUBMENU_SETTLE_MS )
            t.check( "a click on an environment opens its details",
                indicator.popUpMenus.length === 1 && workItem?.worksetPopupMenu?.menu.isOpen === true, describeClick( clickResult ) )
            checkBackgroundButtonColumns( t, workItem )
            await t.screenshot( "environment-details" )
            indicator.menu.close()
            await shell.sleep( SUBMENU_SETTLE_MS )

            // Overview overlay button
            t.check( "overview opens", await shell.showOverview() )
            const overlay = worksets.views().wsvWorkspaces[shell.activeWorkspaceIndex()]?._worksetOverlayBox
            const editButton = overlay?.get_children()[1]?.get_children()
                .find( ( button ) => button.icon?.icon_name === "document-edit-symbolic" )
            if ( t.check( "the overlay has an edit button", Boolean( editButton ) ) ) {
                clickResult = await shell.click( editButton )
                await shell.sleep( DIALOG_SETTLE_MS )
                t.check( "the edit button opens the editor dialog", shell.visibleModalDialogs().length === 1, describeClick( clickResult ) )
                await t.screenshot( "editor-dialog" )
                await checkWorkspaceCheckBoxes( t, shell.visibleModalDialogs()[0] )
                const savedMaps = worksets.workspaceMapsText( session.workspaceMaps, WORKSPACE_CHECK_BOX_COUNT, "defaultWorkset" )
                await shell.pressKeys( Clutter.KEY_Escape )
                await shell.sleep( DIALOG_SETTLE_MS )
                const openDialogs = shell.visibleModalDialogs().length
                t.check( "Escape closes the editor dialog", openDialogs === 0, `${openDialogs} visible` )
                const maps = worksets.workspaceMapsText( session.workspaceMaps, WORKSPACE_CHECK_BOX_COUNT, "defaultWorkset" )
                t.check( "Escape (Cancel) does not change the workspaces of the environments", maps === savedMaps, `${savedMaps} -> ${maps}` )
            }
            await shell.hideOverview()
        } finally {
            indicator.menu.close()
            // Use the application chooser of the class again
            delete indicator._chooseApplication
            session.Worksets.forEach( ( workset, index ) => { workset.FavApps = savedFavourites[index] } )
            worksets.options().AllEnvironmentsAppPosition = savedPosition
            worksets.options().ShowNotifications = savedNotifications
            session.saveSession()
            session.setFavorites()
        }
    },
}
