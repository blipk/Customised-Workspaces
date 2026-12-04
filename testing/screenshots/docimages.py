#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = ["pillow>=11.0"]
# ///
"""Image tool for the documentation screenshots of the Customised Workspaces extension.

Commands:

- ``wallpapers OUT_DIR``: writes the gradient wallpapers that the documentation session uses.
- ``annotate MANIFEST OUT_DIR``: reads the manifest that ``capture.js`` writes, and writes one
  annotated PNG image for each entry: a crop of the screenshot with callouts, leader lines
  and an icon legend.

See README.md in this directory.
"""

import argparse
import colorsys
import json
import math
import random
import subprocess
import sys
from dataclasses import dataclass, field
from itertools import combinations
from pathlib import Path
from typing import Literal

from PIL import Image, ImageChops, ImageDraw, ImageFont

type Font = ImageFont.FreeTypeFont | ImageFont.ImageFont
type Point = tuple[float, float]
type Side = Literal["left", "right"]
type Align = Literal["left", "right", "center"]
type Rgba = tuple[int, int, int, int]

# Wallpapers: flat landscapes in the shades of one hue. Each wallpaper has a different hue.

# The documentation session uses a 3840x2160 monitor with scale 2
WALLPAPER_SIZE = (3840, 2160)
# Polygons are not antialiased in Pillow, thus the wallpapers are drawn larger and then reduced
WALLPAPER_SUPERSAMPLING = 2
DEGREES_PER_TURN = 360
RGB_MAX = 255
# A sky gradient that changes more near the horizon
SKY_GRADIENT_EXPONENT = 1.6
# Light rings around the moon or the sun: (radius as a multiple of the disc radius, opacity)
DISC_HALO_RINGS = ((2.6, 10), (2.0, 16), (1.5, 24))
STAR_ZONE_HEIGHT = 0.5
STAR_RADIUS_RANGE = (1.2, 3.2)
STAR_OPACITY_RANGE = (90, 220)
# Points of a ridge profile: 2 ** MOUNTAIN_LEVELS + 1 for mountains, HILL_POINTS for hills
MOUNTAIN_LEVELS = 9
HILL_POINTS = 600
# Sine waves of the hills: (cycles across the wallpaper, relative amplitude)
HILL_WAVES = ((1.1, 1.0), (2.3, 0.45), (4.7, 0.18))


@dataclass(frozen=True)
class Ridge:
    """One layer of the landscape, filled down to the bottom of the wallpaper.

    Attributes:
        base: Lowest point of the ridge line, as a fraction of the wallpaper height.
        height: Height of the highest peak above the base, as a fraction of the height.
        lightness: HLS lightness of the layer (0 to 1).
        roughness: 0 for smooth hills. More than 0 for mountains: the part of the height
            that each smaller level of peaks keeps (midpoint displacement).
        seed: Random seed of the ridge line.
    """

    base: float
    height: float
    lightness: float
    roughness: float
    seed: int


@dataclass(frozen=True)
class Disc:
    """A moon or a sun, behind the ridges.

    Attributes:
        center: Centre as fractions of the wallpaper width and height.
        radius: Radius as a fraction of the wallpaper width.
        lightness: HLS lightness of the disc.
    """

    center: Point
    radius: float
    lightness: float


@dataclass(frozen=True)
class LandscapeDesign:
    """A wallpaper: a sky, an optional moon or sun with stars, and ridges, all in one hue.

    Attributes:
        name: File name without the extension.
        hue: Hue in degrees.
        saturation: HLS saturation of all the colours.
        sky: Lightness of the sky at the top and at the horizon (the base of the first ridge).
        disc: The moon or the sun, or None.
        stars: Number of stars.
        ridges: The layers, from the farthest to the nearest.
    """

    name: str
    hue: float
    saturation: float
    sky: tuple[float, float]
    disc: Disc | None
    stars: int
    ridges: tuple[Ridge, ...]

    def color(self, lightness: float, opacity: int = RGB_MAX) -> Rgba:
        """Returns the colour of the design with a lightness, as RGBA values."""
        red, green, blue = colorsys.hls_to_rgb(self.hue / DEGREES_PER_TURN, lightness, self.saturation)
        return (round(red * RGB_MAX), round(green * RGB_MAX), round(blue * RGB_MAX), opacity)


