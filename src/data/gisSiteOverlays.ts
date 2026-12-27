import type { Feature, FeatureCollection, LineString, Point, Polygon } from 'geojson';
import type { Project } from '../types';
import type { LngLatTuple } from '../utils/gisMeasure';

export type WorkZoneStage = 'Cleared' | 'Earthworks' | 'Structural' | 'Completed';

export const WORK_ZONE_COLORS: Record<
  WorkZoneStage,
  { fill: string; stroke: string; label: string }
> = {
  Cleared: {
    fill: '#f59e0b',
    stroke: '#b45309',
    label: 'Cleared',
  },
  Earthworks: {
    fill: '#ea580c',
    stroke: '#9a3412',
    label: 'Earthworks',
  },
  Structural: {
    fill: '#0284c7',
    stroke: '#0369a1',
    label: 'Structural',
  },
  Completed: {
    fill: '#0d9488',
    stroke: '#0f766e',
    label: 'Completed',
  },
};

export interface DroneOrthomosaicSpec {
  id: string;
  projectId: string;
  url: string;
  captureDate: string;
  gsdCm: string;
  sensor: string;
  /** Four corners ordered [top-left, top-right, bottom-right, bottom-left] as [lng, lat] */
  coordinates: [LngLatTuple, LngLatTuple, LngLatTuple, LngLatTuple];
}

export interface ProjectOverlayBundle {
  projectId: string;
  boundary: Feature<Polygon, { projectId: string; name: string; code: string; areaHa: number; kind: string }>;
  zones: Feature<
    Polygon,
    { id: string; projectId: string; name: string; stage: WorkZoneStage; color: string; stroke: string }
  >[];
  corridor?: Feature<LineString, { projectId: string; name: string; code: string; lengthKm: number }>;
  chainages: Feature<Point, { id: string; projectId: string; chainage: string; detail: string }>[];
  ortho: DroneOrthomosaicSpec;
}

const ORTHO_HIGHWAY = '/src/assets/images/drone_ortho_highway_1798400066308.jpg';
const ORTHO_BRIDGE = '/src/assets/images/drone_ortho_bridge_1798400066869.jpg';
const ORTHO_BUILDING = '/src/assets/images/drone_ortho_building_1798400066715.jpg';
const ORTHO_CORRIDOR = '/src/assets/images/drone_ortho_corridor_1798400066652.jpg';

/**
 * Helper to create a rotated/axis-aligned rectangle polygon around [lng, lat].
 * `halfWidthM` and `halfHeightM` are in real-world meters converted at latitude.
 */
function rectAround(
  lng: number,
  lat: number,
  halfWidthM: number,
  halfHeightM: number
): [LngLatTuple, LngLatTuple, LngLatTuple, LngLatTuple] {
  const latDegPerM = 1 / 111320;
  const lngDegPerM = 1 / (111320 * Math.cos((lat * Math.PI) / 180));
  const dx = halfWidthM * lngDegPerM;
  const dy = halfHeightM * latDegPerM;
  // [top-left, top-right, bottom-right, bottom-left]
  return [
    [lng - dx, lat + dy],
    [lng + dx, lat + dy],
    [lng + dx, lat - dy],
    [lng - dx, lat - dy],
  ];
}

function closeRing(corners: LngLatTuple[]): LngLatTuple[] {
  return [...corners, corners[0]];
}

function offsetPoint(lng: number, lat: number, eastM: number, northM: number): LngLatTuple {
  const latDegPerM = 1 / 111320;
  const lngDegPerM = 1 / (111320 * Math.cos((lat * Math.PI) / 180));
  return [lng + eastM * lngDegPerM, lat + northM * latDegPerM];
}

function buildLinearZone(
  id: string,
  projectId: string,
  name: string,
  stage: WorkZoneStage,
  ring: LngLatTuple[]
): ProjectOverlayBundle['zones'][number] {
  const colors = WORK_ZONE_COLORS[stage];
  return {
    type: 'Feature',
    properties: { id, projectId, name, stage, color: colors.fill, stroke: colors.stroke },
    geometry: { type: 'Polygon', coordinates: [closeRing(ring)] },
  };
}

