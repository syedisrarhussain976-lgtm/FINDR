import { getDb } from "../db/database.js";
import { haversineDistanceMeters } from "../agents/contextAgent/contextAgent.js";

export interface CampusNode {
  id: string;
  label: string | null;
  latitude: number;
  longitude: number;
  node_type: string;
  building_id: string | null;
  floor_id: string | null;
  accessible: number;
  data_source: string;
  verification_status: "verified" | "pending" | "demonstration_only";
  verified: number;
}

export interface CampusEdge {
  id: string;
  source_node_id: string;
  target_node_id: string;
  distance_meters: number;
  path_type: string;
  accessible: number;
  restricted: number;
  temporarily_closed: number;
  bidirectional: number;
  data_source: string;
  verification_status: "verified" | "pending" | "demonstration_only";
  verified: number;
}

export interface RouteStep {
  instruction: string;
  fromLabel: string;
  toLabel: string;
  distanceMeters: number;
  pathType: string;
  accessible: boolean;
  bearingDegrees: number;
}

export interface ComputedRoute {
  routeType: "SHORTEST" | "ACCESSIBLE" | "ALTERNATIVE";
  dataMode: "verified_campus" | "demonstration_only";
  totalDistanceMeters: number;
  estimatedWalkingSeconds: number;
  nodeIds: string[];
  coordinates: [number, number][];
  steps: RouteStep[];
}

