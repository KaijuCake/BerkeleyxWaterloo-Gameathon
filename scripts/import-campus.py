"""Build the browser map from an OSM XML extract and an aligned 3DEP TIFF."""

import argparse
from collections import defaultdict
import json
import math
import re
from pathlib import Path
from xml.etree import ElementTree as ET

from PIL import Image


DEFAULT_BOUNDS = (-122.2674, 37.8672, -122.2478, 37.8754)
ORIGIN_LAT, ORIGIN_LON = 37.8713, -122.2576
METERS_PER_DEGREE = 111132.0
LONGITUDE_SCALE = 111320.0 * math.cos(math.radians(ORIGIN_LAT))
STREET_TYPES = {
    "primary", "primary_link", "secondary", "secondary_link", "tertiary",
    "tertiary_link", "residential", "unclassified", "living_street",
}
WALK_TYPES = {"footway", "path", "pedestrian", "steps", "cycleway", "track"}
SIDEWALK_WIDTH = 1.9


def project(lat, lon):
    x = (float(lon) - ORIGIN_LON) * LONGITUDE_SCALE
    z = (ORIGIN_LAT - float(lat)) * METERS_PER_DEGREE
    return [round(x, 2), round(z, 2)]


def tags(element):
    return {tag.attrib["k"]: tag.attrib["v"] for tag in element.findall("tag")}


def number(value):
    match = re.match(r"^\s*(\d+(?:\.\d+)?)\s*(m|ft|')?", value or "")
    if not match:
        return None
    return float(match[1]) * (0.3048 if match[2] in {"ft", "'"} else 1)


def building_height(t):
    height = number(t.get("height"))
    if height is None:
        levels = number(t.get("building:levels"))
        height = levels * 3.6 if levels else {
            "shed": 3.0, "garage": 3.2, "house": 7.0, "apartments": 12.0,
            "university": 15.0, "dormitory": 15.0, "church": 13.0,
        }.get(t.get("building"), 10.0)
    return min(110, max(2.5, round(height, 1)))


def green_type(t):
    if t.get("leisure") in {"park", "garden", "pitch", "track", "recreation_ground", "golf_course"}:
        return "field"
    if t.get("natural") in {"wood", "scrub"} or t.get("landuse") == "forest":
        return "woods"
    if t.get("landuse") in {"grass", "meadow", "village_green", "recreation_ground"}:
        return "field"
    if t.get("natural") == "water" or t.get("water") in {"pond", "reservoir"}:
        return "water"
    return None


def join_rings(parts):
    remaining = list(parts)
    while remaining:
        ring = list(remaining.pop())
        while ring[0] != ring[-1]:
            for index, part in enumerate(remaining):
                if part[0] == ring[-1] or part[-1] == ring[-1]:
                    if part[0] != ring[-1]:
                        part = part[::-1]
                    ring.extend(part[1:])
                    remaining.pop(index)
                    break
            else:
                break
        if len(ring) >= 4 and ring[0] == ring[-1]:
            yield ring


def point_in_ring(point, ring):
    x, z = point
    inside = False
    for a, b in zip(ring, ring[1:] + ring[:1]):
        if (a[1] > z) != (b[1] > z) and x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]:
            inside = not inside
    return inside


def outdoor(t):
    return (t.get("indoor") != "yes" and t.get("location") != "underground"
            and t.get("tunnel") not in {"yes", "culvert", "building_passage"}
            and not t.get("layer", "0").startswith("-"))


def path_width(t, fallback, upper=30):
    width = number(t.get("width")) or number(t.get("est_width")) or fallback
    return round(min(upper, max(0.6, width)), 2)


def road_width(t):
    default = {
        "primary": 10.4, "secondary": 8.8, "tertiary": 7.8, "service": 3.8,
    }.get(t.get("highway"), 6.8)
    lanes = number(t.get("lanes"))
    if lanes:
        default = min(24.0, lanes * 3.15 + 0.4)
        for side in ("left", "right"):
            if t.get(f"parking:{side}") in {"lane", "street_side", "parallel"}:
                default += 2.0
    return path_width(t, default)


