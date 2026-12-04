/*
 * Monitor scale of the documentation session. GNOME Settings uses the same D-Bus API of
 * Mutter (org.gnome.Mutter.DisplayConfig) to change the scale of a monitor.
 *
 * The documentation session uses a 3840x2160 virtual monitor with scale 2. Thus the user
 * interface has the size of a 1920x1080 monitor, with sharp text and icons.
 */

// External imports
import Gio from "gi://Gio"
import GLib from "gi://GLib"

import * as Main from "resource:///org/gnome/shell/ui/main.js"

// Internal imports
import { waitFor } from "../../e2e/lib/shell.js"

const DISPLAY_CONFIG_NAME = "org.gnome.Mutter.DisplayConfig"
const DISPLAY_CONFIG_PATH = "/org/gnome/Mutter/DisplayConfig"
const GET_CURRENT_STATE_TYPE = "(ua((ssss)a(siiddada{sv})a{sv})a(iiduba(ssss)a{sv})a{sv})"
const APPLY_MONITORS_CONFIG_TYPE = "(uua(iiduba(ssa{sv}))a{sv})"
// ApplyMonitorsConfig methods: 0 verify, 1 temporary, 2 persistent
const APPLY_METHOD_TEMPORARY = 1
const TRANSFORM_NORMAL = 0
const CALL_TIMEOUT_MS = 5000
const SCALE_TIMEOUT_MS = 10000

/**
 * Calls a method of the Mutter display configuration API on the session bus.
 * @param {string} method - Method name
 * @param {GLib.Variant|null} parameters - Parameters
 * @param {string|null} replyType - GVariant type of the reply
 * @returns {Promise<GLib.Variant>} The reply
 */
const callDisplayConfig = ( method, parameters, replyType ) => new Promise( ( resolve, reject ) => {
    Gio.DBus.session.call(
        DISPLAY_CONFIG_NAME, DISPLAY_CONFIG_PATH, DISPLAY_CONFIG_NAME, method, parameters,
        replyType ? new GLib.VariantType( replyType ) : null, Gio.DBusCallFlags.NONE, CALL_TIMEOUT_MS, null,
        ( connection, result ) => {
            try {
                resolve( connection.call_finish( result ) )
            } catch ( e ) {
                reject( e )
            }
        }
    )
} )

/**
 * Sets the scale of the primary monitor until the session ends, and waits until GNOME Shell
 * uses it. The session must have one monitor.
 * @param {number} scale - The monitor scale, for example 2
 * @returns {Promise<boolean>} True if the primary monitor has the scale
 */
const setMonitorScale = async ( scale ) => {
    const state = await callDisplayConfig( "GetCurrentState", null, GET_CURRENT_STATE_TYPE )
    const [serial, monitors] = state.recursiveUnpack()
    const [[[connector], modes]] = monitors
    const [currentModeId] = modes.find( ( mode ) => mode[6]["is-current"] ) ?? modes[0]

    const logicalMonitors = [[0, 0, scale, TRANSFORM_NORMAL, true, [[connector, currentModeId, {}]]]]
    await callDisplayConfig(
        "ApplyMonitorsConfig",
        new GLib.Variant( APPLY_MONITORS_CONFIG_TYPE, [serial, APPLY_METHOD_TEMPORARY, logicalMonitors, {}] ),
        null
    )
    return waitFor( () => Main.layoutManager.primaryMonitor?.geometry_scale === scale, SCALE_TIMEOUT_MS )
}

export { setMonitorScale }