function computeBearingDegrees(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLon = toRad(lng2 - lng1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  return Math.round((toDeg(Math.atan2(y, x)) + 360) % 360);
}

function compassDirection(bearing: number): string {
  const dirs = ["North", "Northeast", "East", "Southeast", "South", "Southwest", "West", "Northwest"];
  return dirs[Math.round(bearing / 45) % 8];
}

function turnInstruction(prevBearing: number | null, nextBearing: number, pathType: string, toLabel: string): string {
  const compass = compassDirection(nextBearing);
  const pathHint =
    pathType === "RAMP"
      ? "via accessible ramp"
      : pathType === "STAIRS"
        ? "via stairs"
        : pathType === "LIFT"
          ? "via lift"
          : pathType === "ACCESSIBLE_PATH"
            ? "along accessible walkway"
            : "along pedestrian path";

  if (prevBearing === null) {
    return `Head ${compass} ${pathHint} toward ${toLabel}`;
  }
  const diff = ((nextBearing - prevBearing + 540) % 360) - 180;
  if (Math.abs(diff) < 25) return `Continue straight ${pathHint} toward ${toLabel}`;
  if (diff >= 25 && diff < 120) return `Turn right ${pathHint} toward ${toLabel}`;
  if (diff <= -25 && diff > -120) return `Turn left ${pathHint} toward ${toLabel}`;
  return `Turn around and head ${compass} ${pathHint} toward ${toLabel}`;
}

/**
 * Finds nearest graph node to a coordinate
 */
export function findNearestNode(nodes: CampusNode[], lat: number, lng: number): CampusNode | null {
  let best: CampusNode | null = null;
  let bestDist = Infinity;
  for (const n of nodes) {
    const d = haversineDistanceMeters(lat, lng, n.latitude, n.longitude);
    if (d < bestDist) {
      bestDist = d;
      best = n;
    }
  }
  return best;
}

/**
 * A* routing over campus graph with strict restricted/closed/accessibility filtering
 */
function runAStar(params: {
  nodes: CampusNode[];
  edges: CampusEdge[];
  startNodeId: string;
  goalNodeId: string;
  accessibleOnly: boolean;
  penalizedEdgeIds?: Set<string>;
}): { nodePath: CampusNode[]; edgesUsed: CampusEdge[]; totalDistance: number } | null {
  const nodeMap = new Map(params.nodes.map((n) => [n.id, n]));
  const startNode = nodeMap.get(params.startNodeId);
  const goalNode = nodeMap.get(params.goalNodeId);
  if (!startNode || !goalNode) return null;

  if (startNode.id === goalNode.id) {
    return { nodePath: [startNode], edgesUsed: [], totalDistance: 0 };
  }

  // Build adjacency list obeying restrictions, closures, accessibility, and directionality
  const adj = new Map<string, Array<{ to: string; edge: CampusEdge; cost: number }>>();
  for (const edge of params.edges) {
    if (edge.restricted || edge.temporarily_closed) continue;
    if (params.accessibleOnly && (!edge.accessible || edge.path_type === "STAIRS")) continue;

    const src = nodeMap.get(edge.source_node_id);
    const dst = nodeMap.get(edge.target_node_id);
    if (!src || !dst) continue;
    if (params.accessibleOnly && (!src.accessible || !dst.accessible)) continue;

    const penalty = params.penalizedEdgeIds?.has(edge.id) ? 3.5 : 1.0;
    const cost = edge.distance_meters * penalty;

    if (!adj.has(edge.source_node_id)) adj.set(edge.source_node_id, []);
    adj.get(edge.source_node_id)!.push({ to: edge.target_node_id, edge, cost });

    if (edge.bidirectional) {
      if (!adj.has(edge.target_node_id)) adj.set(edge.target_node_id, []);
      adj.get(edge.target_node_id)!.push({ to: edge.source_node_id, edge, cost });
    }
  }

  const gScore = new Map<string, number>([[startNode.id, 0]]);
  const fScore = new Map<string, number>([
    [startNode.id, haversineDistanceMeters(startNode.latitude, startNode.longitude, goalNode.latitude, goalNode.longitude)],
  ]);
  const cameFrom = new Map<string, { prevNodeId: string; edge: CampusEdge }>();
  const openSet = new Set<string>([startNode.id]);
  const closedSet = new Set<string>();

  while (openSet.size > 0) {
    let currentId: string | null = null;
    let lowestF = Infinity;
    for (const id of openSet) {
      const f = fScore.get(id) ?? Infinity;
      if (f < lowestF) {
        lowestF = f;
        currentId = id;
      }
    }

    if (!currentId) break;
    if (currentId === goalNode.id) {
      const nodePath: CampusNode[] = [goalNode];
      const edgesUsed: CampusEdge[] = [];
      let cursor = goalNode.id;
      let totalDistance = 0;

      while (cameFrom.has(cursor)) {
        const step = cameFrom.get(cursor)!;
        edgesUsed.unshift(step.edge);
        totalDistance += step.edge.distance_meters;
        nodePath.unshift(nodeMap.get(step.prevNodeId)!);
        cursor = step.prevNodeId;
      }
      return { nodePath, edgesUsed, totalDistance: Math.round(totalDistance) };
    }

    openSet.delete(currentId);
    closedSet.add(currentId);

    const neighbors = adj.get(currentId) ?? [];
    for (const { to, edge, cost } of neighbors) {
      if (closedSet.has(to)) continue;
      const tentativeG = (gScore.get(currentId) ?? Infinity) + cost;
      if (tentativeG < (gScore.get(to) ?? Infinity)) {
        cameFrom.set(to, { prevNodeId: currentId, edge });
        gScore.set(to, tentativeG);
        const toNode = nodeMap.get(to)!;
        const h = haversineDistanceMeters(toNode.latitude, toNode.longitude, goalNode.latitude, goalNode.longitude);
        fScore.set(to, tentativeG + h);
        openSet.add(to);
      }
    }
  }

  return null;
}

function buildRouteDetails(
  routeType: ComputedRoute["routeType"],
  dataMode: ComputedRoute["dataMode"],
  pathResult: { nodePath: CampusNode[]; edgesUsed: CampusEdge[]; totalDistance: number },
  walkingSpeedMps: number
): ComputedRoute {
  const steps: RouteStep[] = [];
  let prevBearing: number | null = null;

  for (let i = 0; i < pathResult.edgesUsed.length; i++) {
    const fromNode = pathResult.nodePath[i];
    const toNode = pathResult.nodePath[i + 1];
    const edge = pathResult.edgesUsed[i];
    const bearing = computeBearingDegrees(fromNode.latitude, fromNode.longitude, toNode.latitude, toNode.longitude);
    const fromLabel = fromNode.label || `${fromNode.node_type} node`;
    const toLabel = toNode.label || `${toNode.node_type} node`;

    steps.push({
      instruction: turnInstruction(prevBearing, bearing, edge.path_type, toLabel),
      fromLabel,
      toLabel,
      distanceMeters: Math.round(edge.distance_meters),
      pathType: edge.path_type,
      accessible: Boolean(edge.accessible),
      bearingDegrees: bearing,
    });
    prevBearing = bearing;
  }

  return {
    routeType,
    dataMode,
    totalDistanceMeters: pathResult.totalDistance,
    estimatedWalkingSeconds: Math.max(10, Math.round(pathResult.totalDistance / walkingSpeedMps)),
    nodeIds: pathResult.nodePath.map((n) => n.id),
    coordinates: pathResult.nodePath.map((n) => [n.latitude, n.longitude]),
    steps,
  };
}

export function calculateCampusRoute(params: {
  originLat: number;
  originLng: number;
  destinationLat?: number;
  destinationLng?: number;
  destinationNodeId?: string;
  destinationPlaceId?: string;
  accessibleOnly?: boolean;
  includeDemoData?: boolean;
}): {
  ok: boolean;
  dataMode: "verified_campus" | "demonstration_only" | "incomplete";
  warning?: string;
  routes: ComputedRoute[];
  error?: string;
} {
  const db = getDb();

  // First try strictly verified campus routing graph
  const verifiedNodes = db
    .prepare(`SELECT * FROM campus_nodes WHERE verified = 1 AND verification_status = 'verified'`)
    .all() as unknown as CampusNode[];
  const verifiedEdges = db
    .prepare(`SELECT * FROM campus_edges WHERE verified = 1 AND verification_status = 'verified'`)
    .all() as unknown as CampusEdge[];

  let activeNodes = verifiedNodes;
  let activeEdges = verifiedEdges;
  let dataMode: "verified_campus" | "demonstration_only" = "verified_campus";
  let warning: string | undefined;

  if (verifiedNodes.length < 2 || verifiedEdges.length < 1) {
    if (!params.includeDemoData) {
      return {
        ok: false,
        dataMode: "incomplete",
        routes: [],
        error:
          "Verified Aurora Bhongir pedestrian walking graph is not yet surveyed/published. Enable Demonstration Routing Layer to preview A* navigation, or add and verify nodes/paths in the Campus Map Editor.",
      };
    }
    activeNodes = db
      .prepare(`SELECT * FROM campus_nodes WHERE verification_status IN ('verified', 'demonstration_only')`)
      .all() as unknown as CampusNode[];
    activeEdges = db
      .prepare(`SELECT * FROM campus_edges WHERE verification_status IN ('verified', 'demonstration_only')`)
      .all() as unknown as CampusEdge[];
    dataMode = "demonstration_only";
    warning =
      "DEMONSTRATION ROUTING DATA: Verified Aurora Bhongir campus walking graph has not been surveyed yet. Routes shown use clearly labelled demonstration graph geometry.";
  }

  let goalNode: CampusNode | null = null;
  if (params.destinationNodeId) {
    goalNode = activeNodes.find((n) => n.id === params.destinationNodeId) ?? null;
  } else if (params.destinationPlaceId) {
    const place = db
      .prepare(`SELECT latitude, longitude FROM campus_places WHERE id = ?`)
      .get(params.destinationPlaceId) as { latitude: number; longitude: number } | undefined;
    if (place) {
      goalNode = findNearestNode(activeNodes, place.latitude, place.longitude);
    }
  } else if (params.destinationLat !== undefined && params.destinationLng !== undefined) {
    goalNode = findNearestNode(activeNodes, params.destinationLat, params.destinationLng);
  }

  if (!goalNode) {
    return {
      ok: false,
      dataMode,
      routes: [],
      error: "Selected destination could not be mapped to a reachable campus routing node.",
    };
  }

  const startNode = findNearestNode(activeNodes, params.originLat, params.originLng);
  if (!startNode) {
    return {
      ok: false,
      dataMode,
      routes: [],
      error: "No reachable campus path nodes near origin.",
    };
  }

  const shortest = runAStar({
    nodes: activeNodes,
    edges: activeEdges,
    startNodeId: startNode.id,
    goalNodeId: goalNode.id,
    accessibleOnly: Boolean(params.accessibleOnly),
  });

  if (!shortest) {
    return {
      ok: false,
      dataMode,
      routes: [],
      error: params.accessibleOnly
        ? "No accessible route connects your origin and destination without stairs or restricted paths."
        : "No valid pedestrian path connects your origin and destination (paths may be closed or restricted).",
    };
  }

  const routes: ComputedRoute[] = [
    buildRouteDetails(
      params.accessibleOnly ? "ACCESSIBLE" : "SHORTEST",
      dataMode,
      shortest,
      params.accessibleOnly ? 1.05 : 1.35
    ),
  ];

  // Also compute accessible route if user didn't restrict to accessibleOnly and shortest uses stairs/non-accessible
  if (!params.accessibleOnly) {
    const accessible = runAStar({
      nodes: activeNodes,
      edges: activeEdges,
      startNodeId: startNode.id,
      goalNodeId: goalNode.id,
      accessibleOnly: true,
    });
    if (
      accessible &&
      accessible.nodePath.map((n) => n.id).join(",") !== shortest.nodePath.map((n) => n.id).join(",")
    ) {
      routes.push(buildRouteDetails("ACCESSIBLE", dataMode, accessible, 1.05));
    }
  }

  // Compute alternative route by penalizing edges of shortest path
  if (shortest.edgesUsed.length >= 2) {
    const penalized = new Set(shortest.edgesUsed.map((e) => e.id));
    const alt = runAStar({
      nodes: activeNodes,
      edges: activeEdges,
      startNodeId: startNode.id,
      goalNodeId: goalNode.id,
      accessibleOnly: Boolean(params.accessibleOnly),
      penalizedEdgeIds: penalized,
    });
    if (
      alt &&
      alt.nodePath.map((n) => n.id).join(",") !== shortest.nodePath.map((n) => n.id).join(",")
    ) {
      routes.push(buildRouteDetails("ALTERNATIVE", dataMode, alt, 1.3));
    }
  }

  return {
    ok: true,
    dataMode,
    ...(warning ? { warning } : {}),
    routes,
  };
}