function buildCorridorBundle(params: {
  projectId: string;
  name: string;
  code: string;
  centerLng: number;
  centerLat: number;
  areaHa: number;
  lengthKm: number;
  waypoints: [number, number][]; // east/north meter offsets from center
  zoneDefs: { id: string; name: string; stage: WorkZoneStage; offsets: [number, number][] }[];
  chainageIntervalKm: number;
  orthoUrl: string;
  orthoHalfW: number;
  orthoHalfH: number;
  captureDate: string;
  gsdCm: string;
  sensor: string;
}): ProjectOverlayBundle {
  const { centerLng, centerLat } = params;
  const corridorCoords = params.waypoints.map(([e, n]) => offsetPoint(centerLng, centerLat, e, n));

  // Build buffered polygon footprint around the corridor waypoints
  const halfCorridorM = 48;
  const leftSide: LngLatTuple[] = [];
  const rightSide: LngLatTuple[] = [];
  params.waypoints.forEach(([e, n], idx) => {
    const prev = params.waypoints[Math.max(0, idx - 1)];
    const next = params.waypoints[Math.min(params.waypoints.length - 1, idx + 1)];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * halfCorridorM;
    const ny = (dx / len) * halfCorridorM;
    leftSide.push(offsetPoint(centerLng, centerLat, e + nx, n + ny));
    rightSide.unshift(offsetPoint(centerLng, centerLat, e - nx, n - ny));
  });

  // Chainage markers interpolated cleanly along the corridor polyline
  const chainages: ProjectOverlayBundle['chainages'] = [];
  const totalSteps = Math.max(2, Math.round(params.lengthKm / params.chainageIntervalKm));
  for (let i = 0; i <= totalSteps; i++) {
    const t = i / totalSteps;
    const scaled = t * (corridorCoords.length - 1);
    const idx = Math.min(corridorCoords.length - 2, Math.floor(scaled));
    const localT = scaled - idx;
    const a = corridorCoords[idx];
    const b = corridorCoords[idx + 1];
    const km = (i * params.chainageIntervalKm).toFixed(1);
    const whole = Math.floor(Number(km));
    const rem = Math.round((Number(km) - whole) * 1000)
      .toString()
      .padStart(3, '0');
    chainages.push({
      type: 'Feature',
      properties: {
        id: `${params.projectId}-ch-${i}`,
        projectId: params.projectId,
        chainage: `KM ${whole}+${rem}`,
        detail: `${params.code} · Station ${whole}+${rem}`,
      },
      geometry: {
        type: 'Point',
        coordinates: [a[0] + (b[0] - a[0]) * localT, a[1] + (b[1] - a[1]) * localT],
      },
    });
  }

  return {
    projectId: params.projectId,
    boundary: {
      type: 'Feature',
      properties: {
        projectId: params.projectId,
        name: params.name,
        code: params.code,
        areaHa: params.areaHa,
        kind: 'Corridor ROW',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [closeRing([...leftSide, ...rightSide])],
      },
    },
    zones: params.zoneDefs.map((z) =>
      buildLinearZone(
        z.id,
        params.projectId,
        z.name,
        z.stage,
        z.offsets.map(([e, n]) => offsetPoint(centerLng, centerLat, e, n))
      )
    ),
    corridor: {
      type: 'Feature',
      properties: {
        projectId: params.projectId,
        name: params.name,
        code: params.code,
        lengthKm: params.lengthKm,
      },
      geometry: { type: 'LineString', coordinates: corridorCoords },
    },
    chainages,
    ortho: {
      id: `ortho-${params.projectId}`,
      projectId: params.projectId,
      url: params.orthoUrl,
      captureDate: params.captureDate,
      gsdCm: params.gsdCm,
      sensor: params.sensor,
      coordinates: rectAround(centerLng, centerLat, params.orthoHalfW, params.orthoHalfH),
    },
  };
}

