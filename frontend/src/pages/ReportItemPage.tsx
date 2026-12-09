import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LocateFixed,
  Lock,
  MapPin,
  Sparkles,
} from "lucide-react";
import { AURORA_PROVISIONAL_CENTER, CampusMapCanvas } from "../components/CampusMapCanvas";
import { apiRequest, resolveMediaUrl } from "../services/api";
import type { CampusBuilding, CampusPlace, ItemReport } from "../types";

const CATEGORIES = [
  "Wallet / Purse",
  "Electronics",
  "ID / Cards",
  "Keys",
  "Bag / Backpack",
  "Books / Notes",
  "Bottle / Flask",
  "Glasses / Watch",
  "Other",
];

function defaultKolkataLocalInput(): string {
  const now = new Date();
  const offsetMs = 330 * 60 * 1000;
  return new Date(now.getTime() + offsetMs).toISOString().slice(0, 16);
}

export function ReportItemPage({ mode }: { mode: "LOST" | "FOUND" }) {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);

  // Step 1: Item details & image
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [description, setDescription] = useState("");
  const [brand, setBrand] = useState("");
  const [primaryColour, setPrimaryColour] = useState("Black");
  const [secondaryColour, setSecondaryColour] = useState("");
  const [distinctiveMarks, setDistinctiveMarks] = useState("");
  const [additionalDetails, setAdditionalDetails] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  // Step 2: Time & Campus Map location
  const [eventLocalTime, setEventLocalTime] = useState(defaultKolkataLocalInput);
  const [places, setPlaces] = useState<CampusPlace[]>([]);
  const [buildings, setBuildings] = useState<CampusBuilding[]>([]);
  const [selectedPlaceId, setSelectedPlaceId] = useState("");
  const [areaLabel, setAreaLabel] = useState("Central Library (Demo)");
  const [coords, setCoords] = useState<[number, number]>(AURORA_PROVISIONAL_CENTER);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  const snapToLiveGps = () => {
    if (!("geolocation" in navigator)) {
      setGpsStatus("Geolocation unavailable in this browser.");
      return;
    }
    setGpsStatus("Fetching live GPS...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords([
          Number(pos.coords.latitude.toFixed(6)),
          Number(pos.coords.longitude.toFixed(6)),
        ]);
        setAreaLabel("Live GPS Location");
        setSelectedPlaceId("");
        setGpsStatus(`Locked (±${Math.round(pos.coords.accuracy)}m)`);
      },
      (err) => setGpsStatus(`GPS failed: ${err.message}`),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // Step 3: Private Verification (LOST) / Availability (FOUND)
  const [privateQuestion, setPrivateQuestion] = useState("");
  const [privateAnswer, setPrivateAnswer] = useState("");
  const [itemAvailable, setItemAvailable] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<{
    report: ItemReport;
    investigation: { aiStatus: string; matchesFound: number; error?: string };
  } | null>(null);

  useEffect(() => {
    Promise.all([
      apiRequest<{ places: CampusPlace[] }>("/campus/places"),
      apiRequest<{ buildings: CampusBuilding[] }>("/campus/buildings"),
    ])
      .then(([pRes, bRes]) => {
        setPlaces(pRes.places);
        setBuildings(bRes.buildings);
        if (pRes.places[0]) {
          setSelectedPlaceId(pRes.places[0].id);
          setAreaLabel(pRes.places[0].name);
          setCoords([pRes.places[0].latitude, pRes.places[0].longitude]);
        }
      })
      .catch(() => {});
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setImageFile(file);
    if (file) {
      setImagePreview(URL.createObjectURL(file));
    } else {
      setImagePreview(null);
    }
  };

  const handlePlaceSelect = (placeId: string) => {
    setSelectedPlaceId(placeId);
    const p = places.find((item) => item.id === placeId);
    if (p) {
      setAreaLabel(p.name);
      setCoords([p.latitude, p.longitude]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      setStep((s) => s + 1);
      return;
    }
    setError(null);
    setSubmitting(true);

    try {
      const form = new FormData();
      form.append("reportType", mode);
      form.append("title", title);
      form.append("category", category);
      form.append("description", description);
      if (brand) form.append("brand", brand);
      form.append("primaryColour", primaryColour);
      if (secondaryColour) form.append("secondaryColour", secondaryColour);
      if (distinctiveMarks) form.append("distinctiveMarks", distinctiveMarks);
      if (additionalDetails) form.append("additionalDetails", additionalDetails);
      if (selectedPlaceId) form.append("campusPlaceId", selectedPlaceId);
      form.append("areaLabel", areaLabel);
      form.append("latitude", String(coords[0]));
      form.append("longitude", String(coords[1]));
      // Convert IST local input to ISO timestamp with +05:30 offset
      form.append("eventTimestamp", new Date(`${eventLocalTime}:00+05:30`).toISOString());
      form.append("itemAvailable", String(itemAvailable));

      if (mode === "LOST") {
        form.append("privateQuestion", privateQuestion);
        form.append("privateAnswer", privateAnswer);
      }
      if (imageFile) {
        form.append("image", imageFile);
      }

      const res = await apiRequest<{
        report: ItemReport;
        investigation: { aiStatus: string; matchesFound: number; error?: string };
      }>("/reports", {
        method: "POST",
        body: form,
      });

      setSubmittedResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit report.");
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedResult) {
    const { report, investigation } = submittedResult;
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="glass-card rounded-2xl p-6 sm:p-8">
          <div className="flex items-center gap-3 text-emerald-400">
            <CheckCircle2 className="h-7 w-7" />
            <div>
              <h1 className="text-xl font-bold text-white">
                {mode === "LOST" ? "Lost" : "Found"} Report Submitted &amp; Investigated
              </h1>
              <p className="text-xs text-slate-400">
                Autonomous 6-agent investigation pipeline completed.
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <p className="text-xs text-slate-400">AI Analysis Status</p>
              <p className="mt-1 font-mono text-sm font-bold text-blue-300">{investigation.aiStatus}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <p className="text-xs text-slate-400">Candidate Matches Found</p>
              <p className="mt-1 text-xl font-bold text-emerald-300">{investigation.matchesFound}</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <p className="text-xs text-slate-400">Report Status</p>
              <p className="mt-1 font-mono text-sm font-bold text-white">{report.status}</p>
            </div>
          </div>

          {investigation.error && (
            <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-950/40 p-3 text-xs text-amber-200">
              {investigation.error}
            </div>
          )}

          {report.imagePath && (
            <div className="mt-5 overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70">
              <img
                src={resolveMediaUrl(report.imagePath)}
                alt={report.title}
                className="max-h-64 w-full object-contain"
              />
            </div>
          )}

          {report.aiAnalysis && (
            <div className="mt-6 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-violet-300">
                  <Sparkles className="h-4 w-4" />
                  Vision Agent Extracted Attributes ({report.aiAnalysis.analysis_source})
                </span>
              </div>
              <pre className="overflow-x-auto font-mono text-xs text-slate-300">
                {JSON.stringify(report.aiAnalysis, null, 2)}
              </pre>
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => navigate("/matches")}
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
            >
              View AI Matches
            </button>
            <button
              type="button"
              onClick={() => navigate("/my-reports")}
              className="rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800"
            >
              Manage in My Reports
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">
            {mode === "LOST" ? "Report a Lost Belonging" : "Report a Found Item"}
          </h1>
          <p className="text-sm text-slate-400">
            {mode === "LOST"
              ? "Provide details, map location, and a private ownership check. FINDR agents investigate immediately."
              : "Help return an item safely. Sensitive personal details on IDs or cards are never shown publicly."}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-medium">
          {[1, 2, 3].map((s) => (
            <span
              key={s}
              className={`rounded-full px-3 py-1 ${
                step === s
                  ? "bg-blue-600 text-white"
                  : step > s
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-slate-800 text-slate-400"
              }`}
            >
              Step {s}/3
            </span>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/40 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="glass-card rounded-2xl p-6 sm:p-8">
        {step === 1 && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Item Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={mode === "LOST" ? "e.g. Black Sony Wireless Headphones" : "e.g. Dark Headset"}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Category *</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Detailed Description / Observations *
              </label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe shape, distinctive features, scratches, stickers, or where/how it was seen..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Primary Colour *</label>
                <input
                  type="text"
                  required
                  value={primaryColour}
                  onChange={(e) => setPrimaryColour(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Secondary Colour</label>
                <input
                  type="text"
                  value={secondaryColour}
                  onChange={(e) => setSecondaryColour(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Brand (if known)</label>
                <input
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Distinctive Marks / Identifying Clues
              </label>
              <input
                type="text"
                value={distinctiveMarks}
                onChange={(e) => setDistinctiveMarks(e.target.value)}
                placeholder="e.g. Small scratch on right side, blue keychain tag"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Upload Item Photo (EXIF GPS stripped automatically, max 8MB)
              </label>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 px-4 py-3 text-xs font-medium text-slate-300 hover:border-blue-500">
                  <Camera className="h-4 w-4 text-blue-400" />
                  <span>{imageFile ? imageFile.name : "Choose JPEG / PNG / WEBP"}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
                {imagePreview && (
                  <img
                    src={imagePreview}
                    alt="Item preview"
                    className="h-20 w-28 rounded-xl border border-slate-700 object-cover"
                  />
                )}
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Approximate Date &amp; Time (IST — Asia/Kolkata) *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={eventLocalTime}
                  onChange={(e) => setEventLocalTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Campus Building / Area
                </label>
                <select
                  value={selectedPlaceId}
                  onChange={(e) => handlePlaceSelect(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white"
                >
                  {places.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.verification_status === "verified" ? "Verified" : "Demo"})
                    </option>
                  ))}
                  <option value="">Custom Map Pin</option>
                </select>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <MapPin className="h-3.5 w-3.5 text-rose-400" />
                  Click anywhere on the Aurora Bhuvanagiri map to refine approximate coordinates:
                  <span className="font-mono text-slate-400">
                    ({coords[0].toFixed(5)}, {coords[1].toFixed(5)})
                  </span>
                </label>
                <button
                  type="button"
                  onClick={snapToLiveGps}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-500/40 bg-blue-600/15 px-2.5 py-1 text-[11px] font-semibold text-blue-300 hover:bg-blue-600/25"
                >
                  <LocateFixed className="h-3.5 w-3.5" />
                  {gpsStatus || "Use My Real-Time GPS"}
                </button>
              </div>
              <CampusMapCanvas
                heightClass="h-[340px]"
                center={coords}
                buildings={buildings}
                selectedPosition={coords}
                onMapClick={(lat, lng) => setCoords([lat, lng])}
              />
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            {mode === "LOST" ? (
              <>
                <div className="rounded-xl border border-blue-500/25 bg-blue-950/30 p-4 text-xs text-blue-200">
                  <div className="flex items-center gap-2 font-semibold text-white">
                    <Lock className="h-4 w-4 text-blue-400" />
                    Private Ownership Verification Secret
                  </div>
                  <p className="mt-1 text-slate-300">
                    Your answer is salted and scrypt-hashed on the server. It is NEVER shown publicly,
                    never exposed to finders, and never sent to Gemini AI.
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Private Verification Question *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    value={privateQuestion}
                    onChange={(e) => setPrivateQuestion(e.target.value)}
                    placeholder="e.g. What sticker or card is inside the wallet/laptop?"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Private Answer *
                  </label>
                  <input
                    type="text"
                    required
                    value={privateAnswer}
                    onChange={(e) => setPrivateAnswer(e.target.value)}
                    placeholder="Exact short answer (case-insensitive)"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
              </>
            ) : (
              <div className="space-y-4">
                <label className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-200">
                  <input
                    type="checkbox"
                    checked={itemAvailable}
                    onChange={(e) => setItemAvailable(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-blue-600"
                  />
                  <span>I still hold this item / it remains available for campus handover</span>
                </label>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Additional Notes (Optional — avoid entering sensitive ID numbers)
                  </label>
                  <textarea
                    rows={3}
                    value={additionalDetails}
                    onChange={(e) => setAdditionalDetails(e.target.value)}
                    placeholder="Any safe handover notes, e.g. deposited at library desk or holding personally."
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        <div className="mt-8 flex items-center justify-between border-t border-slate-800/80 pt-5">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-300 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
              Back
            </button>
          ) : (
            <div />
          )}

          {step < 3 ? (
            <button
              key="next-step-btn"
              type="button"
              onClick={(e) => {
                e.preventDefault();
                setStep((s) => s + 1);
              }}
              disabled={step === 1 && (!title.trim() || description.trim().length < 6)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
            >
              Continue
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              key="submit-report-btn"
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {submitting ? "Running 6-Agent Investigation..." : `Submit ${mode === "LOST" ? "Lost" : "Found"} Report`}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
