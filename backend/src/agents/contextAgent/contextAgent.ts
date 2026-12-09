export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function formatKolkataTime(isoTimestamp: string): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(isoTimestamp));
  } catch {
    return isoTimestamp;
  }
}

export function runContextAgent(params: {
  lostLat: number;
  lostLng: number;
  lostAreaLabel?: string | null;
  lostPlaceId?: string | null;
  lostTimestamp: string;
  foundLat: number;
  foundLng: number;
  foundAreaLabel?: string | null;
  foundPlaceId?: string | null;
  foundTimestamp: string;
}): {
  location: {
    available: boolean;
    score: number;
    distanceMeters: number;
    positives: string[];
    conflicts: string[];
    details: string;
  };
  time: {
    available: boolean;
    score: number;
    deltaMinutes: number;
    positives: string[];
    conflicts: string[];
    details: string;
  };
} {
  const positivesLoc: string[] = [];
  const conflictsLoc: string[] = [];

  const distanceMeters = haversineDistanceMeters(
    params.lostLat,
    params.lostLng,
    params.foundLat,
    params.foundLng
  );

  // Campus proximity curve: <=30m: 98, <=100m: 85-95, <=300m: 60-85, <=800m: 30-60, >800m: 10-30
  let locationScore = 15;
  if (distanceMeters <= 30) locationScore = 98;
  else if (distanceMeters <= 100) locationScore = Math.round(98 - ((distanceMeters - 30) / 70) * 13);
  else if (distanceMeters <= 300) locationScore = Math.round(85 - ((distanceMeters - 100) / 200) * 25);
  else if (distanceMeters <= 800) locationScore = Math.round(60 - ((distanceMeters - 300) / 500) * 30);
  else if (distanceMeters <= 2000) locationScore = Math.round(30 - ((distanceMeters - 800) / 1200) * 20);
  else locationScore = 5;

  if (params.lostPlaceId && params.foundPlaceId && params.lostPlaceId === params.foundPlaceId) {
    locationScore = Math.min(100, locationScore + 8);
    positivesLoc.push(`Same campus place (${params.lostAreaLabel ?? "matched facility"})`);
  } else if (distanceMeters <= 250) {
    positivesLoc.push(`Locations are ${distanceMeters}m apart on campus`);
  } else if (distanceMeters > 1000) {
    conflictsLoc.push(`Locations are ${distanceMeters}m apart`);
  }

  // Timestamp compatibility (Asia/Kolkata aware ISO comparison)
  const lostMs = new Date(params.lostTimestamp).getTime();
  const foundMs = new Date(params.foundTimestamp).getTime();
  const deltaMinutes = Math.round((foundMs - lostMs) / 60000);

  const positivesTime: string[] = [];
  const conflictsTime: string[] = [];
  let timeScore = 50;

  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) {
    return {
      location: {
        available: true,
        score: locationScore,
        distanceMeters,
        positives: positivesLoc,
        conflicts: conflictsLoc,
        details: `${distanceMeters}m between reported locations (${params.lostAreaLabel ?? "Lost site"} -> ${params.foundAreaLabel ?? "Found site"}).`,
      },
      time: {
        available: false,
        score: 0,
        deltaMinutes: 0,
        positives: [],
        conflicts: ["Invalid timestamp on one or both reports"],
        details: "Timestamp unavailable for comparison.",
      },
    };
  }

  if (deltaMinutes < -120) {
    // Found significantly BEFORE lost -> strong contradiction
    timeScore = 8;
    conflictsTime.push(
      `Found time (${formatKolkataTime(params.foundTimestamp)}) precedes lost time (${formatKolkataTime(params.lostTimestamp)}) by ${Math.abs(deltaMinutes)} mins`
    );
  } else if (deltaMinutes < 0) {
    // Minor reporting clock/estimate tolerance within 2 hours
    timeScore = 72;
    positivesTime.push(`Reported within ${Math.abs(deltaMinutes)} mins tolerance window`);
  } else if (deltaMinutes <= 120) {
    timeScore = 96;
    positivesTime.push(`Found ${deltaMinutes} mins after reported loss`);
  } else if (deltaMinutes <= 720) {
    timeScore = 82;
    positivesTime.push(`Found ${Math.round(deltaMinutes / 60)} hrs after reported loss`);
  } else if (deltaMinutes <= 2880) {
    timeScore = 64;
    positivesTime.push(`Found ${Math.round(deltaMinutes / 60)} hrs after loss`);
  } else if (deltaMinutes <= 10080) {
    timeScore = 40;
  } else {
    timeScore = 20;
    conflictsTime.push(`Long gap of ${Math.round(deltaMinutes / 1440)} days between reports`);
  }

  return {
    location: {
      available: true,
      score: Math.max(0, Math.min(100, locationScore)),
      distanceMeters,
      positives: positivesLoc,
      conflicts: conflictsLoc,
      details: `${distanceMeters}m between reported locations (${params.lostAreaLabel ?? "Lost site"} -> ${params.foundAreaLabel ?? "Found site"}).`,
    },
    time: {
      available: true,
      score: Math.max(0, Math.min(100, timeScore)),
      deltaMinutes,
      positives: positivesTime,
      conflicts: conflictsTime,
      details: `Found timestamp vs lost timestamp delta: ${deltaMinutes} mins (IST).`,
    },
  };
}