function buildCompoundBundle(params: {
  projectId: string;
  name: string;
  code: string;
  centerLng: number;
  centerLat: number;
  halfW: number;
  halfH: number;
  areaHa: number;
  zoneStages: [WorkZoneStage, WorkZoneStage, WorkZoneStage, WorkZoneStage];
  zoneNames: [string, string, string, string];
  orthoUrl: string;
  captureDate: string;
  gsdCm: string;
  sensor: string;
}): ProjectOverlayBundle {
  const { centerLng, centerLat, halfW, halfH } = params;
  const corners = rectAround(centerLng, centerLat, halfW, halfH);

  // Split compound into 4 neat engineering quadrants/sectors for realistic stage overlays
  const q1 = [
    offsetPoint(centerLng, centerLat, -halfW + 10, halfH - 10),
    offsetPoint(centerLng, centerLat, -6, halfH - 10),
    offsetPoint(centerLng, centerLat, -6, 6),
    offsetPoint(centerLng, centerLat, -halfW + 10, 6),
  ];
  const q2 = [
    offsetPoint(centerLng, centerLat, 6, halfH - 10),
    offsetPoint(centerLng, centerLat, halfW - 10, halfH - 10),
    offsetPoint(centerLng, centerLat, halfW - 10, 6),
    offsetPoint(centerLng, centerLat, 6, 6),
  ];
  const q3 = [
    offsetPoint(centerLng, centerLat, -halfW + 10, -6),
    offsetPoint(centerLng, centerLat, -6, -6),
    offsetPoint(centerLng, centerLat, -6, -halfH + 10),
    offsetPoint(centerLng, centerLat, -halfW + 10, -halfH + 10),
  ];
  const q4 = [
    offsetPoint(centerLng, centerLat, 6, -6),
    offsetPoint(centerLng, centerLat, halfW - 10, -6),
    offsetPoint(centerLng, centerLat, halfW - 10, -halfH + 10),
    offsetPoint(centerLng, centerLat, 6, -halfH + 10),
  ];
  const quads = [q1, q2, q3, q4];

  return {
    projectId: params.projectId,
    boundary: {
      type: 'Feature',
      properties: {
        projectId: params.projectId,
        name: params.name,
        code: params.code,
        areaHa: params.areaHa,
        kind: 'Site Parcel',
      },
      geometry: { type: 'Polygon', coordinates: [closeRing(corners)] },
    },
    zones: quads.map((ring, idx) =>
      buildLinearZone(
        `${params.projectId}-z${idx + 1}`,
        params.projectId,
        params.zoneNames[idx],
        params.zoneStages[idx],
        ring
      )
    ),
    chainages: [],
    ortho: {
      id: `ortho-${params.projectId}`,
      projectId: params.projectId,
      url: params.orthoUrl,
      captureDate: params.captureDate,
      gsdCm: params.gsdCm,
      sensor: params.sensor,
      coordinates: corners,
    },
  };
}

/**
 * Curated engineering overlays & georeferenced drone orthomosaics for all
 * 6 Nigerian government infrastructure projects + 3 private developer projects.
 */
