import json
from pathlib import Path
from collections import defaultdict
from shapely.geometry import shape, mapping
from shapely.ops import unary_union
from shapely.validation import explain_validity

ROOT = Path.cwd()
SOURCE = ROOT / "krishna-ntr-mandals.geojson"
OUTPUT = ROOT / "frontend" / "data" / "gis" / "districts.geojson"
REPORT = ROOT / "districts-validation.txt"

EXPECTED = {
    510: ("Krishna", 26),
    749: ("NTR", 20),
}

def main():
    if not SOURCE.exists():
        raise FileNotFoundError(f"Source file not found: {SOURCE}")

    data = json.loads(SOURCE.read_text(encoding="utf-8"))
    grouped = defaultdict(list)
    errors = []
    counts = defaultdict(int)

    for index, feature in enumerate(data.get("features", []), start=1):
        props = feature.get("properties") or {}
        geometry_data = feature.get("geometry")
        lgd = props.get("district_lgd")

        if lgd not in EXPECTED:
            continue

        name, _ = EXPECTED[lgd]

        if not geometry_data:
            errors.append(f"Feature {index} ({name}): missing geometry")
            continue

        geom = shape(geometry_data)

        if geom.is_empty:
            errors.append(f"Feature {index} ({name}): empty geometry")
            continue

        if geom.geom_type not in ("Polygon", "MultiPolygon"):
            errors.append(
                f"Feature {index} ({name}): unexpected {geom.geom_type}"
            )
            continue

        if not geom.is_valid:
            errors.append(
                f"Feature {index} ({name}): {explain_validity(geom)}"
            )
            continue

        grouped[lgd].append(geom)
        counts[lgd] += 1

    for lgd, (name, expected_count) in EXPECTED.items():
        if counts[lgd] != expected_count:
            errors.append(
                f"{name}: expected {expected_count} valid polygons, "
                f"found {counts[lgd]}"
            )

    if errors:
        REPORT.write_text(
            "DISTRICT MERGE STOPPED\n\n" + "\n".join(errors),
            encoding="utf-8"
        )
        print(REPORT.read_text(encoding="utf-8"))
        raise SystemExit("Fix validation errors before merging.")

    features = []
    report_lines = [
        "KRISHNA + NTR DISTRICT GEOMETRY VALIDATION",
        "=" * 48,
        "Source: AP Mandals GIS FeatureServer",
        "Method: Dissolve/union of mandal polygons by district LGD",
        "Input CRS requested: EPSG:4326",
        ""
    ]

    all_bounds = []

    for lgd, (name, expected_count) in EXPECTED.items():
        merged = unary_union(grouped[lgd])

        if merged.is_empty or not merged.is_valid:
            reason = explain_validity(merged)
            raise RuntimeError(f"{name} merged geometry invalid: {reason}")

        if merged.geom_type not in ("Polygon", "MultiPolygon"):
            raise RuntimeError(
                f"{name}: unexpected merged type {merged.geom_type}"
            )

        minx, miny, maxx, maxy = merged.bounds
        all_bounds.append(merged.bounds)

        features.append({
            "type": "Feature",
            "properties": {
                "district_name": name,
                "district_lgd": lgd,
                "mandal_count": expected_count,
                "source": "Andhra Pradesh GIS - AP_Mandals_688",
                "boundary_method": "Union of mandal polygons",
                "boundary_status": "Planning/reference geometry"
            },
            "geometry": mapping(merged)
        })

        report_lines.extend([
            f"District: {name}",
            f"LGD: {lgd}",
            f"Input mandal polygons: {expected_count}",
            f"Output geometry: {merged.geom_type}",
            f"Valid: {merged.is_valid}",
            f"Bounds (longitude, latitude): {merged.bounds}",
            ""
        ])

    combined = (
        min(b[0] for b in all_bounds),
        min(b[1] for b in all_bounds),
        max(b[2] for b in all_bounds),
        max(b[3] for b in all_bounds)
    )

    output_data = {
        "type": "FeatureCollection",
        "name": "Krishna_NTR_District_Boundaries",
        "features": features
    }

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)

    if OUTPUT.exists():
        backup = OUTPUT.with_name("districts.geojson.backup")
        backup.write_bytes(OUTPUT.read_bytes())
        report_lines.append(f"Previous boundary file backed up: {backup}")

    OUTPUT.write_text(
        json.dumps(output_data, separators=(",", ":")),
        encoding="utf-8"
    )

    report_lines.extend([
        "COMBINED MAP BOUNDS",
        f"West longitude: {combined[0]}",
        f"South latitude: {combined[1]}",
        f"East longitude: {combined[2]}",
        f"North latitude: {combined[3]}",
        "",
        f"Output: {OUTPUT}",
        "Result: SUCCESS"
    ])

    REPORT.write_text("\n".join(report_lines), encoding="utf-8")

    print("\n".join(report_lines))
    print(f"\nCreated: {OUTPUT}")
    print(f"Size: {OUTPUT.stat().st_size:,} bytes")

if __name__ == "__main__":
    main()
