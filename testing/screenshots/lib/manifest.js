/* global global */

/*
 * The manifest of the documentation screenshots. For each annotated image, it has the
 * screenshot, the part of the screenshot to show (crop), and the callouts and legend
 * entries with the stage positions of the actors that they point to. docimages.py reads
 * the manifest and draws the annotated images.
 *
 * All boxes use stage coordinates. With a scaled monitor, Mutter uses logical stage
 * coordinates, and the screenshot is larger than the stage: docimages.py divides the
 * screenshot width by the stage width to get the pixel scale.
 *
 * Manifest format (manifest.json):
 *   {
 *     "version": 1,
 *     "images": [{
 *       "name": "panel-menu",                  // Output file name without ".png"
 *       "screenshot": "screenshots/x.png",    // Relative to the manifest directory
 *       "stage": { "width": 1920, "height": 1080 },
 *       "crop": Box,
 *       "callouts": [
 *         { "text": "...", "target": Box, "side": "left" | "right" },   // In a margin
 *         { "text": "...", "target": Box, "at": { "x": 1, "y": 2 } }   // On the image
 *       ],
 *       "legend": [
 *         { "text": "...", "icon": Box, "side": "left" | "right", "group": "Heading" }
 *       ]
 *     }]
 *   }
 *   Box: { "x": 0, "y": 0, "width": 10, "height": 10 }
 *
 * A callout can also have:
 * - "anchor": { "x": 0, "y": 0.5 }: the end of the leader line as fractions of the target
 *   box (this example is the middle of the left edge).
 * - "join": [Box, ...]: boxes that are in the same outline as the target, for example the
 *   button of a popup menu.
 */

// External imports
import GLib from "gi://GLib"

const MANIFEST_VERSION = 1
const JSON_INDENT = 1

/**
 * @typedef {object} Box
 * @property {number} x - Left edge
 * @property {number} y - Top edge
 * @property {number} width - Width
 * @property {number} height - Height
 */

/**
 * @typedef {object} Callout
 * @property {string} text - The text of the callout
 * @property {Clutter.Actor|Box} target - The actor or the box that the leader line points to
 * @property {"left"|"right"} [side] - Margin for the text, at the side of the crop
 * @property {{x: number, y: number}} [at] - Centre of the text on the image, in stage
 *   coordinates, instead of a side
 * @property {{x: number, y: number}} [anchor] - End of the leader line as fractions of the
 *   target box. The default end is the side of the target next to the margin, or the
 *   nearest point to a text on the image.
 * @property {Array<Clutter.Actor|Box>} [join] - Actors or boxes in the same outline as the
 *   target
 */

/**
 * @typedef {object} LegendEntry
 * @property {string} text - What the icon does
 * @property {Clutter.Actor|Box} icon - The icon button: the legend shows this part of the
 *   screenshot
 * @property {"left"|"right"} side - Margin for the legend entry
 * @property {string} group - Heading of the legend block. The entries of a group show
 *   together.
 */

/**
 * @param {Clutter.Actor} actor - An actor on the stage
 * @returns {Box} The box of the actor in stage coordinates
 */
const boxOf = ( actor ) => {
    const [x, y] = actor.get_transformed_position()
    const [width, height] = actor.get_transformed_size()
    return { x, y, width, height }
}

/**
 * A label actor can be wider than its text (for example, the label of a menu item
 * expands). Use this box for a callout that points to the text.
 * @param {St.Label} label - A label on the stage
 * @returns {Box|null} The box of the text in stage coordinates, or null if the label is not
 *   visible
 */
const textBoxOf = ( label ) => {
    if ( !label?.mapped ) return null
    const [, logicalRect] = label.clutter_text.get_layout().get_pixel_extents()
    const box = boxOf( label.clutter_text )
    return { ...box, width: Math.min( box.width, logicalRect.x + logicalRect.width ) }
}

/**
 * An actor can show its content (for example an image) smaller than the actor, for
 * example with Clutter.ContentGravity.RESIZE_ASPECT. Use this box for a callout that
 * points to the content.
 * @param {Clutter.Actor} actor - An actor with content on the stage
 * @returns {Box|null} The box of the content in stage coordinates, or null if the actor is
 *   not visible
 */
const contentBoxOf = ( actor ) => {
    if ( !actor?.mapped ) return null
    const [x, y] = actor.get_transformed_position()
    const content = actor.get_content_box()
    return { x: x + content.x1, y: y + content.y1, width: content.x2 - content.x1, height: content.y2 - content.y1 }
}

/**
 * An icon button can be larger than its icon, for example a round button with padding. Use
 * this box for a callout that points to the icon of a button that is near other buttons.
 * @param {St.Button} button - A button with an St.Icon child
 * @returns {Box|null} The box of the icon image in stage coordinates, or null if the icon is
 *   not visible
 */
const iconBoxOf = ( button ) => {
    const icon = button?.child
    if ( !icon?.mapped ) return null
    const [x, y] = icon.get_transformed_position()
    // The content box is relative to the actor: the allocation without padding and border
    const content = icon.get_theme_node().get_content_box( icon.get_allocation_box() )
    return { x: x + content.x1, y: y + content.y1, width: content.x2 - content.x1, height: content.y2 - content.y1 }
}

/**
 * @param {Clutter.Actor|Box|null|undefined} target - An actor or a box
 * @returns {boolean} True if the target is an actor
 */