const STATIC_PROJECT_OVERLAYS: Record<string, ProjectOverlayBundle> = {
  // 1. Abuja Outer Northern Expressway Flyover & Interchange
  'proj-fct-outer': buildCorridorBundle({
    projectId: 'proj-fct-outer',
    name: 'Abuja Outer Northern Expressway Flyover & Interchange',
    code: 'FMW-FCT-2025-01',
    centerLng: 7.322,
    centerLat: 9.1538,
    areaHa: 18.4,
    lengthKm: 3.0,
    chainageIntervalKm: 0.5,
    waypoints: [
      [-1250, -320],
      [-550, -140],
      [0, 0],
      [620, -280],
      [1350, -760],
    ],
    zoneDefs: [
      {
        id: 'fct-z1',
        name: 'West Approach Wearing Course',
        stage: 'Completed',
        offsets: [
          [-1200, -260],
          [-480, -80],
          [-460, -195],
          [-1180, -370],
        ],
      },
      {
        id: 'fct-z2',
        name: 'Kubwa Interchange Piers & Deck',
        stage: 'Structural',
        offsets: [
          [-440, -60],
          [320, 60],
          [350, -180],
          [-410, -220],
        ],
      },
      {
        id: 'fct-z3',
        name: 'Dutse Ramp Embankment Fill',
        stage: 'Earthworks',
        offsets: [
          [380, -120],
          [980, -430],
          [920, -560],
          [340, -240],
        ],
      },
      {
        id: 'fct-z4',
        name: 'South Service Corridor ROW',
        stage: 'Cleared',
        offsets: [
          [960, -490],
          [1340, -700],
          [1290, -810],
          [910, -600],
        ],
      },
    ],
    orthoUrl: ORTHO_HIGHWAY,
    orthoHalfW: 360,
    orthoHalfH: 360,
    captureDate: '2026-12-26',
    gsdCm: '2.4 cm/px',
    sensor: 'DJI Mavic 3E RTK',
  }),

  // 2. Bonny–Bodo Approach Bridge Pier & Viaduct Works
  'proj-rivers-bridge': buildCorridorBundle({
    projectId: 'proj-rivers-bridge',
    name: 'Bonny–Bodo Approach Bridge Pier & Viaduct Works',
    code: 'FMW-RV-2024-09',
    centerLng: 7.2695,
    centerLat: 4.5812,
    areaHa: 14.2,
    lengthKm: 2.0,
    chainageIntervalKm: 0.5,
    waypoints: [
      [-180, -960],
      [-70, -460],
      [0, 0],
      [90, 520],
      [210, 980],
    ],
    zoneDefs: [
      {
        id: 'rv-z1',
        name: 'North Abutment & Jetty Apron',
        stage: 'Completed',
        offsets: [
          [-240, -920],
          [-60, -920],
          [-40, -600],
          [-220, -600],
        ],
      },
      {
        id: 'rv-z2',
        name: 'Marine Pier Shafts P4–P7',
        stage: 'Structural',
        offsets: [
          [-160, -420],
          [140, -420],
          [160, 260],
          [-140, 260],
        ],
      },
      {
        id: 'rv-z3',
        name: 'South Bank Cofferdam Approach',
        stage: 'Earthworks',
        offsets: [
          [-20, 300],
          [220, 300],
          [260, 700],
          [20, 700],
        ],
      },
      {
        id: 'rv-z4',
        name: 'Mangrove Clearing Buffer',
        stage: 'Cleared',
        offsets: [
          [70, 720],
          [280, 720],
          [320, 980],
          [110, 980],
        ],
      },
    ],
    orthoUrl: ORTHO_BRIDGE,
    orthoHalfW: 340,
    orthoHalfH: 340,
    captureDate: '2026-12-18',
    gsdCm: '2.8 cm/px',
    sensor: 'WingtraOne GEN II',
  }),

  // 3. Kano Specialist Hospital Trauma & Diagnostics Wing
  'proj-kano-hosp': buildCompoundBundle({
    projectId: 'proj-kano-hosp',
    name: 'Kano Specialist Hospital Trauma & Diagnostics Wing',
    code: 'FMH-KN-2025-04',
    centerLng: 8.5453,
    centerLat: 11.9815,
    halfW: 195,
    halfH: 175,
    areaHa: 13.6,
    zoneStages: ['Structural', 'Structural', 'Earthworks', 'Cleared'],
    zoneNames: [
      'Trauma Wing Block B',
      'Diagnostics & Imaging Core',
      'Oxygen Plant & Utility Trench',
      'Ambulance Drop-off Yard',
    ],
    orthoUrl: ORTHO_BUILDING,
    captureDate: '2026-12-24',
    gsdCm: '1.9 cm/px',
    sensor: 'DJI Matrice 350 RTK',
  }),

  // 4. Ikorodu–Mile 12 Arterial Drainage & Resurfacing
  'proj-lagos-drain': buildCorridorBundle({
    projectId: 'proj-lagos-drain',
    name: 'Ikorodu–Mile 12 Arterial Drainage & Resurfacing',
    code: 'LSMW-LA-2025-11',
    centerLng: 3.5105,
    centerLat: 6.6194,
    areaHa: 11.8,
    lengthKm: 2.5,
    chainageIntervalKm: 0.5,
    waypoints: [
      [-1100, -480],
      [-480, -210],
      [0, 0],
      [540, 260],
      [1120, 520],
    ],
    zoneDefs: [
      {
        id: 'la-z1',
        name: 'Mile 12 Resurfaced Carriageway',
        stage: 'Completed',
        offsets: [
          [-1080, -420],
          [-460, -150],
          [-420, -240],
          [-1040, -520],
        ],
      },
      {
        id: 'la-z2',
        name: 'Majidun RC Line Drains & Culverts',
        stage: 'Structural',
        offsets: [
          [-420, -130],
          [340, 210],
          [380, 110],
          [-380, -230],
        ],
      },
      {
        id: 'la-z3',
        name: 'Sub-Base Grading Lot C',
        stage: 'Earthworks',
        offsets: [
          [370, 230],
          [860, 440],
          [900, 340],
          [410, 130],
        ],
      },
      {
        id: 'la-z4',
        name: 'Agric Tie-In Clearing',
        stage: 'Cleared',
        offsets: [
          [880, 450],
          [1140, 570],
          [1180, 470],
          [920, 360],
        ],
      },
    ],
    orthoUrl: ORTHO_CORRIDOR,
    orthoHalfW: 320,
    orthoHalfH: 320,
    captureDate: '2026-12-26',
    gsdCm: '2.1 cm/px',
    sensor: 'DJI Mavic 3E RTK',
  }),

  // 5. Kachia Solar Borehole & Overhead Water Supply Scheme
  'proj-kaduna-water': buildCompoundBundle({
    projectId: 'proj-kaduna-water',
    name: 'Kachia Solar Borehole & Overhead Water Supply Scheme',
    code: 'FMWR-KD-2024-18',
    centerLng: 7.9541,
    centerLat: 9.8734,
    halfW: 165,
    halfH: 150,
    areaHa: 9.9,
    zoneStages: ['Completed', 'Completed', 'Completed', 'Completed'],
    zoneNames: [
      'Elevated Braithwaite Tank',
      'Solar PV Array Pad',
      'Treatment & Pump House',
      'Reticulation Valve Manifold',
    ],
    orthoUrl: ORTHO_HIGHWAY,
    captureDate: '2026-12-15',
    gsdCm: '2.0 cm/px',
    sensor: 'DJI Phantom 4 RTK',
  }),

  // 6. Ibadan Government Technical College Classroom Blocks
  'proj-oyo-tech': buildCompoundBundle({
    projectId: 'proj-oyo-tech',
    name: 'Ibadan Government Technical College Classroom Blocks',
    code: 'UBEC-OY-2025-07',
    centerLng: 3.9056,
    centerLat: 7.4275,
    halfW: 185,
    halfH: 165,
    areaHa: 12.2,
    zoneStages: ['Completed', 'Structural', 'Structural', 'Cleared'],
    zoneNames: [
      'Workshop Block A',
      'Classroom Block 1 (2-Storey)',
      'Admin & Library Annex',
      'Perimeter Fence & Courtyard',
    ],
    orthoUrl: ORTHO_BUILDING,
    captureDate: '2026-12-25',
    gsdCm: '1.8 cm/px',
    sensor: 'DJI Mavic 3E RTK',
  }),

  // --- Private Developer Portfolio (Crestline Developments Ltd) ---
  'proj-priv-vi-tower': buildCompoundBundle({
    projectId: 'proj-priv-vi-tower',
    name: 'Victoria Island Meridian Commercial Tower (18 Floors)',
    code: 'CLD-VI-PH1-2025',
    centerLng: 3.4219,
    centerLat: 6.4281,
    halfW: 150,
    halfH: 145,
    areaHa: 8.7,
    zoneStages: ['Completed', 'Structural', 'Structural', 'Cleared'],
    zoneNames: [
      'Basement Podium & Raft',
      'Core Tower L1–L14',
      'Facade Curtain-Wall Staging',
      'Adeola Odeku Access Apron',
    ],
    orthoUrl: ORTHO_BUILDING,
    captureDate: '2026-12-26',
    gsdCm: '1.6 cm/px',
    sensor: 'DJI Matrice 350 RTK',
  }),

  'proj-priv-lekki-estate': buildCompoundBundle({
    projectId: 'proj-priv-lekki-estate',
    name: 'Lekki Pearl Gated Residential Estate — Phase 2',
    code: 'CLD-LK-PH2-2025',
    centerLng: 3.5396,
    centerLat: 6.4474,
    halfW: 240,
    halfH: 210,
    areaHa: 20.1,
    zoneStages: ['Completed', 'Structural', 'Earthworks', 'Cleared'],
    zoneNames: [
      'Cluster A Handover Units',
      'Cluster B Duplexes (24 Units)',
      'Spine Road & Storm Drains',
      'Phase 3 Expansion Plots',
    ],
    orthoUrl: ORTHO_CORRIDOR,
    captureDate: '2026-12-21',
    gsdCm: '2.2 cm/px',
    sensor: 'DJI Mavic 3E RTK',
  }),

  'proj-priv-katampe-hub': buildCompoundBundle({
    projectId: 'proj-priv-katampe-hub',
    name: 'Katampe Ridge Mixed-Use Retail & Serviced Suites',
    code: 'CLD-ABJ-PH1-2026',
    centerLng: 7.4521,
    centerLat: 9.1045,
    halfW: 175,
    halfH: 155,
    areaHa: 10.8,
    zoneStages: ['Structural', 'Structural', 'Earthworks', 'Cleared'],
    zoneNames: [
      'Retail Arcade Ground Deck',
      'Serviced Suites Block North',
      'Parking Terrace Excavation',
      'Hillcrest Material Laydown',
    ],
    orthoUrl: ORTHO_BUILDING,
    captureDate: '2026-12-25',
    gsdCm: '1.9 cm/px',
    sensor: 'DJI Mavic 3E RTK',
  }),
};

