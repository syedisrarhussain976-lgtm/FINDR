# Aurora University (Bhongir Campus) Mapping & Survey Guide

## 1. Geographic Integrity Policy

FINDR does **not** fabricate building footprints or pedestrian walkways as surveyed reality.
- **Verified Reference Center (Google Maps)**: `17.5390768° N, 78.9169954° E` (Aurora Deemed University, Bhuvanagiri / Bhongir, Yadadri Bhuvanagiri District, Telangana `508116`).
- **Google Maps Reference**: https://www.google.com/maps/@17.5390768,78.9169954,17.6z
- **Verification States**:
  - `verified`: Physically surveyed GPS points/paths approved by a campus administrator. Used for live student navigation.
  - `pending`: Newly imported GeoJSON or admin-digitized features awaiting verification.
  - `demonstration_only`: Sample interconnected campus graph seeded for hackathon A* routing demonstrations; visibly labelled **DEMONSTRATION DATA** in the UI.

## 2. Physical Campus Survey Workflow

1. Walk the Aurora Bhongir campus with a GPS-enabled mobile device (or export an official site plan / CAD GeoJSON).
2. Open **Admin Panel -> Campus Map Editor** (`/admin/map-editor`).
3. Import GeoJSON (`FeatureCollection`) or click on the map to digitize:
   - **Buildings & Entrances** (`ENTRANCE`, `GATE`, `RAMP`, `STAIRS`, `LIFT`).
   - **Pedestrian Walkways** (`WALKWAY`, `ACCESSIBLE_PATH`, `RAMP`, `STAIRS`).
4. Mark stairways with `accessible = false` and ramps/elevators with `accessible = true` so step-free routing works accurately.
5. Click **Verify Pending Features** to publish the surveyed graph for live student routing.
6. Upload calibrated floor plans and place **QR Checkpoints** at building entrances and indoor corridors to handle GPS signal attenuation inside buildings.