const isActor = ( target ) => typeof target?.get_transformed_position === "function"

/**
 * @param {Clutter.Actor|Box|null|undefined} target - An actor or a box
 * @returns {Box|null} The box, or null if there is no target or the actor is not visible
 */
const toBox = ( target ) => {
    if ( target === null || target === undefined ) return null
    if ( !isActor( target ) ) return target
    return target.mapped ? boxOf( target ) : null
}

/**
 * @param {...Box} boxes - Boxes
 * @returns {Box} The smallest box that contains all the boxes
 */
const unionBox = ( ...boxes ) => {
    const left = Math.min( ...boxes.map( ( box ) => box.x ) )
    const top = Math.min( ...boxes.map( ( box ) => box.y ) )
    const right = Math.max( ...boxes.map( ( box ) => box.x + box.width ) )
    const bottom = Math.max( ...boxes.map( ( box ) => box.y + box.height ) )
    return { x: left, y: top, width: right - left, height: bottom - top }
}

/**
 * Makes a box larger on all sides, and keeps it on the stage.
 * @param {Box} box - The box
 * @param {number} margin - Margin in stage pixels
 * @returns {Box} The larger box
 */
const expandBox = ( box, margin ) => {
    const left = Math.max( 0, box.x - margin )
    const top = Math.max( 0, box.y - margin )
    const right = Math.min( global.stage.width, box.x + box.width + margin )
    const bottom = Math.min( global.stage.height, box.y + box.height + margin )
    return { x: left, y: top, width: right - left, height: bottom - top }
}

/**
 * @param {Box} box - A box
 * @param {number} xFraction - Horizontal position: 0 is the left edge, 1 is the right edge
 * @param {number} yFraction - Vertical position: 0 is the top edge, 1 is the bottom edge
 * @returns {{x: number, y: number}} The point in stage coordinates
 */
const pointIn = ( box, xFraction, yFraction ) => ( { x: box.x + box.width * xFraction, y: box.y + box.height * yFraction } )

/** The manifest file and the images in it. */
class Manifest {
    /**
     * @param {string} path - Path of the manifest file
     */
    constructor( path ) {
        this._path = path
        this._directory = GLib.path_get_dirname( path )
        this._images = []
    }

    /**
     * Takes a screenshot and adds an annotated image to the manifest.
     * @param {import("../../e2e/lib/reporter.js").Reporter} t - The reporter of the scene
     * @param {string} name - Name of the annotated image, and its file name without ".png"
     * @param {object} spec - The image
     * @param {Clutter.Actor|Box} spec.crop - The part of the screenshot to show
     * @param {number} [spec.cropMargin=0] - Margin around the crop, in stage pixels
     * @param {Array<Callout>} [spec.callouts=[]] - Callouts with leader lines
     * @param {Array<LegendEntry>} [spec.legend=[]] - Icons with their meaning, without
     *   leader lines
     * @returns {Promise<boolean>} True if the screenshot is saved and all the targets are
     *   visible
     */
    async capture( t, name, { crop, cropMargin = 0, callouts = [], legend = [] } ) {
        const cropBox = toBox( crop )
        const visibleCallouts = callouts.filter( ( callout ) => toBox( callout.target ) !== null )
        const visibleLegend = legend.filter( ( entry ) => toBox( entry.icon ) !== null )
        const missing = [
            ...callouts.filter( ( callout ) => !visibleCallouts.includes( callout ) ),
            ...legend.filter( ( entry ) => !visibleLegend.includes( entry ) ),
        ].map( ( item ) => item.text )
        t.check( `${name}: the crop and all the targets are visible`, cropBox !== null && missing.length === 0,
            `crop ${cropBox ? "visible" : "not visible"}, targets not visible: ${missing.join( " | " ) || "none"}` )

        const screenshotPath = await t.screenshot( name )
        if ( !t.check( `${name}: the screenshot is saved`, screenshotPath !== null ) || cropBox === null ) return false

        this._images.push( {
            name,
            screenshot : screenshotPath.replace( `${this._directory}/`, "" ),
            stage      : { width: global.stage.width, height: global.stage.height },
            crop       : expandBox( cropBox, cropMargin ),
            callouts   : visibleCallouts.map( ( callout ) => ( {
                text   : callout.text,
                target : toBox( callout.target ),
                ...( callout.at ? { at: callout.at } : { side: callout.side ?? "right" } ),
                ...( callout.anchor ? { anchor: callout.anchor } : {} ),
                ...( callout.join ? { join: callout.join.map( toBox ).filter( ( box ) => box !== null ) } : {} ),
            } ) ),
            legend: visibleLegend.map( ( entry ) => ( {
                text  : entry.text,
                icon  : toBox( entry.icon ),
                side  : entry.side ?? "right",
                group : entry.group,
            } ) ),
        } )
        this._write()
        return missing.length === 0
    }

    /** Writes the manifest file again. Thus the images before a failure are kept. */
    _write() {
        const content = { version: MANIFEST_VERSION, images: this._images }
        GLib.file_set_contents( this._path, JSON.stringify( content, null, JSON_INDENT ) + "\n" )
    }
}

export { Manifest, boxOf, textBoxOf, contentBoxOf, iconBoxOf, toBox, unionBox, expandBox, pointIn }
