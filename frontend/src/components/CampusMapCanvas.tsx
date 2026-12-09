import { useEffect, useState } from "react";
import { Circle, CircleMarker, MapContainer, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { ExternalLink, Layers } from "lucide-react";
import type { CampusBuilding, CampusEdge, CampusNode, ComputedRoute } from "../types";

export const AURORA_PROVISIONAL_CENTER: [number, number] = [
  Number(import.meta.env.VITE_CAMPUS_CENTER_LAT || 17.5390768),
  Number(import.meta.env.VITE_CAMPUS_CENTER_LNG || 78.9169954),
];

export const AURORA_GOOGLE_MAPS_URL =
  "https://www.google.com/maps/@17.5390768,78.9169954,17.6z?entry=ttu";

type TileLayerMode = "google_map" | "google_satellite" | "osm";

const TILE_CONFIG: Record<TileLayerMode, { label: string; url: string; attribution: string }> = {
  google_map: {
    label: "Google Map",
    url: "https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}",
    attribution: "Map data &copy; Google",
  },
  google_satellite: {
    label: "Satellite",
    url: "https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}",
    attribution: "Imagery &copy; Google",
  },
  osm: {
    label: "OpenStreetMap",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  },
};

function RecenterController({ center, zoom }: { center?: [number, number]; zoom?: number }) {
  const map = useMap();
  useEffect(() => {
    if (center) {
      map.setView(center, zoom ?? map.getZoom(), { animate: true });
    }
  }, [center?.[0], center?.[1], zoom, map]);
  return null;
}

function ClickPicker({ onPick }: { onPick?: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onPick?.(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    },
  });
  return null;
}

interface CampusMapCanvasProps {
  heightClass?: string;
  center?: [number, number];
  zoom?: number;
  buildings?: CampusBuilding[];
  nodes?: CampusNode[];
  edges?: CampusEdge[];
  selectedPosition?: [number, number] | null;
  liveGpsPosition?: { lat: number; lng: number; accuracy: number } | null;
  activeRoute?: ComputedRoute | null;
  onMapClick?: (lat: number, lng: number) => void;
  onNodeClick?: (node: CampusNode) => void;
  onBuildingClick?: (building: CampusBuilding) => void;
}