WALLPAPER_DESIGNS: tuple[LandscapeDesign, ...] = (
    # Night mountains with a moon (the "Primary" custom environment)
    LandscapeDesign(
        "dusk", hue=222, saturation=0.42, sky=(0.1, 0.36), disc=Disc((0.73, 0.25), 0.05, 0.9), stars=140,
        ridges=(
            Ridge(0.62, 0.24, 0.28, 0.48, 11),
            Ridge(0.71, 0.18, 0.21, 0.45, 12),
            Ridge(0.83, 0.07, 0.14, 0, 13),
            Ridge(0.94, 0.05, 0.08, 0, 14),
        ),
    ),
    # Green hills in the morning (the "Work" custom environment)
    LandscapeDesign(
        "lagoon", hue=166, saturation=0.36, sky=(0.3, 0.74), disc=Disc((0.3, 0.38), 0.055, 0.95), stars=0,
        ridges=(
            Ridge(0.6, 0.05, 0.6, 0, 21),
            Ridge(0.68, 0.08, 0.48, 0, 22),
            Ridge(0.79, 0.08, 0.36, 0, 23),
            Ridge(0.91, 0.07, 0.24, 0, 24),
        ),
    ),
    # Desert dunes at sunset (the "Development" custom environment)
    LandscapeDesign(
        "ember", hue=24, saturation=0.6, sky=(0.24, 0.7), disc=Disc((0.56, 0.56), 0.1, 0.88), stars=0,
        ridges=(
            Ridge(0.67, 0.05, 0.52, 0, 31),
            Ridge(0.76, 0.07, 0.4, 0, 32),
            Ridge(0.87, 0.06, 0.28, 0, 33),
            Ridge(0.97, 0.05, 0.17, 0, 34),
        ),
    ),
    # Violet mountains with a small moon (the "Entertainment" custom environment)
    LandscapeDesign(
        "orchid", hue=292, saturation=0.28, sky=(0.15, 0.52), disc=Disc((0.24, 0.3), 0.04, 0.9), stars=60,
        ridges=(
            Ridge(0.58, 0.2, 0.37, 0.48, 41),
            Ridge(0.69, 0.17, 0.29, 0.46, 42),
            Ridge(0.81, 0.11, 0.21, 0.44, 43),
            Ridge(0.93, 0.06, 0.13, 0, 44),
        ),
    ),
    # Grey hills: the GNOME wallpaper of the session
    LandscapeDesign(
        "graphite", hue=230, saturation=0.06, sky=(0.16, 0.34), disc=None, stars=0,
        ridges=(
            Ridge(0.69, 0.07, 0.26, 0, 51),
            Ridge(0.8, 0.07, 0.19, 0, 52),
            Ridge(0.92, 0.06, 0.12, 0, 53),
        ),
    ),
)


def normalized(values: list[float]) -> list[float]:
    """Scales values to the range 0 to 1."""
    low, high = min(values), max(values)
    return [(value - low) / (high - low) for value in values] if high > low else [0.0 for _ in values]


def mountain_profile(roughness: float, rng: random.Random) -> list[float]:
    """Returns a mountain ridge line (midpoint displacement), with values from 0 to 1."""
    count = 2**MOUNTAIN_LEVELS + 1
    profile = [0.0] * count
    profile[0], profile[-1] = rng.random(), rng.random()
    step, displacement = count - 1, 1.0
    while step > 1:
        half = step // 2
        for start in range(0, count - 1, step):
            middle = (profile[start] + profile[start + step]) / 2
            profile[start + half] = middle + rng.uniform(-displacement, displacement)
        step, displacement = half, displacement * roughness
    return normalized(profile)


def hill_profile(rng: random.Random) -> list[float]:
    """Returns a smooth hill line (a sum of sine waves), with values from 0 to 1."""
    phases = [rng.random() * math.tau for _ in HILL_WAVES]
    profile = [
        sum(amplitude * math.sin(math.tau * cycles * index / (HILL_POINTS - 1) + phase)
            for (cycles, amplitude), phase in zip(HILL_WAVES, phases, strict=True))
        for index in range(HILL_POINTS)
    ]
    return normalized(profile)


def render_wallpaper(design: LandscapeDesign) -> Image.Image:
    """Draws a wallpaper design at WALLPAPER_SIZE."""
    width, height = (size * WALLPAPER_SUPERSAMPLING for size in WALLPAPER_SIZE)
    horizon = design.ridges[0].base * height
    top_lightness, horizon_lightness = design.sky
    sky_column = Image.new("RGBA", (1, height))
    for y in range(height):
        progress = min(1.0, y / horizon) ** SKY_GRADIENT_EXPONENT
        sky_column.putpixel((0, y), design.color(top_lightness + (horizon_lightness - top_lightness) * progress))
    image = sky_column.resize((width, height), Image.Resampling.NEAREST)

    rng = random.Random(design.name)
    lights = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    lights_draw = ImageDraw.Draw(lights)
    for _ in range(design.stars):
        x, y = rng.random() * width, rng.random() * horizon * STAR_ZONE_HEIGHT
        radius = rng.uniform(*STAR_RADIUS_RANGE) * WALLPAPER_SUPERSAMPLING
        lights_draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=(RGB_MAX, RGB_MAX, RGB_MAX, rng.randint(*STAR_OPACITY_RANGE)))
    image.alpha_composite(lights)

    if design.disc:
        center_x, center_y = design.disc.center[0] * width, design.disc.center[1] * height
        radius = design.disc.radius * width
        for ring_scale, opacity in DISC_HALO_RINGS:
            ring = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            ring_radius = radius * ring_scale
            ImageDraw.Draw(ring).ellipse(
                (center_x - ring_radius, center_y - ring_radius, center_x + ring_radius, center_y + ring_radius),
                fill=(RGB_MAX, RGB_MAX, RGB_MAX, opacity),
            )
            image.alpha_composite(ring)
        ImageDraw.Draw(image).ellipse(
            (center_x - radius, center_y - radius, center_x + radius, center_y + radius), fill=design.color(design.disc.lightness)
        )

    draw = ImageDraw.Draw(image)
    for ridge in design.ridges:
        rng = random.Random(ridge.seed)
        profile = mountain_profile(ridge.roughness, rng) if ridge.roughness > 0 else hill_profile(rng)
        points = [(index * width / (len(profile) - 1), (ridge.base - ridge.height * value) * height) for index, value in enumerate(profile)]
        draw.polygon([*points, (width, height), (0, height)], fill=design.color(ridge.lightness))

    return image.convert("RGB").resize(WALLPAPER_SIZE, Image.Resampling.LANCZOS)


def write_wallpapers(out_dir: Path) -> None:
    """Writes each wallpaper design as <out_dir>/<name>.png."""
    out_dir.mkdir(parents=True, exist_ok=True)
    for design in WALLPAPER_DESIGNS:
        path = out_dir / f"{design.name}.png"
        render_wallpaper(design).save(path, optimize=True)
        print(f"Wallpaper: {path}")