/**
 * Generates an engineering overlay bundle for any project in the active tenant,
 * using rich hand-authored footprints for demonstration projects and a clean
 * fallback parcel footprint for newly created user projects.
 */
export function getOverlayForProject(project: Project): ProjectOverlayBundle | null {
  if (!Number.isFinite(project.latitude) || !Number.isFinite(project.longitude)) {
    return null;
  }
  const existing = STATIC_PROJECT_OVERLAYS[project.id];
  if (existing) {
    return existing;
  }
  const isLinear =
    /road|highway|bridge|drain|expressway|viaduct|rail/i.test(project.projectType) ||
    /road|highway|bridge|drain|corridor/i.test(project.name);
  if (isLinear) {
    return buildCorridorBundle({
      projectId: project.id,
      name: project.name,
      code: project.code,
      centerLng: project.longitude,
      centerLat: project.latitude,
      areaHa: 12.0,
      lengthKm: 2.0,
      chainageIntervalKm: 0.5,
      waypoints: [
        [-950, -180],
        [-300, -40],
        [0, 0],
        [400, 120],
        [950, 260],
      ],
      zoneDefs: [
        {
          id: `${project.id}-z1`,
          name: 'Lot A Completed Section',
          stage: project.status === 'Completed' ? 'Completed' : 'Structural',
          offsets: [
            [-920, -130],
            [-260, 10],
            [-240, -90],
            [-900, -230],
          ],
        },
        {
          id: `${project.id}-z2`,
          name: 'Lot B Active Works',
          stage: project.status === 'Completed' ? 'Completed' : 'Earthworks',
          offsets: [
            [-220, 20],
            [520, 210],
            [540, 110],
            [-200, -80],
          ],
        },
      ],
      orthoUrl: ORTHO_HIGHWAY,
      orthoHalfW: 300,
      orthoHalfH: 300,
      captureDate: '2026-12-20',
      gsdCm: '2.5 cm/px',
      sensor: 'Survey UAV',
    });
  }
  return buildCompoundBundle({
    projectId: project.id,
    name: project.name,
    code: project.code,
    centerLng: project.longitude,
    centerLat: project.latitude,
    halfW: 165,
    halfH: 150,
    areaHa: 9.9,
    zoneStages:
      project.status === 'Completed'
        ? ['Completed', 'Completed', 'Completed', 'Completed']
        : ['Structural', 'Earthworks', 'Cleared', 'Structural'],
    zoneNames: ['Primary Block A', 'Support Wing B', 'Utilities & Access', 'Laydown Zone'],
    orthoUrl: ORTHO_BUILDING,
    captureDate: '2026-12-20',
    gsdCm: '2.2 cm/px',
    sensor: 'Survey UAV',
  });
}