export function CampusMapCanvas({
  heightClass = "h-[420px]",
  center = AURORA_PROVISIONAL_CENTER,
  zoom = 18,
  buildings = [],
  nodes = [],
  edges = [],
  selectedPosition,
  liveGpsPosition,
  activeRoute,
  onMapClick,
  onNodeClick,
  onBuildingClick,
}: CampusMapCanvasProps) {
  const [tileMode, setTileMode] = useState<TileLayerMode>("google_map");
  const [tileError, setTileError] = useState(false);
  const nodeLookup = new Map(nodes.map((n) => [n.id, n]));

  const routeColor =
    activeRoute?.routeType === "ACCESSIBLE"
      ? "#10b981"
      : activeRoute?.routeType === "ALTERNATIVE"
        ? "#a855f7"
        : "#2563eb";

  const activeTile = TILE_CONFIG[tileMode];

  return (
    <div className={`relative w-full overflow-hidden rounded-xl border border-slate-800 ${heightClass}`}>
      {/* Map Style Switcher & Google Maps Link (bottom-left keeps north fields unobstructed) */}
      <div className="absolute bottom-3 left-3 z-[1000] flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-950/90 p-1 shadow-lg ring-1 ring-slate-700/80 backdrop-blur-md">
        <Layers className="ml-1.5 h-3.5 w-3.5 text-slate-400" />
        {(Object.keys(TILE_CONFIG) as TileLayerMode[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTileError(false);
              setTileMode(key);
            }}
            className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
              tileMode === key
                ? "bg-blue-600 text-white"
                : "text-slate-300 hover:bg-slate-800 hover:text-white"
            }`}
          >
            {TILE_CONFIG[key].label}
          </button>
        ))}
        <a
          href={AURORA_GOOGLE_MAPS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-blue-300 hover:text-blue-200"
          title="Open Aurora Deemed University, Bhuvanagiri in Google Maps"
        >
          Google Maps
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      {tileError && (
        <div className="absolute left-3 top-3 z-[1000] rounded-lg bg-amber-950/90 px-3 py-1.5 text-xs text-amber-200 ring-1 ring-amber-500/40">
          Tile provider unreachable; switch layer or check network. Vector overlays remain active.
        </div>
      )}

      <MapContainer center={center} zoom={zoom} className="h-full w-full" scrollWheelZoom>
        <TileLayer
          key={tileMode}
          attribution={activeTile.attribution}
          url={activeTile.url}
          eventHandlers={{
            tileerror: () => setTileError(true),
          }}
        />
        <RecenterController center={center} zoom={zoom} />
        {onMapClick && <ClickPicker onPick={onMapClick} />}

        {/* Campus Walking Edges */}
        {edges.map((edge) => {
          const src = nodeLookup.get(edge.source_node_id);
          const dst = nodeLookup.get(edge.target_node_id);
          if (!src || !dst) return null;

          const color =
            edge.restricted || edge.temporarily_closed
              ? "#ef4444"
              : edge.verification_status === "verified"
                ? "#10b981"
                : edge.accessible
                  ? "#6366f1"
                  : "#f59e0b";

          return (
            <Polyline
              key={edge.id}
              positions={[
                [src.latitude, src.longitude],
                [dst.latitude, dst.longitude],
              ]}
              pathOptions={{
                color,
                weight: edge.restricted || edge.temporarily_closed ? 2 : 3,
                opacity: edge.restricted || edge.temporarily_closed ? 0.55 : 0.75,
                dashArray: edge.verification_status === "verified" ? undefined : "6 6",
              }}
            >
              <Popup>
                <div className="text-xs">
                  <p className="font-semibold">{edge.path_type.replace(/_/g, " ")}</p>
                  <p>{Math.round(edge.distance_meters)}m • {edge.accessible ? "Accessible" : "Stairs/Non-accessible"}</p>
                  <p className="text-slate-400">Status: {edge.verification_status}</p>
                  {Boolean(edge.temporarily_closed) && <p className="text-rose-400">Temporarily Closed</p>}
                  {Boolean(edge.restricted) && <p className="text-rose-400">Restricted Area</p>}
                </div>
              </Popup>
            </Polyline>
          );
        })}

        {/* Active Calculated Route Polyline */}
        {activeRoute && activeRoute.coordinates.length >= 2 && (
          <Polyline
            positions={activeRoute.coordinates}
            pathOptions={{
              color: routeColor,
              weight: 6,
              opacity: 0.95,
              dashArray: activeRoute.routeType === "ALTERNATIVE" ? "10 8" : undefined,
            }}
          />
        )}

        {/* Campus Buildings */}
        {buildings.map((b) => {
          const isVerified = b.verification_status === "verified";
          return (
            <CircleMarker
              key={b.id}
              center={[b.center_lat, b.center_lng]}
              radius={9}
              pathOptions={{
                color: isVerified ? "#10b981" : b.verification_status === "pending" ? "#f59e0b" : "#8b5cf6",
                fillColor: isVerified ? "#059669" : b.verification_status === "pending" ? "#d97706" : "#6d28d9",
                fillOpacity: 0.88,
                weight: 2,
              }}
              eventHandlers={{
                click: () => onBuildingClick?.(b),
              }}
            >
              <Popup>
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-white">{b.name}</p>
                  <p className="text-slate-300">{b.category}</p>
                  <p className="font-mono text-[10px] uppercase text-violet-300">
                    {b.verification_status.replace(/_/g, " ")}
                  </p>
                </div>
              </Popup>
              <Tooltip
                permanent
                direction={
                  b.name === "Entrance"
                    ? "left"
                    : b.name === "Library"
                      ? "right"
                      : b.name.includes("Aurora")
                        ? "bottom"
                        : "top"
                }
                offset={
                  b.name === "Entrance"
                    ? [-8, 0]
                    : b.name === "Library"
                      ? [8, 0]
                      : b.name.includes("Aurora")
                        ? [0, 8]
                        : [0, -8]
                }
                className="!border-slate-700 !bg-slate-950/90 !px-1.5 !py-0.5 !text-[10px] !font-semibold !text-slate-100 !shadow"
              >
                {b.name}
              </Tooltip>
            </CircleMarker>
          );
        })}

        {/* Routing Nodes */}
        {nodes.map((n) => (
          <CircleMarker
            key={n.id}
            center={[n.latitude, n.longitude]}
            radius={4.5}
            pathOptions={{
              color: n.node_type === "QR_CHECKPOINT" ? "#22d3ee" : "#94a3b8",
              fillColor: n.node_type === "QR_CHECKPOINT" ? "#06b6d4" : "#cbd5e1",
              fillOpacity: 0.9,
              weight: 1.5,
            }}
            eventHandlers={{
              click: () => onNodeClick?.(n),
            }}
          >
            <Popup>
              <div className="text-xs">
                <p className="font-semibold">{n.label || n.node_type}</p>
                <p className="text-slate-400">Type: {n.node_type}</p>
                <p className="text-slate-400">{n.accessible ? "Accessible" : "Non-accessible"}</p>
              </div>
            </Popup>
          </CircleMarker>
        ))}

        {/* Selected Report / Handover Pin */}
        {selectedPosition && (
          <CircleMarker
            center={selectedPosition}
            radius={9}
            pathOptions={{ color: "#f43f5e", fillColor: "#fb7185", fillOpacity: 0.9, weight: 3 }}
          >
            <Popup>Selected Campus Location</Popup>
          </CircleMarker>
        )}

        {/* Live Student GPS Marker + Accuracy Radius */}
        {liveGpsPosition && (
          <>
            <Circle
              center={[liveGpsPosition.lat, liveGpsPosition.lng]}
              radius={Math.min(liveGpsPosition.accuracy, 150)}
              pathOptions={{ color: "#3b82f6", fillColor: "#3b82f6", fillOpacity: 0.16, weight: 1.5 }}
            />
            <CircleMarker
              center={[liveGpsPosition.lat, liveGpsPosition.lng]}
              radius={8}
              pathOptions={{ color: "#ffffff", fillColor: "#2563eb", fillOpacity: 1, weight: 3 }}
            >
              <Popup>
                Your Real-Time Location (±{Math.round(liveGpsPosition.accuracy)}m)
              </Popup>
            </CircleMarker>
          </>
        )}
      </MapContainer>
    </div>
  );
}