# Annotated images

MANIFEST_VERSION = 1
# GitHub shows README images at most this wide (CSS pixels)
DISPLAY_WIDTH = 880
# Text size in CSS pixels when the README shows the image at its display width
DISPLAY_FONT_SIZE = 14
# Two image pixels for each CSS pixel: the images are sharp on screens with scale 2. The
# README must give each image its display width (half of its pixel width). If not, GitHub
# shows the image at double size.
PIXELS_PER_CSS_PIXEL = 2
MAX_OUTPUT_WIDTH = PIXELS_PER_CSS_PIXEL * DISPLAY_WIDTH
# Pillow does not antialias lines. Thus the annotations are drawn larger and then reduced.
SUPERSAMPLING = 2
# Font size for the measurement of text widths in em
MEASURE_FONT_SIZE = 100

# Sizes in em: multiples of the font size
MAX_COLUMN_WIDTH_EM = 15
GUTTER_EM = 2.5
PADDING_EM = 1.2
LINE_HEIGHT_EM = 1.3
ITEM_GAP_EM = 0.7
LEGEND_ROW_GAP_EM = 0.3
LEGEND_ICON_GAP_EM = 0.5
LEADER_GAP_EM = 0.4
LABEL_PADDING_EM = 0.45
LABEL_RADIUS_EM = 0.4
LINE_WIDTH_EM = 0.1
HALO_WIDTH_EM = 0.06
# Space between a target and its outline. The outline must not touch the target: its halo
# goes into the padding. Near another outline, the padding gets smaller, down to the
# minimum. If there is no space for that, the target gets no outline: the leader line stops
# before the target and ends with an arrowhead. Thus nothing covers the target.
OUTLINE_PADDING_EM = 0.3
MIN_OUTLINE_PADDING_EM = 0.1
# Minimum space between two outlines (with their halos)
OUTLINE_GAP_EM = 0.1
OUTLINE_RADIUS_EM = 0.3
# Arrowhead of a leader line to a target without an outline: its length, half of its width,
# and the space between its tip and the target
ARROW_LENGTH_EM = 0.55
ARROW_HALF_WIDTH_EM = 0.28
ARROW_GAP_EM = 0.2
CORNER_RADIUS_EM = 0.6

# Colours (GNOME palette)
CANVAS_COLOR = (36, 36, 36, 255)
TEXT_COLOR = (255, 255, 255, 255)
ACCENT_COLOR = (255, 163, 72, 255)
HALO_COLOR = (0, 0, 0, 140)
LABEL_COLOR = (0, 0, 0, 185)
CROP_BORDER_COLOR = (255, 255, 255, 48)

FONT_PATTERN = "Adwaita Sans"
FALLBACK_FONT_PATTERN = "sans-serif"
DEFAULT_LEGEND_GROUP = "Buttons"


@dataclass(frozen=True)
class Box:
    """A rectangle. Attributes: left edge, top edge, width and height."""

    x: float
    y: float
    width: float
    height: float

    @classmethod
    def from_json(cls, value: dict[str, float]) -> "Box":
        """Makes a box from a manifest box: {"x", "y", "width", "height"}."""
        return cls(value["x"], value["y"], value["width"], value["height"])

    @property
    def right(self) -> float:
        """The right edge."""
        return self.x + self.width

    @property
    def bottom(self) -> float:
        """The bottom edge."""
        return self.y + self.height

    @property
    def center(self) -> Point:
        """The centre point."""
        return (self.x + self.width / 2, self.y + self.height / 2)

    def expanded(self, margin: float) -> "Box":
        """Returns the box made larger by a margin on all sides."""
        return Box(self.x - margin, self.y - margin, self.width + 2 * margin, self.height + 2 * margin)

    @staticmethod
    def union(boxes: "list[Box]") -> "Box":
        """Returns the smallest box that contains all the boxes."""
        left, top = min(box.x for box in boxes), min(box.y for box in boxes)
        right, bottom = max(box.right for box in boxes), max(box.bottom for box in boxes)
        return Box(left, top, right - left, bottom - top)

    def clipped(self, limit: "Box") -> "Box":
        """Returns the part of the box that is in another box (an empty box if none is)."""
        left, top = max(self.x, limit.x), max(self.y, limit.y)
        right, bottom = min(self.right, limit.right), min(self.bottom, limit.bottom)
        return Box(left, top, max(0.0, right - left), max(0.0, bottom - top))

    def gap_to(self, other: "Box") -> float:
        """Returns the space between two boxes: two boxes that expand by half of it touch."""
        horizontal = max(0.0, other.x - self.right, self.x - other.right)
        vertical = max(0.0, other.y - self.bottom, self.y - other.bottom)
        return max(horizontal, vertical)

    def bridge_to(self, other: "Box") -> "Box | None":
        """Returns the box that fills the space between two boxes, or None.

        Only boxes with a common horizontal or vertical range get a bridge, for example a
        button above its popup menu.
        """
        left, right = max(self.x, other.x), min(self.right, other.right)
        top, bottom = max(self.y, other.y), min(self.bottom, other.bottom)
        if left < right and bottom < top:
            return Box(left, bottom, right - left, top - bottom)
        if top < bottom and right < left:
            return Box(right, top, left - right, bottom - top)
        return None

    def point_at(self, fractions: Point) -> Point:
        """Returns the point at fractions of the width and the height, for example (0, 0.5) for the left middle."""
        return (self.x + self.width * fractions[0], self.y + self.height * fractions[1])

    def nearest_point(self, point: Point) -> Point:
        """Returns the point on the edge of the box that is nearest to a point outside the box."""
        x = min(max(point[0], self.x), self.right)
        y = min(max(point[1], self.y), self.bottom)
        if (x, y) == point:
            return (self.x if point[0] < self.center[0] else self.right, point[1])
        return (x, y)

    def edge_point_towards(self, point: Point) -> Point:
        """Returns the point where the line from the centre of the box to a point crosses the edge."""
        center_x, center_y = self.center
        delta_x, delta_y = point[0] - center_x, point[1] - center_y
        scales = [1.0]
        if delta_x != 0:
            scales.append(self.width / 2 / abs(delta_x))
        if delta_y != 0:
            scales.append(self.height / 2 / abs(delta_y))
        scale = min(scales)
        return (center_x + delta_x * scale, center_y + delta_y * scale)

    def as_tuple(self) -> tuple[float, float, float, float]:
        """Returns (left, top, right, bottom), the format of Pillow."""
        return (self.x, self.y, self.right, self.bottom)


