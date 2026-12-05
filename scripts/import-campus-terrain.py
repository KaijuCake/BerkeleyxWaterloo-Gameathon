"""Reproject a local 3DEP raster into the browser's coarse and fine terrain grids."""

import argparse
import json
import math
from pathlib import Path
from xml.etree import ElementTree as ET

import numpy as np
import rasterio
from rasterio.transform import from_bounds
from rasterio.warp import Resampling, reproject


ORIGIN_LAT, ORIGIN_LON = 37.8713, -122.2576
METERS_PER_DEGREE = 111132.0
LONGITUDE_SCALE = 111320.0 * math.cos(math.radians(ORIGIN_LAT))


def project(lat, lon):
    return [round((float(lon) - ORIGIN_LON) * LONGITUDE_SCALE, 2),
            round((ORIGIN_LAT - float(lat)) * METERS_PER_DEGREE, 2)]


def reproject_grid(source, bounds, width, height, include_edges=False):
    west, south, east, north = bounds
    if include_edges:
        pad_x = (east - west) / (width - 1) / 2
        pad_y = (north - south) / (height - 1) / 2
        west, east = west - pad_x, east + pad_x
        south, north = south - pad_y, north + pad_y
    transform = from_bounds(west, south, east, north, width, height)
    output = np.empty((height, width), dtype="float32")
    reproject(rasterio.band(source, 1), output, dst_transform=transform, dst_crs="EPSG:4326",
              dst_nodata=-9999, resampling=Resampling.bilinear)
    if not np.all(np.isfinite(output) & (output > -100) & (output < 1500)):
        raise ValueError("The 3DEP raster does not provide a complete elevation grid for the requested bounds.")
    return output, transform


def stairs_for_map(osm_path, samples, bounds, sproul, existing):
    west, north, east, south = bounds
    rows, columns = samples.shape
    layout = ET.parse(osm_path).getroot()
    nodes = {node.get("id"): project(node.get("lat"), node.get("lon")) for node in layout.findall("node")}
    skip = {stair["id"].split("-")[0] for stair in (*sproul, *existing)}
    stairs = list(existing)

    def height(point):
        u = (point[0] - west) / (east - west) * (columns - 1)
        v = (point[1] - north) / (south - north) * (rows - 1)
        i, j = min(columns - 2, int(u)), min(rows - 2, int(v))
        left = samples[j, i] * (1 - v + j) + samples[j + 1, i] * (v - j)
        right = samples[j, i + 1] * (1 - v + j) + samples[j + 1, i + 1] * (v - j)
        return float(left * (1 - u + i) + right * (u - i))

    for way in layout.findall("way"):
        key = way.get("id")
        t = {tag.get("k"): tag.get("v") for tag in way.findall("tag")}
        if (t.get("highway") != "steps" or key in skip or t.get("indoor") == "yes"
                or t.get("tunnel") in {"yes", "building_passage"} or t.get("location") == "underground"
                or t.get("layer", "0").startswith("-")):
            continue
        refs = [node.get("ref") for node in way.findall("nd")]
        if not all(ref in nodes for ref in refs):
            continue
        points = [nodes[ref] for ref in refs]
        if len(points) < 2 or not all(west + 4 < x < east - 4 and north + 4 < z < south - 4 for x, z in points):
            continue
        direct = math.dist(points[0], points[-1])
        if direct < 0.6:
            continue
        length = sum(math.dist(a, b) for a, b in zip(points, points[1:]))
        runs = list(zip(points, points[1:])) if direct < length * 0.93 else [(points[0], points[-1])]
        try:
            tagged_count = int(t.get("step_count", "0"))
        except ValueError:
            tagged_count = 0
        try:
            width = float(t.get("width", "2.1").split()[0])
        except ValueError:
            width = 2.1
        for i, (a, b) in enumerate(runs):
            run = math.dist(a, b)
            if run < 0.76:
                continue
            count = max(2, round(tagged_count * run / length)) if tagged_count else 0
            rise = abs(height(b) - height(a))
            if rise / run > 1.4 or (not count and (rise < 0.27 or rise / run < 0.045)):
                continue
            stairs.append(dict(id=f"{key}-{i}", path=[a, b], steps=count, width=min(10, max(1.1, width)),
                               rail=any(k.startswith("handrail") and v == "yes" for k, v in t.items()),
                               direction=t.get("incline")))
    return stairs


def main(args):
    west, south, east, north = args.bounds
    bounds = project(north, west) + project(south, east)
    dx, dz = bounds[2] - bounds[0], bounds[3] - bounds[1]
    coarse_grid = (max(2, round(dx / 9)), max(2, round(dz / 11)))
    fine_grid = (max(2, round(dx / 2) + 1), max(2, round(dz / 2) + 1))
    with rasterio.open(args.input) as source:
        coarse, transform = reproject_grid(source, args.bounds, *coarse_grid)
        fine, _ = reproject_grid(source, args.bounds, *fine_grid, include_edges=True)
    args.coarse.parent.mkdir(parents=True, exist_ok=True)
    with rasterio.open(args.coarse, "w", driver="GTiff", width=coarse_grid[0], height=coarse_grid[1],
                       count=1, dtype="float32", crs="EPSG:4326", transform=transform) as image:
        image.write(coarse, 1)

    sproul = json.loads(args.sproul.read_text(encoding="utf-8"))["stairs"] if args.sproul else []
    existing = json.loads(args.preserve_stairs.read_text(encoding="utf-8"))["stairs"] if args.preserve_stairs else []
    stairs = stairs_for_map(args.osm, fine, bounds, sproul, existing)
    values = np.rint(fine * 100)
    if values.min() >= 0 and values.max() <= 65535:
        encoding, dtype = "u16cm", "<u2"
    elif values.min() >= -32768 and values.max() <= 32767:
        encoding, dtype = "i16cm", "<i2"
    else:
        raise ValueError("Elevation grid exceeds the supported 16-bit centimeter range.")
    args.terrain.parent.mkdir(parents=True, exist_ok=True)
    args.terrain.write_text(json.dumps(dict(bounds=bounds, grid=fine_grid, encoding=encoding, stairs=stairs),
                                      separators=(",", ":")) + "\n", encoding="utf-8")
    args.terrain.with_name("campus-elevation.bin").write_bytes(values.astype(dtype).tobytes())
    print(f"Coarse {coarse_grid}, fine {fine_grid} {encoding}, elevation {fine.min():.2f}–{fine.max():.2f} m")
    print(f"{len(stairs)} outdoor stair runs, {len(existing)} preserved from the prior map")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="Local 3DEP GeoTIFF")
    parser.add_argument("osm", type=Path, help="OpenStreetMap XML extract")
    parser.add_argument("coarse", type=Path, help="Coarse EPSG:4326 TIFF for import-campus.py")
    parser.add_argument("terrain", type=Path, help="Browser terrain JSON")
    parser.add_argument("--bounds", type=float, nargs=4, required=True, metavar=("WEST", "SOUTH", "EAST", "NORTH"))
    parser.add_argument("--sproul", type=Path, help="Separate detailed Sproul layout to avoid duplicate stairs")
    parser.add_argument("--preserve-stairs", type=Path, help="Existing terrain JSON with hand-adjusted stair widths")
    main(parser.parse_args())