def crossing_kind(t):
    markings = t.get("crossing:markings")
    crossing = t.get("crossing")
    if crossing == "no":
        return None
    if markings == "no" or crossing == "unmarked":
        return "crossing_unmarked"
    if markings or crossing in {"zebra", "marked", "traffic_signals", "controlled"}:
        return "crossing"
    return "crossing_unmarked"


def sidewalk_width(t, side):
    width = number(t.get(f"sidewalk:{side}:width")) or number(t.get("sidewalk:width"))
    return round(min(6.0, max(0.7, width or SIDEWALK_WIDTH)), 2)


def sidewalk_tags(t):
    declaration = t.get("sidewalk")
    for side, sign in (("left", 1), ("right", -1)):
        tagged = t.get(f"sidewalk:{side}", t.get("sidewalk:both"))
        if tagged == "yes" or (tagged is None and declaration in {"yes", "both", side}):
            yield side, sign


def direction(a, b):
    length = math.dist(a, b)
    return ((b[0] - a[0]) / length, (b[1] - a[1]) / length)


def offset_path(points, offset):
    normals = [(dz, -dx) for dx, dz in (direction(a, b) for a, b in zip(points, points[1:]))]
    result = []
    for i, (x, z) in enumerate(points):
        left = normals[max(0, i - 1)]
        right = normals[min(i, len(normals) - 1)]
        mx, mz = left[0] + right[0], left[1] + right[1]
        denominator = mx * right[0] + mz * right[1]
        if denominator <= 0.15:
            ox, oz = right
        else:
            ox, oz = mx / denominator, mz / denominator
            length = math.hypot(ox, oz)
            if length > 2.0:
                ox, oz = ox * 2 / length, oz * 2 / length
        result.append([round(x + ox * offset, 2), round(z + oz * offset, 2)])
    return dedupe_points(result)


def dedupe_points(points):
    result = []
    for point in points:
        if not result or point != result[-1]:
            result.append(point)
    return result


class SegmentIndex:
    CELL = 16

    def __init__(self, paths):
        self.cells = defaultdict(list)
        for points in paths:
            for a, b in zip(points, points[1:]):
                if a == b:
                    continue
                record = (a, b, direction(a, b))
                for i in self.grid(a[0], b[0]):
                    for j in self.grid(a[1], b[1]):
                        self.cells[i, j].append(record)

    @classmethod
    def grid(cls, a, b):
        return range(math.floor(min(a, b) / cls.CELL), math.floor(max(a, b) / cls.CELL) + 1)

    def covers(self, point, heading=None, radius=2.8):
        x, z = point
        for i in self.grid(x - radius, x + radius):
            for j in self.grid(z - radius, z + radius):
                for a, b, tangent in self.cells[i, j]:
                    if heading and abs(heading[0] * tangent[0] + heading[1] * tangent[1]) < 0.80:
                        continue
                    along = (x - a[0]) * tangent[0] + (z - a[1]) * tangent[1]
                    t = max(0, min(math.dist(a, b), along))
                    if math.hypot(x - a[0] - tangent[0] * t, z - a[1] - tangent[1] * t) < radius:
                        return True
        return False


def unmapped_sections(points, mapped):
    current = []
    for a, b in zip(points, points[1:]):
        heading = direction(a, b)
        count = max(1, math.ceil(math.dist(a, b) / 4))
        for i in range(count):
            def at(t):
                return [round(x + (y - x) * t, 2) for x, y in zip(a, b)]

            if mapped.covers(at((i + 0.5) / count), heading):
                if len(current) >= 2:
                    yield current
                current = []
                continue
            begin, end = at(i / count), at((i + 1) / count)
            if not current:
                current.append(begin)
            if len(current) >= 2:
                x, z = current[-2]
                px, pz = current[-1]
                cross = abs((px - x) * (end[1] - pz) - (pz - z) * (end[0] - px))
                if cross / max(0.1, math.dist(current[-2], end)) < 0.035:
                    current[-1] = end
                    continue
            if current[-1] != end:
                current.append(end)
    if len(current) >= 2:
        yield current