@dataclass
class Callout:
    """A text with a leader line to a target, in canvas pixels.

    Attributes:
        text: The text.
        target: The box that the leader line points to.
        shape: The boxes in the outline: the target and the joined boxes.
        bridges: The boxes that fill the space between the target and the joined boxes. They
            have square corners, thus the outline has no notches where the boxes meet.
        side: The column of the text, or None for a text on the image.
        at: The centre of a text on the image, or None for a text in a column.
        anchor: The end of the leader line as fractions of the outline, or None for the
            default end: the side of the outline next to the column, or the nearest point to a
            text on the image.
        padding: Space between the target and its outline, or None for no outline (the
            leader line then ends with an arrowhead before the target).
        arrow_gap: Space between the target and the tip of the arrowhead, for a callout
            without an outline.
    """

    text: str
    target: Box
    shape: list[Box]
    bridges: list[Box]
    side: Side | None
    at: Point | None
    anchor: Point | None
    padding: float | None = 0.0
    arrow_gap: float = 0.0

    @property
    def boxes(self) -> list[Box]:
        """All the boxes in the outline: the shape and the bridges."""
        return [*self.shape, *self.bridges]

    @property
    def outline(self) -> Box:
        """The box that the leader line ends on: the outline of the target or, for a callout
        without an outline, the target and the arrow gap around it."""
        return self.target.expanded(self.arrow_gap if self.padding is None else self.padding)

    def leader_end(self, start: Point) -> Point:
        """Returns the end of the leader line, for a line that starts at a point."""
        if self.anchor:
            return self.outline.point_at(self.anchor)
        if self.side == "left":
            return self.outline.point_at((0, 0.5))
        if self.side == "right":
            return self.outline.point_at((1, 0.5))
        return self.outline.nearest_point(start)


@dataclass(frozen=True)
class LegendEntry:
    """An icon from the screenshot and its meaning, in a column, without a leader line.

    Attributes:
        text: What the icon does.
        icon: The icon, cut from the screenshot.
        center_y: Vertical centre of the icon in the canvas.
        side: The column of the entry.
        group: The heading of the legend block that shows the entry.
    """

    text: str
    icon: Image.Image
    center_y: float
    side: Side
    group: str


@dataclass
class ColumnItem:
    """A block in a column: a callout, or a legend group.

    Attributes:
        desired_center_y: The vertical centre that the layout tries to give the item.
        height: Height in canvas pixels.
        callout: The callout, or None for a legend group.
        lines: The wrapped text of a callout.
        legend_heading: The heading of a legend group.
        legend_rows: The legend entries of a legend group, with their wrapped texts.
        top: The top edge after the layout.
    """

    desired_center_y: float
    height: float
    callout: Callout | None = None
    lines: list[str] = field(default_factory=list)
    legend_heading: str = ""
    legend_rows: list[tuple[LegendEntry, list[str]]] = field(default_factory=list)
    top: float = 0.0


def find_font_file(pattern: str) -> str | None:
    """Returns the path of the font file that fontconfig selects for a pattern, or None."""
    try:
        result = subprocess.run(["fc-match", "--format=%{file}", pattern], capture_output=True, text=True, check=True)
    except (OSError, subprocess.CalledProcessError):
        return None
    return result.stdout.strip() or None


def load_font(size: float) -> Font:
    """Loads the annotation font at a size in pixels."""
    for pattern in (FONT_PATTERN, FALLBACK_FONT_PATTERN):
        path = find_font_file(pattern)
        if path:
            return ImageFont.truetype(path, round(size))
    return ImageFont.load_default(round(size))


def wrap_text(text: str, font: Font, max_width: float) -> list[str]:
    """Breaks a text into lines that are not wider than max_width (a long word stays on one line)."""
    lines: list[str] = []
    line = ""
    for word in text.split():
        candidate = f"{line} {word}".strip()
        if line and font.getlength(candidate) > max_width:
            lines.append(line)
            line = word
        else:
            line = candidate
    if line:
        lines.append(line)
    return lines


