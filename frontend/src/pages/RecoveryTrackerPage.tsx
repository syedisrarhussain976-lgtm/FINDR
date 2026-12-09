import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, MapPin, Navigation, PackageCheck } from "lucide-react";
import { StatusBadge } from "../components/Badges";
import { AURORA_PROVISIONAL_CENTER, CampusMapCanvas } from "../components/CampusMapCanvas";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../services/api";
import type { CampusPlace, MatchRecord } from "../types";

interface HandoverRow {
  id: string;
  match_id: string;
  owner_id: string;
  finder_id: string;
  proposed_place_name: string | null;
  proposed_lat: number | null;
  proposed_lng: number | null;
  proposed_time: string | null;
  finder_confirmed_available: number;
  owner_confirmed_handover: number;
  finder_confirmed_handover: number;
  status: string;
  lost_title: string;
  found_title: string;
  owner_name: string;
  finder_name: string;
}

export function RecoveryTrackerPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [verifiedMatches, setVerifiedMatches] = useState<MatchRecord[]>([]);
  const [handovers, setHandovers] = useState<HandoverRow[]>([]);
  const [places, setPlaces] = useState<CampusPlace[]>([]);

  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [placeId, setPlaceId] = useState("");
  const [placeName, setPlaceName] = useState("Central Library (Demo)");
  const [coords, setCoords] = useState<[number, number]>(AURORA_PROVISIONAL_CENTER);
  const [proposedTime, setProposedTime] = useState(() =>
    new Date(Date.now() + 3600000 + 330 * 60000).toISOString().slice(0, 16)
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    const [mRes, hRes, pRes] = await Promise.all([
      apiRequest<{ matches: MatchRecord[] }>("/matches"),
      apiRequest<{ handovers: HandoverRow[] }>("/handovers"),
      apiRequest<{ places: CampusPlace[] }>("/campus/places"),
    ]);
    const ready = mRes.matches.filter((m) =>
      ["VERIFIED", "HANDOVER_PROPOSED", "HANDOVER_CONFIRMED"].includes(m.matchStatus)
    );
    setVerifiedMatches(ready);
    setSelectedMatchId((prev) => (ready.some((m) => m.id === prev) ? prev : ready[0]?.id || ""));
    setHandovers(hRes.handovers);
    setPlaces(pRes.places);
    if (pRes.places[0]) {
      setPlaceId(pRes.places[0].id);
      setPlaceName(pRes.places[0].name);
      setCoords([pRes.places[0].latitude, pRes.places[0].longitude]);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handlePropose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMatchId) return;
    setError(null);
    try {
      await apiRequest(`/matches/${selectedMatchId}/handover`, {
        method: "POST",
        body: JSON.stringify({
          proposedPlaceId: placeId || null,
          proposedPlaceName: placeName,
          proposedLat: coords[0],
          proposedLng: coords[1],
          proposedTime: new Date(`${proposedTime}:00+05:30`).toISOString(),
        }),
      });
      setNotice("Campus handover point proposed and participant notified.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not propose handover.");
    }
  };

  const handleAction = async (
    handoverId: string,
    action: "CONFIRM_AVAILABILITY" | "ACCEPT_SCHEDULE" | "CONFIRM_HANDOVER"
  ) => {
    setError(null);
    try {
      await apiRequest(`/handover/${handoverId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ action }),
      });
      setNotice(`Recovery workflow updated (${action.replace(/_/g, " ")}).`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update handover status.");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Recovery Tracker &amp; Handover Coordination</h1>
        <p className="text-sm text-slate-400">
          Coordinate safe campus handover spots, confirm item availability, navigate on map, and complete recovery.
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/35 px-4 py-2.5 text-xs text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Propose / Update Handover Point */}
      {verifiedMatches.length > 0 && (
        <form onSubmit={handlePropose} className="glass-card grid gap-6 rounded-2xl p-6 lg:grid-cols-2">
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-white">Propose Safe Campus Handover Spot</h2>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Verified Match</label>
              <select
                value={selectedMatchId}
                onChange={(e) => setSelectedMatchId(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {verifiedMatches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.lostItem.title} ↔ {m.foundItem.title} ({m.matchStatus})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-300">Designated Campus Spot</label>
              <select
                value={placeId}
                onChange={(e) => {
                  setPlaceId(e.target.value);
                  const found = places.find((p) => p.id === e.target.value);
                  if (found) {
                    setPlaceName(found.name);
                    setCoords([found.latitude, found.longitude]);
                  }
                }}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {places.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-300">Meeting Time (IST)</label>
              <input
                type="datetime-local"
                value={proposedTime}
                onChange={(e) => setProposedTime(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
            >
              Propose Handover Location
            </button>
          </div>

          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs text-slate-400">
              <MapPin className="h-3.5 w-3.5 text-rose-400" />
              Click map to adjust handover pin ({coords[0].toFixed(5)}, {coords[1].toFixed(5)})
            </p>
            <CampusMapCanvas
              heightClass="h-[260px]"
              center={coords}
              selectedPosition={coords}
              onMapClick={(lat, lng) => setCoords([lat, lng])}
            />
          </div>
        </form>
      )}

      {/* Active & Completed Handovers */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-white">Active &amp; Completed Recoveries</h2>
        {handovers.length === 0 ? (
          <div className="glass-card rounded-2xl p-8 text-center text-sm text-slate-400">
            No handover workflows active yet. Complete ownership verification on a match to begin recovery.
          </div>
        ) : (
          handovers.map((h) => {
            const isFinder = user?.id === h.finder_id;
            const isOwner = user?.id === h.owner_id;
            return (
              <div key={h.id} className="glass-card rounded-2xl p-5">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <PackageCheck className="h-4 w-4 text-emerald-400" />
                      <StatusBadge status={h.status} />
                    </div>
                    <h3 className="mt-2 text-base font-bold text-white">
                      {h.lost_title} ↔ {h.found_title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-400">
                      Location: {h.proposed_place_name || "TBD"} • Owner: {h.owner_name} • Finder: {h.finder_name}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-400">
                      <span>Finder Available: {h.finder_confirmed_available ? "Yes" : "Pending"}</span>
                      <span>Owner Confirmed: {h.owner_confirmed_handover ? "Yes" : "Pending"}</span>
                      <span>Finder Confirmed: {h.finder_confirmed_handover ? "Yes" : "Pending"}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {h.proposed_lat && h.proposed_lng && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate("/campus-map", {
                            state: {
                              destLat: h.proposed_lat,
                              destLng: h.proposed_lng,
                              destLabel: h.proposed_place_name || "Handover Location",
                            },
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/40 bg-blue-600/15 px-3 py-2 text-xs font-semibold text-blue-300 hover:bg-blue-600/25"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        Navigate Here
                      </button>
                    )}

                    {isFinder && !h.finder_confirmed_available && h.status !== "COMPLETED" && (
                      <button
                        type="button"
                        onClick={() => handleAction(h.id, "CONFIRM_AVAILABILITY")}
                        className="rounded-xl bg-violet-600 px-3 py-2 text-xs font-semibold text-white"
                      >
                        Confirm Available
                      </button>
                    )}

                    {h.status === "LOCATION_PROPOSED" && (
                      <button
                        type="button"
                        onClick={() => handleAction(h.id, "ACCEPT_SCHEDULE")}
                        className="rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white"
                      >
                        Confirm Schedule
                      </button>
                    )}

                    {h.status !== "COMPLETED" &&
                      ((isOwner && !h.owner_confirmed_handover) || (isFinder && !h.finder_confirmed_handover)) && (
                        <button
                          type="button"
                          onClick={() => handleAction(h.id, "CONFIRM_HANDOVER")}
                          className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Confirm Handover Completed
                        </button>
                      )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