def clipped_paths(points, bounds):
    """Clip ways fetched on either side of the map to the playable rectangle."""
    west, north, east, south = bounds
    current = []
    for a, b in zip(points, points[1:]):
        dx, dz = b[0] - a[0], b[1] - a[1]
        start, end = 0.0, 1.0
        for delta, distance in ((-dx, a[0] - west), (dx, east - a[0]),
                                (-dz, a[1] - north), (dz, south - a[1])):
            if delta == 0:
                if distance < 0:
                    start, end = 1, 0
                continue
            t = distance / delta
            if delta < 0:
                start = max(start, t)
            else:
                end = min(end, t)
        if end <= start:
            if len(current) >= 2:
                yield current
            current = []
            continue
        left = [round(a[0] + dx * start, 2), round(a[1] + dz * start, 2)]
        right = [round(a[0] + dx * end, 2), round(a[1] + dz * end, 2)]
        if not current or current[-1] != left:
            if len(current) >= 2:
                yield current
            current = [left]
        if right != current[-1]:
            current.append(right)
    if len(current) >= 2:
        yield current


def main(source, tiff_path, destination, geodetic_bounds=DEFAULT_BOUNDS):
    west, south, east, north = geodetic_bounds
    bounds = project(north, west) + project(south, east)
    root = ET.parse(source).getroot()
    nodes = {n.attrib["id"]: project(n.attrib["lat"], n.attrib["lon"]) for n in root.findall("node")}
    node_tags = {n.attrib["id"]: tags(n) for n in root.findall("node") if n.find("tag") is not None}
    ways = {w.attrib["id"]: ([n.attrib["ref"] for n in w.findall("nd")], tags(w)) for w in root.findall("way")}
    buildings, greens, paths, places = [], [], [], []
    roads, sidewalks, crossings = [], [], []
    crossing_nodes = defaultdict(list)
    used_members = set()

    def inside(point):
        return bounds[0] <= point[0] <= bounds[2] and bounds[1] <= point[1] <= bounds[3]

    def overlaps(points):
        xs, zs = zip(*points)
        return min(xs) <= bounds[2] and max(xs) >= bounds[0] and min(zs) <= bounds[3] and max(zs) >= bounds[1]

    def add_area(key, t, rim, holes):
        if len(rim) < 3 or not overlaps(rim):
            return
        name = t.get("name")
        if (t.get("building") not in {None, "no", "roof", "construction"}
                and t.get("location") != "underground" and t.get("indoor") != "yes"):
            buildings.append(dict(id=key, name=name, rings=[rim, *holes], height=building_height(t)))
        elif green_type(t):
            greens.append([green_type(t), [rim, *holes]])
        if name and t.get("location") != "underground":
            places.append([name, rim[0]])

    def add_path(kind, points, width):
        for chunk in clipped_paths(points, bounds):
            paths.append([kind, chunk, width])

    for relation in root.findall("relation"):
        t = tags(relation)
        if t.get("type") != "multipolygon" or not (t.get("building") or green_type(t)):
            continue
        members = [(m.attrib.get("role"), m.attrib["ref"]) for m in relation.findall("member")
                   if m.attrib["type"] == "way" and m.attrib["ref"] in ways]
        outer = list(join_rings([ways[key][0] for role, key in members if role in {"outer", ""} and ways[key][0]]))
        inner = list(join_rings([ways[key][0] for role, key in members if role == "inner" and ways[key][0]]))
        hole_points = [[nodes[n] for n in ring[:-1]] for ring in inner if all(n in nodes for n in ring)]
        for index, ring in enumerate(outer):
            if all(n in nodes for n in ring):
                rim = dedupe_points([nodes[n] for n in ring[:-1]])
                holes = [hole for hole in hole_points if point_in_ring(hole[0], rim)]
                add_area(f"r{relation.attrib['id']}-{index}", t, rim, holes)
                used_members.update(key for _, key in members)

    for key, (refs, t) in ways.items():
        if len(refs) < 2 or not all(n in nodes for n in refs):
            continue
        points = dedupe_points([nodes[n] for n in refs])
        if len(points) < 2 or not overlaps(points):
            continue
        highway = t.get("highway")
        if outdoor(t):
            if t.get("footway") == "sidewalk":
                add_path("sidewalk", points, path_width(t, SIDEWALK_WIDTH, 9))
                sidewalks.append(points)
            elif t.get("footway") == "crossing":
                kind = crossing_kind(t)
                if kind:
                    add_path(kind, points, path_width(t, 2.8, 9))
                    crossings.append(points)
            elif highway in WALK_TYPES:
                add_path("walk", points, path_width(t, 3.0 if highway == "pedestrian" else 2.0, 14))
            elif highway in STREET_TYPES or (highway == "service" and t.get("service") != "parking_aisle"):
                width = road_width(t)
                add_path("service" if highway == "service" else "street", points, width)
                roads.append((points, t, width))
                for i, ref in enumerate(refs):
                    if node_tags.get(ref, {}).get("highway") != "crossing" or not inside(nodes[ref]):
                        continue
                    a, b = nodes[refs[max(0, i - 1)]], nodes[refs[min(len(refs) - 1, i + 1)]]
                    if a != b:
                        crossing_nodes[ref].append((direction(a, b), width))
            elif t.get("waterway") in {"stream", "river"}:
                add_path("creek", points, path_width(t, 1.8 if t.get("waterway") == "stream" else 6.0))
        if len(refs) >= 4 and refs[0] == refs[-1] and key not in used_members:
            add_area(f"w{key}", t, points[:-1], [])

    mapped_sidewalks = SegmentIndex(sidewalks)
    for points, t, width in roads:
        for side, sign in sidewalk_tags(t):
            pavement = sidewalk_width(t, side)
            offset = sign * (width / 2 + pavement / 2 + 0.25)
            for section in unmapped_sections(offset_path(points, offset), mapped_sidewalks):
                add_path("sidewalk", section, pavement)

    mapped_crossings = SegmentIndex(crossings)
    for ref, roads_at_node in crossing_nodes.items():
        point = nodes[ref]
        kind = crossing_kind(node_tags[ref])
        if not kind or mapped_crossings.covers(point, radius=6.5):
            continue
        heading, width = max(roads_at_node, key=lambda road: road[1])
        # A lone crossing point on a multiway junction does not identify a leg.
        if any(abs(dx * heading[0] + dz * heading[1]) < 0.78 for (dx, dz), _ in roads_at_node):
            continue
        normal = (heading[1], -heading[0])
        endpoints = [[round(v + side * n * (width / 2 + 0.75), 2) for v, n in zip(point, normal)] for side in (-1, 1)]
        add_path(kind, endpoints, path_width(node_tags[ref], 2.8, 9))

    for ref, t in node_tags.items():
        name = t.get("name")
        if not name or not inside(nodes[ref]):
            continue
        places.append([name, nodes[ref]])
        if name == "Downtown Berkeley" and t.get("public_transport") == "station" and t.get("network") == "BART":
            places.append(["Downtown Berkeley BART", nodes[ref]])

    with Image.open(tiff_path) as dem:
        width, height = dem.size
        elevation = [round(value, 2) for value in dem.convert("F").get_flattened_data()]
    if not all(math.isfinite(value) and -100 < value < 1500 for value in elevation):
        raise ValueError("Elevation grid contains missing or invalid samples.")
    data = dict(bounds=bounds, origin=[ORIGIN_LAT, ORIGIN_LON], scale=[LONGITUDE_SCALE, METERS_PER_DEGREE],
                grid=[width, height], elevation=elevation, buildings=buildings, greens=greens, paths=paths, places=places)
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")
    counts = {kind: sum(entry[0] == kind for entry in paths) for kind in sorted({entry[0] for entry in paths})}
    print(f"{len(buildings)} buildings, {len(greens)} land areas, elevation {min(elevation):.1f}–{max(elevation):.1f} m")
    print("Mapped paths by kind:", counts)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="OSM XML extract")
    parser.add_argument("tiff", type=Path, help="EPSG:4326 elevation TIFF aligned to bounds")
    parser.add_argument("output", type=Path)
    parser.add_argument("--bounds", type=float, nargs=4, default=DEFAULT_BOUNDS, metavar=("WEST", "SOUTH", "EAST", "NORTH"))
    args = parser.parse_args()
    main(args.source, args.tiff, args.output, args.bounds)
