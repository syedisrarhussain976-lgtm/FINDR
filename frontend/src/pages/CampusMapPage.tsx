import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  Accessibility,
  AlertTriangle,
  Compass,
  Crosshair,
  LocateFixed,
  Navigation,
  QrCode,
  Route,
  Square,
} from "lucide-react";
import { AURORA_PROVISIONAL_CENTER, CampusMapCanvas } from "../components/CampusMapCanvas";
import { MapDataBadge } from "../components/Badges";
import { apiRequest } from "../services/api";
import type { CampusBuilding, CampusEdge, CampusNode, CampusPlace, ComputedRoute } from "../types";

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function minDistanceToPolylineMeters(lat: number, lng: number, coords: [number, number][]): number {
  let minD = Infinity;
  for (const [pLat, pLng] of coords) {
    const d = haversineMeters(lat, lng, pLat, pLng);
    if (d < minD) minD = d;
  }
  return minD;
}

export function CampusMapPage() {
  const location = useLocation();
  const navState = (location.state || {}) as {
    destLat?: number;
    destLng?: number;
    destLabel?: string;
  };

  const [buildings, setBuildings] = useState<CampusBuilding[]>([]);
  const [places, setPlaces] = useState<CampusPlace[]>([]);
  const [nodes, setNodes] = useState<CampusNode[]>([]);
  const [edges, setEdges] = useState<CampusEdge[]>([]);
  const [hasVerifiedGraph, setHasVerifiedGraph] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [includeDemoData, setIncludeDemoData] = useState(true);
  const [accessibleOnly, setAccessibleOnly] = useState(false);

  const [originLat, setOriginLat] = useState(17.53825);
  const [originLng, setOriginLng] = useState(78.91785);
  const [destLat, setDestLat] = useState<number>(navState.destLat ?? 17.5390768);
  const [destLng, setDestLng] = useState<number>(navState.destLng ?? 78.9169954);
  const [destLabel, setDestLabel] = useState<string>(
    navState.destLabel ?? "Aurora Deemed University, Bhuvanagiri"
  );

  const [routes, setRoutes] = useState<ComputedRoute[]>([]);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);
  const [routeWarning, setRouteWarning] = useState<string | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);

  // Live GPS Tracking state
  const [gpsActive, setGpsActive] = useState(false);
  const [gpsFetching, setGpsFetching] = useState(false);
  const [gpsPos, setGpsPos] = useState<{ lat: number; lng: number; accuracy: number; updatedAt: string } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [mapCenter, setMapCenter] = useState<[number, number]>(AURORA_PROVISIONAL_CENTER);
  const [deviationNotice, setDeviationNotice] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  // QR Indoor Fallback state
  const [qrToken, setQrToken] = useState("");
  const [qrMessage, setQrMessage] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiRequest<{ surveyStatus: { hasVerifiedCampusGraph: boolean } }>("/campus/info"),
      apiRequest<{ buildings: CampusBuilding[] }>(`/campus/buildings?includeDemo=${includeDemoData}`),
      apiRequest<{ places: CampusPlace[] }>(`/campus/places?includeDemo=${includeDemoData}`),
      apiRequest<{ nodes: CampusNode[] }>(`/campus/nodes?includeDemo=${includeDemoData}`),
      apiRequest<{ edges: CampusEdge[] }>(`/campus/edges?includeDemo=${includeDemoData}`),
    ])
      .then(([info, b, p, n, e]) => {
        setHasVerifiedGraph(info.surveyStatus.hasVerifiedCampusGraph);
        setBuildings(b.buildings);
        setPlaces(p.places);
        setNodes(n.nodes);
        setEdges(e.edges);
      })
      .catch(() => {});
  }, [includeDemoData]);

  // Automatically fetch user's real-time location on mount & clean up watcher on unmount
  const fetchRealTimeLocationOnce = (recenterToUser = false) => {
    if (!("geolocation" in navigator)) {
      setGpsError("Browser Geolocation API is unavailable.");
      return;
    }
    setGpsFetching(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          updatedAt: new Date().toLocaleTimeString(),
        };
        setGpsPos(next);
        setOriginLat(next.lat);
        setOriginLng(next.lng);
        if (recenterToUser) {
          setMapCenter([next.lat, next.lng]);
        }
        setGpsFetching(false);
      },
      (err) => {
        setGpsError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. Allow browser location to fetch your real-time GPS coordinates."
            : `Real-time GPS unavailable: ${err.message}`
        );
        setGpsFetching(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  useEffect(() => {
    fetchRealTimeLocationOnce(false);
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const calculateRoute = async (oLat = originLat, oLng = originLng, dLat = destLat, dLng = destLng) => {
    setRouteError(null);
    setRouteWarning(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        warning?: string;
        routes: ComputedRoute[];
      }>("/campus/route", {
        method: "POST",
        body: JSON.stringify({
          originLat: oLat,
          originLng: oLng,
          destinationLat: dLat,
          destinationLng: dLng,
          accessibleOnly,
          includeDemoData,
        }),
      });
      setRoutes(res.routes);
      setSelectedRouteIndex(0);
      setRouteWarning(res.warning ?? null);
    } catch (err) {
      setRoutes([]);
      setRouteError(err instanceof Error ? err.message : "Route calculation failed.");
    }
  };

  const activeRoute = routes[selectedRouteIndex] ?? null;

  const startGpsNavigation = () => {
    setGpsError(null);
    setDeviationNotice(null);

    if (!("geolocation" in navigator)) {
      setGpsError("Browser Geolocation API is unavailable in this environment.");
      return;
    }

    setGpsActive(true);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = pos.coords.accuracy;

        setGpsPos({ lat, lng, accuracy, updatedAt: new Date().toLocaleTimeString() });
        setOriginLat(lat);
        setOriginLng(lng);

        if (accuracy > 80) {
          setGpsError(`Weak GPS accuracy (±${Math.round(accuracy)}m). Consider scanning a campus QR checkpoint indoors.`);
        } else {
          setGpsError(null);
        }

        if (activeRoute && activeRoute.coordinates.length >= 2) {
          const distFromRoute = minDistanceToPolylineMeters(lat, lng, activeRoute.coordinates);
          if (distFromRoute > 35 && distFromRoute < 3000) {
            setDeviationNotice(
              `Route deviation detected (${Math.round(distFromRoute)}m off path). Recalculating walking route...`
            );
            void calculateRoute(lat, lng, destLat, destLng);
          }
        }
      },
      (err) => {
        setGpsError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. Enable browser location or select a campus starting point manually."
            : `GPS error: ${err.message}`
        );
        setGpsActive(false);
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 12000 }
    );
  };

  const stopGpsNavigation = () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setGpsActive(false);
  };

  const handleQrCheckin = async (tokenValue = qrToken) => {
    setQrMessage(null);
    try {
      const res = await apiRequest<{
        checkpoint: { label: string; latitude: number; longitude: number };
        message: string;
      }>("/campus/qr-checkin", {
        method: "POST",
        body: JSON.stringify({ token: tokenValue }),
      });
      setOriginLat(res.checkpoint.latitude);
      setOriginLng(res.checkpoint.longitude);
      setMapCenter([res.checkpoint.latitude, res.checkpoint.longitude]);
      setQrMessage(res.message);
      await calculateRoute(res.checkpoint.latitude, res.checkpoint.longitude, destLat, destLng);
    } catch (err) {
      setQrMessage(err instanceof Error ? err.message : "QR checkpoint lookup failed.");
    }
  };

  const filteredPlaces = places.filter(
    (p) =>
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.category.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const distanceToCampusMeters = gpsPos
    ? Math.round(haversineMeters(gpsPos.lat, gpsPos.lng, 17.5390768, 78.9169954))
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Aurora Deemed University, Bhuvanagiri — Campus Map</h1>
          <p className="text-sm text-slate-400">
            Coordinates: <span className="font-mono text-slate-300">17.5390768, 78.9169954</span> • Real-time GPS &amp; A* pedestrian routing
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MapDataBadge status={hasVerifiedGraph ? "verified" : "demonstration_only"} />
          <label className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={includeDemoData}
              onChange={(e) => setIncludeDemoData(e.target.checked)}
              className="rounded border-slate-700"
            />
            Demonstration Graph
          </label>
        </div>
      </div>

      {/* Real-Time Location Status Bar */}
      <div className="glass-card flex flex-col justify-between gap-3 rounded-xl px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3 text-xs">
          <LocateFixed className={`h-4 w-4 shrink-0 ${gpsPos ? "text-blue-400" : "text-amber-400"}`} />
          {gpsPos ? (
            <div>
              <span className="font-semibold text-white">Real-Time GPS Active: </span>
              <span className="font-mono text-blue-300">
                {gpsPos.lat.toFixed(6)}, {gpsPos.lng.toFixed(6)}
              </span>
              <span className="ml-2 text-slate-400">
                (±{Math.round(gpsPos.accuracy)}m • Updated {gpsPos.updatedAt}
                {distanceToCampusMeters !== null
                  ? ` • ${
                      distanceToCampusMeters > 1000
                        ? `${(distanceToCampusMeters / 1000).toFixed(2)} km`
                        : `${distanceToCampusMeters} m`
                    } from Aurora Bhuvanagiri`
                  : ""}
                )
              </span>
            </div>
          ) : (
            <span className="text-slate-300">
              {gpsFetching ? "Fetching your real-time GPS location..." : "Real-time location not locked yet."}
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => fetchRealTimeLocationOnce(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-600/20 px-3 py-1.5 text-xs font-semibold text-blue-200 hover:bg-blue-600/30"
          >
            <Crosshair className="h-3.5 w-3.5" />
            Fetch Live Location
          </button>
          <button
            type="button"
            onClick={() => setMapCenter(AURORA_PROVISIONAL_CENTER)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
          >
            Focus Aurora Campus
          </button>
        </div>
      </div>

      {!hasVerifiedGraph && (
        <div className="flex items-start gap-2.5 rounded-xl border border-violet-500/30 bg-violet-950/35 px-4 py-3 text-xs text-violet-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" />
          <span>
            <strong>Aurora University Pin Verified (Google Maps):</strong> Internal campus walking edges are currently using{" "}
            <strong>Demonstration Data</strong> aligned to <code className="text-violet-100">17.5390768, 78.9169954</code> until physical walkway survey verification is published in Admin Map Editor.
          </span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Controls Panel */}
        <div className="space-y-4">
          <div className="glass-card space-y-4 rounded-2xl p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Compass className="h-4 w-4 text-blue-400" />
              Destination &amp; Routing
            </h2>

            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search campus building or facility..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white"
            />

            <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
              {filteredPlaces.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setDestLat(p.latitude);
                    setDestLng(p.longitude);
                    setDestLabel(p.name);
                    setMapCenter([p.latitude, p.longitude]);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition ${
                    destLabel === p.name
                      ? "bg-blue-600/20 text-blue-200 ring-1 ring-blue-500/40"
                      : "bg-slate-950/60 text-slate-300 hover:bg-slate-800/70"
                  }`}
                >
                  <span className="truncate font-medium">{p.name}</span>
                  <span className="text-[10px] text-slate-500">{p.category}</span>
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300">
              <Accessibility className="h-4 w-4 text-emerald-400" />
              <input
                type="checkbox"
                checked={accessibleOnly}
                onChange={(e) => setAccessibleOnly(e.target.checked)}
              />
              Accessible Step-Free Route Only (Avoid Stairs)
            </label>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => calculateRoute()}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <Route className="h-3.5 w-3.5" />
                Find Route
              </button>

              {!gpsActive ? (
                <button
                  type="button"
                  onClick={startGpsNavigation}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  Track Live GPS
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopGpsNavigation}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-rose-500"
                >
                  <Square className="h-3.5 w-3.5" />
                  Stop GPS
                </button>
              )}
            </div>

            {gpsError && (
              <p className="rounded-lg bg-amber-950/50 p-2.5 text-[11px] text-amber-200">{gpsError}</p>
            )}
            {deviationNotice && (
              <p className="rounded-lg bg-blue-950/50 p-2.5 text-[11px] text-blue-200">{deviationNotice}</p>
            )}
            {routeError && (
              <p className="rounded-lg bg-rose-950/50 p-2.5 text-[11px] text-rose-200">{routeError}</p>
            )}
          </div>

          {/* QR Indoor Checkpoint Fallback */}
          <div className="glass-card space-y-3 rounded-2xl p-5">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
              <QrCode className="h-4 w-4" />
              Indoor QR Checkpoint Position Fallback
            </h3>
            <p className="text-[11px] text-slate-400">
              GPS can drift indoors. Scan or enter a verified QR checkpoint code (e.g.{" "}
              <code className="text-cyan-300">QR-DEMO-LIB-01</code> or{" "}
              <code className="text-cyan-300">QR-DEMO-CAFE-01</code>).
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={qrToken}
                onChange={(e) => setQrToken(e.target.value.toUpperCase())}
                placeholder="QR-DEMO-LIB-01"
                className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-white"
              />
              <button
                type="button"
                onClick={() => handleQrCheckin()}
                className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
              >
                Set Pos
              </button>
            </div>
            {qrMessage && <p className="text-[11px] text-cyan-200">{qrMessage}</p>}
          </div>
        </div>

        {/* Map & Turn-by-Turn Directions */}
        <div className="space-y-4 lg:col-span-2">
          <CampusMapCanvas
            heightClass="h-[460px]"
            center={mapCenter}
            zoom={18}
            buildings={buildings}
            nodes={nodes}
            edges={edges}
            selectedPosition={[destLat, destLng]}
            liveGpsPosition={gpsPos}
            activeRoute={activeRoute}
            onBuildingClick={(b) => {
              setDestLat(b.center_lat);
              setDestLng(b.center_lng);
              setDestLabel(b.name);
            }}
            onMapClick={(lat, lng) => {
              setOriginLat(lat);
              setOriginLng(lng);
            }}
          />

          <p className="text-[11px] text-slate-500">
            Tip: Switch between <strong>Google Map</strong>, <strong>Satellite</strong>, and <strong>OpenStreetMap</strong> at top-right of the map. Click any building to set destination, or click anywhere on the map to adjust start ({originLat.toFixed(5)}, {originLng.toFixed(5)}).
          </p>

          {routeWarning && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/35 px-4 py-2.5 text-xs text-amber-200">
              {routeWarning}
            </div>
          )}

          {routes.length > 0 && (
            <div className="glass-card rounded-2xl p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  {routes.map((r, idx) => (
                    <button
                      key={r.routeType}
                      type="button"
                      onClick={() => setSelectedRouteIndex(idx)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        selectedRouteIndex === idx
                          ? "bg-blue-600 text-white"
                          : "bg-slate-900 text-slate-400 hover:text-white"
                      }`}
                    >
                      {r.routeType} ({r.totalDistanceMeters}m • {Math.ceil(r.estimatedWalkingSeconds / 60)} min)
                    </button>
                  ))}
                </div>
                <span className="text-xs text-slate-400">To: {destLabel}</span>
              </div>

              {activeRoute && (
                <ol className="space-y-2">
                  {activeRoute.steps.map((s, idx) => (
                    <li
                      key={idx}
                      className="flex items-center justify-between rounded-xl bg-slate-950/60 px-3.5 py-2.5 text-xs"
                    >
                      <span>
                        <strong className="mr-2 font-mono text-blue-400">{idx + 1}.</strong>
                        {s.instruction}
                      </span>
                      <span className="font-mono text-slate-400">{s.distanceMeters}m</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