def outline_paddings(shapes: list[list[Box]], padding: float, min_padding: float, separation: float) -> list[float | None]:
    """Returns the outline padding of each shape, so that no two outlines touch.

    Two near outlines get a smaller padding, down to min_padding. A shape that has no space
    for that gets None (no outline), and then does not limit the other outlines.

    Args:
        shapes: The boxes of each outline.
        padding: The usual padding.
        min_padding: The smallest padding.
        separation: The width of an outline with its halo, plus the space between outlines.
    """
    disabled: set[int] = set()
    while True:
        paddings: list[float | None] = [None if index in disabled else padding for index in range(len(shapes))]
        for first, second in combinations(range(len(shapes)), 2):
            first_padding, second_padding = paddings[first], paddings[second]
            if first_padding is None or second_padding is None:
                continue
            gap = min(box.gap_to(other) for box in shapes[first] for other in shapes[second])
            limit = (gap - separation) / 2
            paddings[first], paddings[second] = min(first_padding, limit), min(second_padding, limit)
        too_small = {index for index, value in enumerate(paddings) if value is not None and value < min_padding}
        if not too_small:
            return paddings
        disabled |= too_small


def stack_items(items: list[ColumnItem], gap: float, min_top: float, max_bottom: float) -> None:
    """Sets the top edge of the column items: each item near its desired centre, without overlaps.

    The items keep the order of their desired centres. The items can go below max_bottom when the
    column is too short; the caller then makes the canvas taller.
    """
    items.sort(key=lambda item: item.desired_center_y)
    cursor = min_top
    for item in items:
        item.top = max(item.desired_center_y - item.height / 2, cursor)
        cursor = item.top + item.height + gap
    limit = max_bottom
    for item in reversed(items):
        item.top = min(item.top, limit - item.height)
        limit = item.top - gap
    if items and items[0].top < min_top:
        shift = min_top - items[0].top
        for item in items:
            item.top += shift