export function buildOverlayFeatureCollections(projects: Project[]): {
  boundaries: FeatureCollection<Polygon>;
  zones: FeatureCollection<Polygon>;
  corridors: FeatureCollection<LineString>;
  chainages: FeatureCollection<Point>;
  orthos: DroneOrthomosaicSpec[];
  orthoByProjectId: Record<string, DroneOrthomosaicSpec>;
} {
  const boundaries: Feature<Polygon>[] = [];
  const zones: Feature<Polygon>[] = [];
  const corridors: Feature<LineString>[] = [];
  const chainages: Feature<Point>[] = [];
  const orthos: DroneOrthomosaicSpec[] = [];
  const orthoByProjectId: Record<string, DroneOrthomosaicSpec> = {};

  projects.forEach((p) => {
    const bundle = getOverlayForProject(p);
    if (!bundle) return;
    boundaries.push(bundle.boundary);
    zones.push(...bundle.zones);
    if (bundle.corridor) corridors.push(bundle.corridor);
    if (bundle.chainages.length) chainages.push(...bundle.chainages);
    orthos.push(bundle.ortho);
    orthoByProjectId[p.id] = bundle.ortho;
  });

  return {
    boundaries: { type: 'FeatureCollection', features: boundaries },
    zones: { type: 'FeatureCollection', features: zones },
    corridors: { type: 'FeatureCollection', features: corridors },
    chainages: { type: 'FeatureCollection', features: chainages },
    orthos,
    orthoByProjectId,
  };
}
