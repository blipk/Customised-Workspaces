/*
 * Automation script for the documentation screenshots of the Customised Workspaces
 * extension.
 *
 * run.sh starts testing/e2e/run.sh with this file and with the fixtures of this directory.
 * GNOME Shell imports the module and calls run() after start-up (see js/ui/scripting.js in
 * GNOME Shell). Each scene puts the user interface in a state, takes a screenshot, and adds
 * the annotated image to the manifest (lib/manifest.js). docimages.py then draws the
 * annotated images.
 *
 * The scenes report checks as the end-to-end test suites do. Thus testing/e2e/run.sh shows
 * failures, extension errors and GNOME Shell warnings.
 *
 * Do not export functions with an underscore in their name: scripting.js calls them as
 * performance event handlers.
 */

// External imports
import GLib from "gi://GLib"

import * as Config from "resource:///org/gnome/shell/misc/config.js"
import * as Main from "resource:///org/gnome/shell/ui/main.js"
import * as Scripting from "resource:///org/gnome/shell/ui/scripting.js"

// Internal imports
import { Reporter } from "../e2e/lib/reporter.js"
import * as shell from "../e2e/lib/shell.js"
import * as worksets from "../e2e/lib/worksets.js"
import { Manifest } from "./lib/manifest.js"
import { setMonitorScale } from "./lib/display.js"
import panelMenu from "./scenes/panelMenu.js"
import extensionOptions from "./scenes/extensionOptions.js"
import overview from "./scenes/overview.js"
import emptyWorkspace from "./scenes/emptyWorkspace.js"
import editorDialog from "./scenes/editorDialog.js"

// The scenes run in this order in one GNOME Shell session
const SCENES = [
    panelMenu,
    extensionOptions,
    overview,
    emptyWorkspace,
    editorDialog,
]

const MANIFEST_FILE_NAME = "manifest.json"
// With the 3840x2160 virtual monitor of run.sh, the user interface has the size of a
// 1920x1080 monitor
const MONITOR_SCALE = 2
// Before GNOME Shell enables the extensions, it can wait for D-Bus services that the
// isolated session does not have
const EXTENSION_ACTIVE_TIMEOUT_MS = 60000
// The wallpapers load in the background (GNOME Shell 51 and later)
const STARTUP_SETTLE_MS = 3000

/**
 * Selects the scenes to run from a comma separated list of scene names.
 * @param {string|null} filter - The list, or null or "" for all scenes
 * @returns {Array<{name: string, run: function(Reporter, Manifest): Promise<void>}>} The
 *   scenes, in run order
 */
const selectScenes = ( filter ) => {
    const names = ( filter ?? "" ).split( "," ).map( ( name ) => name.trim() ).filter( ( name ) => name !== "" )
    if ( names.length === 0 ) return SCENES
    return SCENES.filter( ( scene ) => names.includes( scene.name ) )
}

/** Runs the selected scenes. Called by GNOME Shell (js/ui/scripting.js). */
export async function run() {
    // The GNOME Shell performance helper stops after 30 s without calls.
    // See testing/e2e/run-tests.js.
    await Scripting.disableHelperAutoExit()

    const outputDir = GLib.getenv( "WSE2E_OUTPUT_DIR" )
    const reporter = new Reporter( {
        resultsPath   : GLib.getenv( "WSE2E_RESULTS_FILE" ),
        screenshotDir : GLib.getenv( "WSE2E_SCREENSHOT_DIR" ),
    } )
    const manifest = new Manifest( GLib.build_filenamev( [outputDir, MANIFEST_FILE_NAME] ) )
    reporter.note( `GNOME Shell ${Config.PACKAGE_VERSION}` )

    const scenes = selectScenes( GLib.getenv( "WSE2E_SUITES" ) )
    reporter.note( `scenes: ${scenes.map( ( scene ) => scene.name ).join( ", " ) || "none (check --scenes)"}` )

    const active = await shell.waitFor( worksets.isActive, EXTENSION_ACTIVE_TIMEOUT_MS )
    const extensionState = `state ${worksets.extension()?.state}, error ${worksets.extension()?.error}`
    if ( reporter.check( "the extension is active", active, extensionState ) ) {
        let scaled = false
        try {
            scaled = await setMonitorScale( MONITOR_SCALE )
        } catch ( e ) {
            reporter.note( `Could not set the monitor scale: ${e}` )
        }
        const scale = Main.layoutManager.primaryMonitor?.geometry_scale
        reporter.check( `the monitor scale is ${MONITOR_SCALE}`, scaled, `scale ${scale}` )
        await shell.sleep( STARTUP_SETTLE_MS )
        await shell.prepareInput()
        for ( const scene of scenes )
            await reporter.runSuite( { name: scene.name, run: ( t ) => scene.run( t, manifest ) } )
    }

    reporter.finish()
    if ( reporter.failed > 0 )
        throw new Error( `${reporter.failed} checks failed` )
}
