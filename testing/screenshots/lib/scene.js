/*
 * Helpers for the documentation scenes: the panel menu of the extension, the environment
 * menu items, and a pointer position where the pointer does not change the look of the
 * user interface.
 */

// External imports
import * as Main from "resource:///org/gnome/shell/ui/main.js"

// Internal imports
import * as shell from "../../e2e/lib/shell.js"
import * as worksets from "../../e2e/lib/worksets.js"

const MENU_SETTLE_MS = 800
const SUBMENU_SETTLE_MS = 800
// Click on the label part of a menu item, not on its icon buttons
const LABEL_CLICK_POSITION = { x: 0.25 }
// Pointer position as fractions of the primary monitor: on the wallpaper, at the left of
// the panel menu
const PARKED_POINTER_POSITION = { x: 0.08, y: 0.92 }

/** @returns {object} The panel indicator of the extension (WorksetsIndicator) */
const indicator = () => worksets.instance().worksetsIndicator

/**
 * Moves the pointer to the wallpaper. Then no menu item shows the hover style, and no
 * tooltip opens.
 */
const parkPointer = async () => {
    const monitor = Main.layoutManager.primaryMonitor
    await shell.movePointer( {
        x : monitor.x + monitor.width * PARKED_POINTER_POSITION.x,
        y : monitor.y + monitor.height * PARKED_POINTER_POSITION.y,
    } )
}

/**
 * Opens the panel menu with a click on the panel icon, as a user does.
 * @returns {Promise<boolean>} True if the menu is open
 */
const openMenu = async () => {
    if ( !indicator().menu.isOpen ) {
        await shell.click( indicator() )
        await shell.sleep( MENU_SETTLE_MS )
    }
    return indicator().menu.isOpen
}

/** Closes the panel menu. */
const closeMenu = async () => {
    indicator().menu.close()
    await shell.sleep( MENU_SETTLE_MS )
}

/**
 * @param {string} name - Name of an environment
 * @returns {object|undefined} The menu item of the environment (PopupSubMenuMenuItem)
 */
const environmentItem = ( name ) => indicator()._worksetMenuItemsGetAll().find( ( item ) => item.workset?.WorksetName === name )

/**
 * @param {object} item - The menu item of an environment
 * @returns {St.Button|undefined} The button at the left of the item: "switch to" or
 *   "load here"
 */
const ornamentButton = ( item ) => item?.get_children().find( ( child ) => child.iconButtons )?.iconButtons[0]

/**
 * @param {object} parent - An actor that has icon buttons of uiUtils.createIconButton()
 * @param {string} iconName - The icon name of the button
 * @returns {St.Button|undefined} The icon button
 */
const iconButton = ( parent, iconName ) => parent?.iconButtons?.find( ( button ) => button.icon?.icon_name === iconName )

/**
 * Opens the details of an environment with a click on its menu item.
 * @param {object} item - The menu item of the environment
 * @returns {Promise<boolean>} True if the details are open
 */
const openDetails = async ( item ) => {
    await shell.click( item, LABEL_CLICK_POSITION )
    await shell.sleep( SUBMENU_SETTLE_MS )
    return item.worksetPopupMenu?.menu.isOpen === true
}

export { indicator, parkPointer, openMenu, closeMenu, environmentItem, ornamentButton, iconButton, openDetails, LABEL_CLICK_POSITION }
