import React, { useEffect, useState } from "react";
import { CheckCircle2, Download, Layers, Plus, Upload } from "lucide-react";
import { AURORA_PROVISIONAL_CENTER, CampusMapCanvas } from "../components/CampusMapCanvas";
import { apiRequest } from "../services/api";
import type { CampusBuilding, CampusEdge, CampusNode } from "../types";

export function AdminMapEditorPage() {
  const [buildings, setBuildings] = useState<CampusBuilding[]>([]);
  const [nodes, setNodes] = useState<CampusNode[]>([]);
  const [edges, setEdges] = useState<CampusEdge[]>([]);
  const [clickedCoords, setClickedCoords] = useState<[number, number]>(AURORA_PROVISIONAL_CENTER);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Building form
  const [bName, setBName] = useState("");
  const [bCategory, setBCategory] = useState("Academic");
  const [bVerified, setBVerified] = useState(true);

  // Node form
  const [nLabel, setNLabel] = useState("");
  const [nType, setNType] = useState("ENTRANCE");
  const [nAccessible, setNAccessible] = useState(true);

  // Edge form
  const [srcNode, setSrcNode] = useState("");
  const [dstNode, setDstNode] = useState("");
  const [pathType, setPathType] = useState("ACCESSIBLE_PATH");

  // GeoJSON Import
  const [geoJsonText, setGeoJsonText] = useState("");

  // Floorplan upload
  const [fpBuildingId, setFpBuildingId] = useState("");
  const [fpName, setFpName] = useState("Ground Floor");
  const [fpLevel, setFpLevel] = useState(0);
  const [fpFile, setFpFile] = useState<File | null>(null);

  const loadMapData = async () => {
    const [b, n, e] = await Promise.all([
      apiRequest<{ buildings: CampusBuilding[] }>("/campus/buildings?includeDemo=true"),
      apiRequest<{ nodes: CampusNode[] }>("/campus/nodes?includeDemo=true"),
      apiRequest<{ edges: CampusEdge[] }>("/campus/edges?includeDemo=true"),
    ]);
    setBuildings(b.buildings);
    setNodes(n.nodes);
    setEdges(e.edges);
    if (!srcNode && n.nodes[0]) setSrcNode(n.nodes[0].id);
    if (!dstNode && n.nodes[1]) setDstNode(n.nodes[1].id);
    if (!fpBuildingId && b.buildings[0]) setFpBuildingId(b.buildings[0].id);
  };

  useEffect(() => {
    void loadMapData();
  }, []);

  const addBuilding = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest("/admin/campus/buildings", {
      method: "POST",
      body: JSON.stringify({
        name: bName,
        category: bCategory,
        centerLat: clickedCoords[0],
        centerLng: clickedCoords[1],
        verified: bVerified,
      }),
    });
    setBName("");
    setNotice(`Building '${bName}' saved (${bVerified ? "verified" : "pending"}).`);
    await loadMapData();
  };

  const addNode = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest("/admin/campus/route-editor", {
      method: "POST",
      body: JSON.stringify({
        action: "ADD_NODE",
        label: nLabel,
        latitude: clickedCoords[0],
        longitude: clickedCoords[1],
        nodeType: nType,
        accessible: nAccessible,
        verified: true,
      }),
    });
    setNLabel("");
    setNotice(`Routing node '${nLabel}' added.`);
    await loadMapData();
  };

  const addEdge = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest("/admin/campus/route-editor", {
      method: "POST",
      body: JSON.stringify({
        action: "ADD_EDGE",
        sourceNodeId: srcNode,
        targetNodeId: dstNode,
        pathType,
        accessible: pathType !== "STAIRS",
        restricted: false,
        verified: true,
      }),
    });
    setNotice("Pedestrian edge connected and verified.");
    await loadMapData();
  };

  const toggleEdge = async (edge: CampusEdge, field: "restricted" | "temporarily_closed") => {
    await apiRequest("/admin/campus/route-editor", {
      method: "POST",
      body: JSON.stringify({
        action: "TOGGLE_EDGE",
        edgeId: edge.id,
        ...(field === "restricted"
          ? { restricted: !edge.restricted }
          : { temporarilyClosed: !edge.temporarily_closed }),
      }),
    });
    await loadMapData();
  };

  const verifyAllPending = async () => {
    await apiRequest("/admin/campus/verify", {
      method: "POST",
      body: JSON.stringify({ targetType: "all_pending" }),
    });
    setNotice("All pending surveyed campus buildings, places, nodes, and edges published as verified.");
    await loadMapData();
  };

  const exportGeoJson = async () => {
    const geo = await apiRequest<unknown>("/campus/geometry?includeDemo=true");
    const blob = new Blob([JSON.stringify(geo, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "aurora-bhongir-campus.geojson";
    a.click();
    URL.revokeObjectURL(url);
  };

  const importGeoJson = async () => {
    if (!geoJsonText.trim()) return;
    setError(null);
    try {
      const parsed = JSON.parse(geoJsonText);
      const res = await apiRequest<{ importedCount: number }>("/admin/campus/geometry", {
        method: "POST",
        body: JSON.stringify(parsed),
      });
      setNotice(`Imported ${res.importedCount} GeoJSON features as pending survey items.`);
      setGeoJsonText("");
      await loadMapData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid GeoJSON FeatureCollection.");
    }
  };

  const uploadFloorplan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fpBuildingId) return;
    const form = new FormData();
    form.append("buildingId", fpBuildingId);
    form.append("floorName", fpName);
    form.append("floorLevel", String(fpLevel));
    if (fpFile) form.append("floorplan", fpFile);
    await apiRequest("/admin/campus/floorplans", { method: "POST", body: form });
    setNotice(`Floor plan '${fpName}' saved as pending indoor survey data.`);
    setFpFile(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Campus Map &amp; Graph Editor</h1>
          <p className="text-sm text-slate-400">
            Digitize surveyed Aurora Bhongir buildings, entrances, walkways, floor plans, and GeoJSON layers.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={verifyAllPending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            <CheckCircle2 className="h-4 w-4" />
            Verify Pending Features
          </button>
          <button
            type="button"
            onClick={exportGeoJson}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white"
          >
            <Download className="h-4 w-4" />
            Export GeoJSON
          </button>
        </div>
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

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <CampusMapCanvas
            heightClass="h-[460px]"
            buildings={buildings}
            nodes={nodes}
            edges={edges}
            selectedPosition={clickedCoords}
            onMapClick={(lat, lng) => setClickedCoords([lat, lng])}
          />
          <p className="mt-2 font-mono text-xs text-slate-400">
            Active Cursor Pin: {clickedCoords[0].toFixed(6)}, {clickedCoords[1].toFixed(6)} (click map to place)
          </p>
        </div>

        <div className="space-y-4">
          {/* Add Building */}
          <form onSubmit={addBuilding} className="glass-card space-y-3 rounded-2xl p-4">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-blue-300">
              <Plus className="h-3.5 w-3.5" />
              Add Building at Pin
            </h2>
            <input
              required
              value={bName}
              onChange={(e) => setBName(e.target.value)}
              placeholder="Building Name"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
            />
            <div className="flex gap-2">
              <select
                value={bCategory}
                onChange={(e) => setBCategory(e.target.value)}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
              >
                <option>Academic</option>
                <option>Library</option>
                <option>Cafeteria</option>
                <option>Laboratory</option>
                <option>Hostel</option>
                <option>Admin</option>
              </select>
              <label className="flex items-center gap-1.5 text-xs text-slate-300">
                <input type="checkbox" checked={bVerified} onChange={(e) => setBVerified(e.target.checked)} />
                Verified
              </label>
            </div>
            <button type="submit" className="w-full rounded-lg bg-blue-600 py-1.5 text-xs font-semibold text-white">
              Save Building
            </button>
          </form>

          {/* Add Routing Node */}
          <form onSubmit={addNode} className="glass-card space-y-3 rounded-2xl p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-violet-300">Add Routing Node</h2>
            <input
              required
              value={nLabel}
              onChange={(e) => setNLabel(e.target.value)}
              placeholder="Node Label (e.g. Library Ramp)"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
            />
            <div className="flex gap-2">
              <select
                value={nType}
                onChange={(e) => setNType(e.target.value)}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
              >
                <option value="ENTRANCE">ENTRANCE</option>
                <option value="INTERSECTION">INTERSECTION</option>
                <option value="GATE">GATE</option>
                <option value="RAMP">RAMP</option>
                <option value="STAIRS">STAIRS</option>
                <option value="LIFT">LIFT</option>
                <option value="QR_CHECKPOINT">QR_CHECKPOINT</option>
              </select>
              <label className="flex items-center gap-1.5 text-xs text-slate-300">
                <input type="checkbox" checked={nAccessible} onChange={(e) => setNAccessible(e.target.checked)} />
                Accessible
              </label>
            </div>
            <button type="submit" className="w-full rounded-lg bg-violet-600 py-1.5 text-xs font-semibold text-white">
              Add Node
            </button>
          </form>

          {/* Connect Edge */}
          <form onSubmit={addEdge} className="glass-card space-y-2.5 rounded-2xl p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">Connect Walking Edge</h2>
            <select
              value={srcNode}
              onChange={(e) => setSrcNode(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
            >
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  From: {n.label || n.id.slice(0, 6)}
                </option>
              ))}
            </select>
            <select
              value={dstNode}
              onChange={(e) => setDstNode(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
            >
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  To: {n.label || n.id.slice(0, 6)}
                </option>
              ))}
            </select>
            <select
              value={pathType}
              onChange={(e) => setPathType(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
            >
              <option value="ACCESSIBLE_PATH">ACCESSIBLE_PATH</option>
              <option value="WALKWAY">WALKWAY</option>
              <option value="RAMP">RAMP</option>
              <option value="STAIRS">STAIRS</option>
              <option value="LIFT">LIFT</option>
            </select>
            <button type="submit" className="w-full rounded-lg bg-emerald-600 py-1.5 text-xs font-semibold text-white">
              Connect Path
            </button>
          </form>
        </div>
      </div>

      {/* Edge Restrictions, Floorplan Upload & GeoJSON Import */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="glass-card rounded-2xl p-5">
          <h3 className="mb-3 text-sm font-semibold text-white">Path Closures &amp; Restrictions</h3>
          <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
            {edges.map((e) => (
              <div key={e.id} className="flex items-center justify-between rounded-lg bg-slate-950/60 p-2">
                <span>
                  {e.path_type} ({Math.round(e.distance_meters)}m)
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => toggleEdge(e, "temporarily_closed")}
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                      e.temporarily_closed ? "bg-rose-600 text-white" : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {e.temporarily_closed ? "Closed" : "Open"}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleEdge(e, "restricted")}
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                      e.restricted ? "bg-amber-600 text-white" : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {e.restricted ? "Restricted" : "Public"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={uploadFloorplan} className="glass-card space-y-3 rounded-2xl p-5">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
            <Layers className="h-4 w-4 text-cyan-400" />
            Upload Indoor Floor Plan
          </h3>
          <select
            value={fpBuildingId}
            onChange={(e) => setFpBuildingId(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
          >
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={fpName}
              onChange={(e) => setFpName(e.target.value)}
              placeholder="Floor Name"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            />
            <input
              type="number"
              value={fpLevel}
              onChange={(e) => setFpLevel(Number(e.target.value))}
              placeholder="Level"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            />
          </div>
          <input
            type="file"
            accept="image/*"
            onChange={(e) => setFpFile(e.target.files?.[0] || null)}
            className="w-full text-xs text-slate-400"
          />
          <button type="submit" className="w-full rounded-lg bg-cyan-600 py-1.5 text-xs font-semibold text-white">
            Save Floor Plan
          </button>
        </form>

        <div className="glass-card space-y-3 rounded-2xl p-5">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
            <Upload className="h-4 w-4 text-violet-400" />
            Import GeoJSON FeatureCollection
          </h3>
          <textarea
            rows={5}
            value={geoJsonText}
            onChange={(e) => setGeoJsonText(e.target.value)}
            placeholder='{"type":"FeatureCollection","features":[...]}'
            className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-[11px] text-slate-200"
          />
          <button
            type="button"
            onClick={importGeoJson}
            className="w-full rounded-lg bg-violet-600 py-1.5 text-xs font-semibold text-white"
          >
            Import GeoJSON as Pending
          </button>
        </div>
      </div>
    </div>
  );
}