class AnnotatedImage:
    """One annotated image of the manifest: the screenshot crop, the callouts and the legend.

    The constructor calculates the layout in canvas pixels, and render() draws the image.
    """

    def __init__(self, entry: dict, manifest_dir: Path) -> None:
        """Reads a manifest entry and its screenshot, and calculates the layout."""
        self.name: str = entry["name"]
        self.screenshot = Image.open(manifest_dir / entry["screenshot"]).convert("RGBA")
        self.pixel_scale = self.screenshot.width / entry["stage"]["width"]
        self.crop_source = self._to_pixels(Box.from_json(entry["crop"]))
        self.crop_image = self.screenshot.crop(self.crop_source.as_tuple())

        side_callouts = [callout for callout in entry["callouts"] if "side" in callout]
        legend = entry["legend"]
        legend_icon_em = {side: self._legend_icon_em(legend, side) for side in ("left", "right")}
        column_em = {side: self._column_em(side_callouts, legend, side, legend_icon_em[side]) for side in ("left", "right")}

        self.font_size = self._font_size(sum(width + GUTTER_EM for width in column_em.values() if width > 0))
        self.em = self.font_size
        self.font = load_font(self.font_size)
        self.line_height = LINE_HEIGHT_EM * self.em
        self.padding = PADDING_EM * self.em
        self.column_width = {side: width * self.em for side, width in column_em.items()}

        left_width = self.column_width["left"] + GUTTER_EM * self.em if column_em["left"] else 0
        right_width = self.column_width["right"] + GUTTER_EM * self.em if column_em["right"] else 0
        self.crop_box = Box(self.padding + left_width, self.padding, self.crop_image.width, self.crop_image.height)
        self.column_x: dict[Side, float] = {"left": self.padding, "right": self.crop_box.right + GUTTER_EM * self.em}
        self.width = round(self.crop_box.right + right_width + self.padding)

        self.callouts = [self._callout(callout) for callout in entry["callouts"]]
        separation = (LINE_WIDTH_EM + 2 * HALO_WIDTH_EM + OUTLINE_GAP_EM) * self.em
        paddings = outline_paddings(
            [callout.boxes for callout in self.callouts], OUTLINE_PADDING_EM * self.em, MIN_OUTLINE_PADDING_EM * self.em, separation
        )
        for callout, padding in zip(self.callouts, paddings, strict=True):
            callout.padding = padding
            callout.arrow_gap = ARROW_GAP_EM * self.em
        self.columns: dict[Side, list[ColumnItem]] = {"left": [], "right": []}
        for callout in self.callouts:
            if callout.side:
                lines = wrap_text(callout.text, self.font, self.column_width[callout.side])
                desired_y = callout.leader_end((0, 0))[1]
                self.columns[callout.side].append(ColumnItem(desired_y, len(lines) * self.line_height, callout, lines))
        legend_entries = [self._legend_entry(value) for value in legend]
        for side in ("left", "right"):
            groups = dict.fromkeys(entry.group for entry in legend_entries if entry.side == side)
            for group in groups:
                entries = [entry for entry in legend_entries if entry.side == side and entry.group == group]
                self.columns[side].append(self._legend_item(group, entries, legend_icon_em[side] * self.em, side))

        content_bottom = self.crop_box.bottom
        for items in self.columns.values():
            stack_items(items, ITEM_GAP_EM * self.em, self.padding, self.crop_box.bottom)
            content_bottom = max([content_bottom, *(item.top + item.height for item in items)])
        self.height = round(content_bottom + self.padding)

    def _to_pixels(self, stage_box: Box) -> Box:
        """Converts a box from stage coordinates to screenshot pixels."""
        return Box(*(round(value * self.pixel_scale) for value in (stage_box.x, stage_box.y, stage_box.width, stage_box.height)))

    def _to_canvas(self, stage_box: Box) -> Box:
        """Converts a box from stage coordinates to canvas pixels."""
        return Box(
            stage_box.x * self.pixel_scale - self.crop_source.x + self.crop_box.x,
            stage_box.y * self.pixel_scale - self.crop_source.y + self.crop_box.y,
            stage_box.width * self.pixel_scale,
            stage_box.height * self.pixel_scale,
        )

    def _legend_icon_em(self, legend: list[dict], side: Side) -> float:
        """Returns the width of the widest legend icon of a column in em, at the minimum font size."""
        widths = [Box.from_json(value["icon"]).width * self.pixel_scale for value in legend if value["side"] == side]
        return max(widths, default=0) / (DISPLAY_FONT_SIZE * PIXELS_PER_CSS_PIXEL)

    @staticmethod
    def _column_em(side_callouts: list[dict], legend: list[dict], side: Side, icon_em: float) -> float:
        """Returns the width of a column in em: its widest text on one line, or MAX_COLUMN_WIDTH_EM."""
        font = load_font(MEASURE_FONT_SIZE)
        widths = [font.getlength(callout["text"]) for callout in side_callouts if callout["side"] == side]
        widths += [font.getlength(value["text"]) + (icon_em + LEGEND_ICON_GAP_EM) * MEASURE_FONT_SIZE
                   for value in legend if value["side"] == side]
        widths += [font.getlength(value.get("group", DEFAULT_LEGEND_GROUP)) for value in legend if value["side"] == side]
        return min(max(widths, default=0) / MEASURE_FONT_SIZE, MAX_COLUMN_WIDTH_EM)

    def _font_size(self, columns_em: float) -> float:
        """Returns the font size in canvas pixels.

        The text has DISPLAY_FONT_SIZE when the README shows the image at half of its pixel width,
        or at DISPLAY_WIDTH when the image is wider than MAX_OUTPUT_WIDTH.
        """
        fixed_em = 2 * PADDING_EM + columns_em
        fitted_size = DISPLAY_FONT_SIZE * self.crop_image.width / (DISPLAY_WIDTH - DISPLAY_FONT_SIZE * fixed_em)
        return max(fitted_size, DISPLAY_FONT_SIZE * PIXELS_PER_CSS_PIXEL)

    def _callout(self, value: dict) -> Callout:
        """Makes a callout from a manifest callout. The outline padding is set later."""
        target = self._to_canvas(Box.from_json(value["target"]))
        joined = [self._to_canvas(Box.from_json(box)) for box in value.get("join", [])]
        bridges = [bridge for box in joined if (bridge := target.bridge_to(box)) is not None]
        at = None
        if "at" in value:
            point = self._to_canvas(Box(value["at"]["x"], value["at"]["y"], 0, 0))
            at = (point.x, point.y)
        anchor = (value["anchor"]["x"], value["anchor"]["y"]) if "anchor" in value else None
        return Callout(value["text"], target, [target, *joined], bridges, value.get("side"), at, anchor)

    def _legend_entry(self, value: dict) -> LegendEntry:
        """Makes a legend entry from a manifest legend entry, with the icon cut from the screenshot."""
        icon_box = Box.from_json(value["icon"])
        icon = self.screenshot.crop(self._to_pixels(icon_box).as_tuple())
        group = value.get("group", DEFAULT_LEGEND_GROUP)
        return LegendEntry(value["text"], icon, self._to_canvas(icon_box).center[1], value["side"], group)

    def _legend_item(self, heading: str, entries: list[LegendEntry], icon_width: float, side: Side) -> ColumnItem:
        """Makes the column item of a legend group: a heading, then one row for each entry."""
        text_width = self.column_width[side] - icon_width - LEGEND_ICON_GAP_EM * self.em
        rows = [(entry, wrap_text(entry.text, self.font, text_width)) for entry in entries]
        height = self.line_height + sum(self._legend_row_height(entry, lines) + LEGEND_ROW_GAP_EM * self.em for entry, lines in rows)
        desired_center_y = sum(entry.center_y for entry in entries) / len(entries)
        return ColumnItem(desired_center_y, height, legend_heading=heading, legend_rows=rows)

    def _legend_row_height(self, entry: LegendEntry, lines: list[str]) -> float:
        """Returns the height of a legend row: its icon or its text."""
        return max(entry.icon.height, len(lines) * self.line_height)

    def legend_icon_tops(self, item: ColumnItem) -> list[float]:
        """Returns the top edge of each legend icon of a column item, in canvas pixels."""
        tops = []
        top = item.top + self.line_height
        for entry, lines in item.legend_rows:
            row_height = self._legend_row_height(entry, lines)
            tops.append(top + (row_height - entry.icon.height) / 2)
            top += row_height + LEGEND_ROW_GAP_EM * self.em
        return tops

    def render(self) -> Image.Image:
        """Draws the annotated image."""
        canvas = Image.new("RGBA", (self.width, self.height), CANVAS_COLOR)
        mask = Image.new("L", self.crop_image.size, 0)
        corner_radius = CORNER_RADIUS_EM * self.em
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, self.crop_image.width - 1, self.crop_image.height - 1), corner_radius, fill=255)
        canvas.paste(self.crop_image, (round(self.crop_box.x), round(self.crop_box.y)), mask)
        for side, items in self.columns.items():
            for item in items:
                for (entry, _lines), top in zip(item.legend_rows, self.legend_icon_tops(item), strict=True):
                    canvas.alpha_composite(entry.icon, (round(self.column_x[side]), round(top)))

        canvas.alpha_composite(_Overlay(self).draw())
        image = canvas.convert("RGB")
        if image.width > MAX_OUTPUT_WIDTH:
            image = image.resize((MAX_OUTPUT_WIDTH, round(image.height * MAX_OUTPUT_WIDTH / image.width)), Image.Resampling.LANCZOS)
        return image


