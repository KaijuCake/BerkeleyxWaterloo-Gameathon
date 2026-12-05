"""Build the compact browser dataset from an OSM map XML and USGS 3DEP TIFF."""

import json
import math
import re
import sys
from pathlib import Path
from xml.etree import ElementTree as ET

from PIL import Image


WEST, SOUTH, EAST, NORTH = -122.2674, 37.8672, -122.2478, 37.8754
METERS_PER_DEGREE = 111132.0
LONGITUDE_SCALE = 111320.0 * math.cos(math.radians((NORTH + SOUTH) / 2))


def project(lat, lon):
    x = (float(lon) - (WEST + EAST) / 2) * LONGITUDE_SCALE
    z = ((NORTH + SOUTH) / 2 - float(lat)) * METERS_PER_DEGREE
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


def main(source, tiff_path, destination):
    root = ET.parse(source).getroot()
    nodes = {n.attrib["id"]: project(n.attrib["lat"], n.attrib["lon"]) for n in root.findall("node")}
    ways = {w.attrib["id"]: ([n.attrib["ref"] for n in w.findall("nd")], tags(w)) for w in root.findall("way")}
    bounds = project(NORTH, WEST) + project(SOUTH, EAST)
    buildings, greens, paths, places = [], [], [], []
    used_members = set()

    def inside_map(ring):
        return any(bounds[0] <= x <= bounds[2] and bounds[1] <= z <= bounds[3] for x, z in ring)

    def add_area(key, t, rim, holes):
        if not inside_map(rim):
            return
        name = t.get("name")
        if t.get("building") not in {None, "no", "roof", "construction"}:
            buildings.append(dict(id=key, name=name, rings=[rim, *holes], height=building_height(t)))
        elif green_type(t):
            greens.append([green_type(t), [rim, *holes]])
        if name:
            places.append([name, rim[0]])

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
                rim = [nodes[n] for n in ring[:-1]]
                holes = [hole for hole in hole_points if point_in_ring(hole[0], rim)]
                add_area(f"r{relation.attrib['id']}-{index}", t, rim, holes)
                used_members.update(key for _, key in members)

    for key, (refs, t) in ways.items():
        if len(refs) < 2 or not all(n in nodes for n in refs):
            continue
        points = [nodes[n] for n in refs]
        highway = t.get("highway")
        if inside_map(points):
            if highway in {"footway", "path", "pedestrian", "steps", "cycleway", "track"} and t.get("tunnel") != "yes":
                paths.append(["walk", points])
            elif highway in {"tertiary", "secondary", "primary", "residential", "unclassified", "living_street"}:
                paths.append(["street", points])
            elif highway == "service" and t.get("service") != "parking_aisle" and t.get("tunnel") != "yes":
                paths.append(["service", points])
            elif t.get("waterway") in {"stream", "river"} and t.get("tunnel") not in {"yes", "culvert"}:
                paths.append(["creek", points])
        if len(refs) >= 4 and refs[0] == refs[-1] and key not in used_members:
            add_area(f"w{key}", t, points[:-1], [])

    for node in root.findall("node"):
        name = tags(node).get("name")
        if name:
            places.append([name, nodes[node.attrib["id"]]])

    with Image.open(tiff_path) as dem:
        width, height = dem.size
        elevation = [round(value, 2) for value in dem.convert("F").get_flattened_data()]
    if not all(math.isfinite(value) and -100 < value < 1500 for value in elevation):
        raise ValueError("Elevation grid contains missing or invalid samples.")
    data = dict(bounds=bounds, origin=[(NORTH + SOUTH) / 2, (WEST + EAST) / 2],
                scale=[LONGITUDE_SCALE, METERS_PER_DEGREE], grid=[width, height], elevation=elevation, buildings=buildings,
                greens=greens, paths=paths, places=places)
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    print(f"{len(buildings)} buildings, {len(paths)} path segments, {len(greens)} land areas, "
          f"elevation {min(elevation):.1f}–{max(elevation):.1f} m")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], Path(sys.argv[3]))