class _Overlay:
    """The annotations of an image (leader lines, outlines and texts), drawn with supersampling."""

    def __init__(self, image: AnnotatedImage) -> None:
        """Makes the layers of the overlay for an annotated image."""
        self.image = image
        size = (image.width * SUPERSAMPLING, image.height * SUPERSAMPLING)
        # Layer order from the bottom: halos, label backgrounds, then lines and texts
        self.halos = Image.new("RGBA", size, (0, 0, 0, 0))
        self.labels = Image.new("RGBA", size, (0, 0, 0, 0))
        self.top = Image.new("RGBA", size, (0, 0, 0, 0))
        self.halo_draw = ImageDraw.Draw(self.halos)
        self.label_draw = ImageDraw.Draw(self.labels)
        self.top_draw = ImageDraw.Draw(self.top)
        self.font = load_font(image.font_size * SUPERSAMPLING)
        self.line_width = round(LINE_WIDTH_EM * image.em * SUPERSAMPLING)
        self.halo_width = self.line_width + 2 * round(HALO_WIDTH_EM * image.em * SUPERSAMPLING)

    @staticmethod
    def _scaled(*values: float) -> list[float]:
        """Converts canvas pixels to overlay pixels."""
        return [value * SUPERSAMPLING for value in values]

    def draw(self) -> Image.Image:
        """Draws all annotations and returns the overlay at the canvas size."""
        image = self.image
        border_width = max(1, round(SUPERSAMPLING * image.pixel_scale / 2))
        self.top_draw.rounded_rectangle(
            self._scaled(*image.crop_box.as_tuple()), CORNER_RADIUS_EM * image.em * SUPERSAMPLING,
            outline=CROP_BORDER_COLOR, width=border_width,
        )
        for side, items in image.columns.items():
            for item in items:
                if item.callout:
                    self._column_callout(side, item, item.callout)
                if item.legend_rows:
                    self._legend(side, item)
        for callout in image.callouts:
            if callout.at:
                self._image_callout(callout, callout.at)

        layers = Image.alpha_composite(self.halos, self.labels)
        layers.alpha_composite(self.top)
        return layers.convert("RGBa").resize((image.width, image.height), Image.Resampling.LANCZOS).convert("RGBA")

    def _leader(self, points: list[Point], callout: Callout) -> None:
        """Draws a leader line through points, and the outline of its target or an arrowhead."""
        arrow = self._arrowhead(points[-2], points[-1]) if callout.padding is None else None
        if arrow:
            # The line stops in the arrowhead, thus its end does not show next to the tip
            tip, base_center = arrow[0], arrow[-1]
            points = [*points[:-1], ((tip[0] + base_center[0]) / 2, (tip[1] + base_center[1]) / 2)]
        flat = [coordinate for point in points for coordinate in self._scaled(*point)]
        layers = ((self.halos, self.halo_draw, HALO_COLOR, self.halo_width), (self.top, self.top_draw, ACCENT_COLOR, self.line_width))
        for layer, draw, color, width in layers:
            draw.line(flat, fill=color, width=width, joint="curve")
            if arrow:
                corners = [coordinate for point in arrow[:-1] for coordinate in self._scaled(*point)]
                draw.polygon(corners, fill=color)
                if width > self.line_width:
                    # The halo: a line on the edges of the arrowhead makes it larger
                    draw.line([*corners, *corners[:2]], fill=color, width=width - self.line_width, joint="curve")
            elif callout.padding is not None:
                self._ring(layer, callout, callout.padding, width / SUPERSAMPLING, color)

    def _arrowhead(self, start: Point, tip: Point) -> list[Point] | None:
        """Returns the points of an arrowhead at the end of a line, or None for a line without length.

        The points are the tip, the two corners of the base, and the centre of the base.
        """
        length = math.dist(start, tip)
        if length == 0:
            return None
        direction_x, direction_y = (tip[0] - start[0]) / length, (tip[1] - start[1]) / length
        arrow_length, half_width = ARROW_LENGTH_EM * self.image.em, ARROW_HALF_WIDTH_EM * self.image.em
        base_x, base_y = tip[0] - direction_x * arrow_length, tip[1] - direction_y * arrow_length
        return [
            tip,
            (base_x - direction_y * half_width, base_y + direction_x * half_width),
            (base_x + direction_y * half_width, base_y - direction_x * half_width),
            (base_x, base_y),
        ]

    def _ring(self, layer: Image.Image, callout: Callout, padding: float, width: float, color: Rgba) -> None:
        """Draws one outline around all the boxes of a callout.

        The boxes, expanded by the padding, become one area, and the ring is its border. The
        boxes of the shape have round corners, and the bridges have square corners.

        Args:
            layer: The overlay layer.
            callout: The callout, with its boxes in canvas pixels.
            padding: Space between the boxes and the middle of the ring, in canvas pixels.
            width: Width of the ring, in canvas pixels.
            color: Colour of the ring.
        """
        image = self.image
        canvas = Box(0, 0, image.width, image.height)
        bounds = Box.union(callout.boxes).expanded(padding + width).clipped(canvas)
        size = (math.ceil(bounds.width * SUPERSAMPLING), math.ceil(bounds.height * SUPERSAMPLING))
        if size[0] == 0 or size[1] == 0:
            return
        outer, inner = Image.new("L", size, 0), Image.new("L", size, 0)
        rounded = [(box, True) for box in callout.shape] + [(box, False) for box in callout.bridges]
        for box, round_corners in rounded:
            path = box.expanded(padding)
            path_radius = min(OUTLINE_RADIUS_EM * image.em, path.width / 2, path.height / 2)
            for mask, distance in ((outer, width / 2), (inner, -width / 2)):
                edge = path.expanded(distance)
                if edge.width <= 0 or edge.height <= 0:
                    continue
                local = Box(edge.x - bounds.x, edge.y - bounds.y, edge.width, edge.height)
                radius = max(0.0, path_radius + distance) * SUPERSAMPLING if round_corners else 0.0
                ImageDraw.Draw(mask).rounded_rectangle(self._scaled(*local.as_tuple()), radius, fill=RGB_MAX)
        ring = ImageChops.subtract(outer, inner)
        solid = Image.new("RGBA", size, (*color[:3], 0))
        solid.putalpha(ring.point(lambda value: value * color[3] // RGB_MAX))
        layer.alpha_composite(solid, dest=(round(bounds.x * SUPERSAMPLING), round(bounds.y * SUPERSAMPLING)))

    def _text(self, lines: list[str], x: float, top: float, align: Align, color: Rgba = TEXT_COLOR) -> None:
        """Draws lines of text. x is the left edge, the right edge or the centre, as align tells."""
        line_height = self.image.line_height
        for index, line in enumerate(lines):
            width = self.font.getlength(line) / SUPERSAMPLING
            line_x = {"left": x, "right": x - width, "center": x - width / 2}[align]
            line_top = top + index * line_height + (line_height - self.image.em) / 2
            self.top_draw.text(self._scaled(line_x, line_top), line, font=self.font, fill=color, anchor="lt")

    def _column_callout(self, side: Side, item: ColumnItem, callout: Callout) -> None:
        """Draws a callout in a column, with a leader line that bends in the gutter."""
        image = self.image
        center_y = item.top + item.height / 2
        gutter = GUTTER_EM * image.em
        leader_gap = LEADER_GAP_EM * image.em
        if side == "left":
            text_right = image.column_x["left"] + image.column_width["left"]
            self._text(item.lines, text_right, item.top, "right")
            start = (text_right + leader_gap, center_y)
            elbow = (image.crop_box.x - gutter / 2, center_y)
        else:
            self._text(item.lines, image.column_x["right"], item.top, "left")
            start = (image.column_x["right"] - leader_gap, center_y)
            elbow = (image.crop_box.right + gutter / 2, center_y)
        self._leader([start, elbow, callout.leader_end(elbow)], callout)

    def _legend(self, side: Side, item: ColumnItem) -> None:
        """Draws the heading and the texts of a legend group. render() pastes the icons."""
        image = self.image
        column_x = image.column_x[side]
        self._text([item.legend_heading], column_x, item.top, "left", ACCENT_COLOR)
        icon_width = max(entry.icon.width for entry, _ in item.legend_rows)
        text_x = column_x + icon_width + LEGEND_ICON_GAP_EM * image.em
        for (entry, lines), icon_top in zip(item.legend_rows, image.legend_icon_tops(item), strict=True):
            self._text(lines, text_x, icon_top + (entry.icon.height - len(lines) * image.line_height) / 2, "left")

    def _image_callout(self, callout: Callout, at: Point) -> None:
        """Draws a callout on the image: a text on a dark label, with a straight leader line."""
        image = self.image
        padding = LABEL_PADDING_EM * image.em
        lines = wrap_text(callout.text, image.font, MAX_COLUMN_WIDTH_EM * image.em)
        width = max(image.font.getlength(line) for line in lines) + 2 * padding
        height = len(lines) * image.line_height + 2 * padding
        center_x = min(max(at[0], width / 2), image.width - width / 2)
        center_y = min(max(at[1], height / 2), image.height - height / 2)
        label = Box(center_x - width / 2, center_y - height / 2, width, height)

        end = callout.leader_end(label.center)
        self._leader([label.edge_point_towards(end), end], callout)
        radius = LABEL_RADIUS_EM * image.em * SUPERSAMPLING
        self.label_draw.rounded_rectangle(self._scaled(*label.as_tuple()), radius, fill=LABEL_COLOR)
        self._text(lines, center_x, label.y + padding, "center")


def annotate(manifest_path: Path, out_dir: Path) -> None:
    """Draws each image of the manifest and writes it as <out_dir>/<name>.png.

    Prints the display width of each image: the width for the HTML img tag in the README.
    """
    manifest = json.loads(manifest_path.read_text())
    if manifest.get("version") != MANIFEST_VERSION:
        raise ValueError(f"Unknown manifest version {manifest.get('version')} in {manifest_path}")
    out_dir.mkdir(parents=True, exist_ok=True)
    for entry in manifest["images"]:
        path = out_dir / f"{entry['name']}.png"
        image = AnnotatedImage(entry, manifest_path.parent).render()
        image.save(path, optimize=True)
        display_width = min(DISPLAY_WIDTH, round(image.width / PIXELS_PER_CSS_PIXEL))
        print(f"Annotated image: {path} ({image.width}x{image.height}, README width {display_width})")


# Command line


def main(argv: list[str]) -> int:
    """Runs a command of the tool. Returns the exit code."""
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    wallpapers = commands.add_parser("wallpapers", help="write the wallpapers of the documentation session")
    wallpapers.add_argument("out_dir", type=Path)
    annotate_command = commands.add_parser("annotate", help="draw the annotated images of a manifest")
    annotate_command.add_argument("manifest", type=Path)
    annotate_command.add_argument("out_dir", type=Path)
    arguments = parser.parse_args(argv)

    if arguments.command == "wallpapers":
        write_wallpapers(arguments.out_dir)
    elif arguments.command == "annotate":
        annotate(arguments.manifest, arguments.out_dir)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
