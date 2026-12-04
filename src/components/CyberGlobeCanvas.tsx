import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { CyberThemeId, getCyberThemePalette } from './HackerBiometricSystem';

export interface CyberGlobeNode {
  id: string;
  name: string;
  ownerEmail: string;
  status: 'active' | 'suspended';
  storageUsedBytes: number;
  recordCount: number;
  freeAccess?: boolean;
  subscriptionStatus?: string;
  lastBackupStatus?: string;
  lastBackupAt?: string;
  createdAt?: string;
}

interface CyberGlobeCanvasProps {
  nodes: CyberGlobeNode[];
  selectedNodeId: string | null;
  onSelectNode: (id: string) => void;
  totalStorageBytes: number;
  themeId?: CyberThemeId;
}

interface ProjectedNode {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  visible: boolean;
  lat: number;
  lon: number;
  cityLabel: string;
  node: CyberGlobeNode;
}

interface CodeStreamColumn {
  xRatio: number;
  y: number;
  speed: number;
  opacity: number;
  blur: number;
  fontSize: number;
  lines: string[];
}

const KNOWN_HUB_COORDS: { city: string; lat: number; lon: number }[] = [
  { city: 'ISB-01', lat: 33.6844, lon: 73.0479 },
  { city: 'LHE-02', lat: 31.5204, lon: 74.3587 },
  { city: 'KHI-03', lat: 24.8607, lon: 67.0011 },
  { city: 'DXB-04', lat: 25.2048, lon: 55.2708 },
  { city: 'RUH-05', lat: 24.7136, lon: 46.6753 },
  { city: 'IST-06', lat: 41.0082, lon: 28.9784 },
  { city: 'FRA-07', lat: 50.1109, lon: 8.6821 },
  { city: 'LON-08', lat: 51.5072, lon: -0.1276 },
  { city: 'SIN-09', lat: 1.3521, lon: 103.8198 },
  { city: 'TYO-10', lat: 35.6762, lon: 139.6503 },
  { city: 'SYD-11', lat: -33.8688, lon: 151.2093 },
  { city: 'NYC-12', lat: 40.7128, lon: -74.006 },
];

const BACKGROUND_CODE_SNIPPETS = [
  'POST /rest/v1/rpc/sync_node HTTP/2 200',
  '0x7F8A9C21 :: TLS_AES_256_GCM_SHA384',
  'SELECT id, bytes_used FROM shops WHERE active=true;',
  'SYN_ACK -> 185.199.108.153:443 [OK]',
  'DRIVE_VAULT::MIRROR_HASH_994A2F0C',
  'PACKET_TRACE [ISB-01 => ROOT_CORE] 11.4ms',
  'ALLOC_MEM_BLOCK(500MB) :: 0x00E599',
  'AUTH_GUARD::VERIFY_JWT_SIGNATURE(OK)',
  'STREAM_SOCKET_OPEN :: KEEPALIVE_60S',
  'REPLICA_SYNC :: 148.2 KB -> COMMITTED',
  'ENCRYPTION_LAYER :: CHACHA20_POLY1305',
  'HEARTBEAT_PING :: NODE_MESH_ONLINE',
];

function hashString(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function getNodeCoordinates(id: string, index: number): { lat: number; lon: number; cityLabel: string } {
  const h = hashString(id || String(index));
  const hub = KNOWN_HUB_COORDS[(index + (h % 5)) % KNOWN_HUB_COORDS.length];
  const latOffset = ((h % 180) - 90) * 0.13;
  const lonOffset = (((h >> 4) % 360) - 180) * 0.15;
  const lat = Math.max(-62, Math.min(65, hub.lat + latOffset));
  const lon = ((hub.lon + lonOffset + 540) % 360) - 180;
  return {
    lat,
    lon,
    cityLabel: `${hub.city} [${lat >= 0 ? lat.toFixed(1) + 'N' : Math.abs(lat).toFixed(1) + 'S'}, ${
      lon >= 0 ? lon.toFixed(1) + 'E' : Math.abs(lon).toFixed(1) + 'W'
    }]`,
  };
}

type Polygon = [number, number][];

const CONTINENT_POLYGONS: Polygon[] = [
  // Eurasia
  [
    [-9, 36], [-9, 43], [-2, 44], [-5, 48], [2, 51], [8, 54], [10, 58], [5, 61],
    [15, 69], [28, 71], [42, 68], [60, 70], [85, 73], [115, 73], [145, 70], [175, 66],
    [170, 60], [155, 58], [142, 53], [135, 45], [129, 35], [122, 31], [121, 23],
    [108, 21], [109, 12], [103, 2], [98, 8], [96, 16], [90, 22], [80, 13], [77, 8],
    [72, 20], [67, 24], [61, 25], [56, 26], [50, 29], [58, 22], [53, 16], [44, 12],
    [39, 21], [34, 29], [36, 36], [27, 38], [24, 38], [15, 38], [12, 44], [6, 43],
    [3, 37], [-5, 36],
  ],
  // UK & Ireland
  [
    [-10, 51], [-6, 58], [1, 58], [2, 51], [-5, 50],
  ],
  // Japan
  [
    [130, 31], [136, 35], [141, 41], [145, 44], [141, 36], [133, 33],
  ],
  // Indonesia / Maritime SE Asia
  [
    [96, 5], [105, -6], [115, -8], [118, 4], [110, 2],
  ],
  [
    [119, -5], [125, -8], [140, -8], [141, -3], [130, -2],
  ],
  // Africa
  [
    [-17, 15], [-13, 28], [-6, 35], [10, 37], [12, 33], [25, 32], [33, 31],
    [39, 20], [43, 12], [51, 12], [49, 4], [41, -3], [40, -15], [35, -24],
    [28, -33], [18, -35], [14, -22], [12, -6], [9, 4], [2, 6], [-8, 5], [-16, 11],
  ],
  // Madagascar
  [
    [44, -25], [49, -13], [50, -18], [46, -25],
  ],
  // Australia
  [
    [114, -22], [122, -17], [131, -12], [136, -12], [142, -11], [146, -18],
    [153, -26], [150, -37], [140, -38], [131, -32], [115, -34], [113, -26],
  ],
  // North America
  [
    [-165, 62], [-150, 70], [-125, 70], [-95, 68], [-80, 63], [-65, 60],
    [-55, 50], [-66, 44], [-75, 38], [-81, 31], [-81, 25], [-83, 29],
    [-90, 29], [-97, 26], [-96, 19], [-88, 21], [-84, 10], [-79, 8],
    [-85, 11], [-93, 15], [-105, 20], [-112, 30], [-118, 33], [-124, 42],
    [-125, 50], [-136, 58], [-150, 60], [-162, 58],
  ],
  // Greenland
  [
    [-52, 60], [-55, 72], [-40, 81], [-20, 78], [-22, 68], [-42, 60],
  ],
  // South America
  [
    [-77, 9], [-71, 11], [-61, 10], [-50, 1], [-35, -6], [-39, -18],
    [-43, -23], [-53, -33], [-62, -40], [-67, -50], [-70, -55], [-74, -50],
    [-72, -35], [-71, -18], [-81, -5], [-78, 3],
  ],
];

function isPointInPolygon(lon: number, lat: number, polygon: Polygon): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0];
    const yi = polygon[i][1];
    const xj = polygon[j][0];
    const yj = polygon[j][1];

    const intersect =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 0.00001) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function isLandCoordinate(lat: number, lon: number): boolean {
  for (let i = 0; i < CONTINENT_POLYGONS.length; i++) {
    if (isPointInPolygon(lon, lat, CONTINENT_POLYGONS[i])) {
      return true;
    }
  }
  return false;
}

export const CyberGlobeCanvas: React.FC<CyberGlobeCanvasProps> = ({
  nodes,
  selectedNodeId,
  onSelectNode,
  themeId = 'emerald',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  const rotYRef = useRef<number>(-1.22);
  const rotXRef = useRef<number>(0.34);
  const targetRotYRef = useRef<number | null>(null);
  const targetRotXRef = useRef<number | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number; rotY: number; rotX: number }>({
    x: 0,
    y: 0,
    rotY: 0,
    rotX: 0,
  });
  const projectedNodesRef = useRef<ProjectedNode[]>([]);

  // Pre-compute blurred flowing background code streams (left, right, and deep background layers)
  const codeStreamsRef = useRef<CodeStreamColumn[]>([]);
  if (codeStreamsRef.current.length === 0) {
    const cols: CodeStreamColumn[] = [
      {
        xRatio: 0.03,
        y: 0,
        speed: 0.45,
        opacity: 0.22,
        blur: 1.2,
        fontSize: 9.5,
        lines: [
          '>>> INIT_KERNEL_SOCKET [0x00E599]',
          ...BACKGROUND_CODE_SNIPPETS,
          '>>> SYNC_BUFFER_FLUSH :: 100%',
        ],
      },
      {
        xRatio: 0.14,
        y: -140,
        speed: 0.28,
        opacity: 0.12,
        blur: 2.2,
        fontSize: 8.5,
        lines: [
          '01001101 01000101 01010011 01001000',
          'TCP_STREAM :: 443 -> ESTABLISHED',
          'PG_STAT_ACTIVITY :: 12 NODES ONLINE',
          'SHA256::e3b0c44298fc1c149afbf4c8996fb924',
          'REPLICA_HEARTBEAT :: 0.004s',
          ' TLS_HANDSHAKE :: VERIFIED',
        ],
      },
      {
        xRatio: 0.66,
        y: -70,
        speed: 0.52,
        opacity: 0.2,
        blur: 1.4,
        fontSize: 9.5,
        lines: [
          ...BACKGROUND_CODE_SNIPPETS.slice().reverse(),
          '>>> PACKET_INSPECTOR :: READY',
        ],
      },
      {
        xRatio: 0.81,
        y: -210,
        speed: 0.33,
        opacity: 0.13,
        blur: 2.4,
        fontSize: 8.5,
        lines: [
          'MEM_PAGE_ALLOC :: 0x7FF84B20',
          'SUPABASE_REALTIME :: SUB_OK',
          'DRIVE_WEBHOOK :: 200_OK',
          'LATENCY_MATRIX :: 9.2ms',
          'NODE_TOPOLOGY :: BALANCED',
          '0x99F1A0 :: AES_GCM_ENCRYPT',
        ],
      },
    ];
    codeStreamsRef.current = cols;
  }

  // Pre-compute dense continental dot-matrix coordinates
  const continentDotsRef = useRef<{ lat: number; lon: number; isCoast: boolean }[]>([]);
  if (continentDotsRef.current.length === 0) {
    const dots: { lat: number; lon: number; isCoast: boolean }[] = [];
    for (let lat = -60; lat <= 75; lat += 2.2) {
      const cosLat = Math.max(0.28, Math.cos((lat * Math.PI) / 180));
      const lonStep = Math.max(2.2, 2.2 / cosLat);
      for (let lon = -180; lon < 180; lon += lonStep) {
        if (isLandCoordinate(lat, lon)) {
          const isCoast =
            !isLandCoordinate(lat + 2.4, lon) ||
            !isLandCoordinate(lat - 2.4, lon) ||
            !isLandCoordinate(lat, lon + 2.6) ||
            !isLandCoordinate(lat, lon - 2.6);
          dots.push({ lat, lon, isCoast });
        }
      }
    }
    continentDotsRef.current = dots;
  }

  useEffect(() => {
    if (!selectedNodeId) return;
    const idx = nodes.findIndex((n) => n.id === selectedNodeId);
    if (idx === -1) return;
    const coords = getNodeCoordinates(nodes[idx].id, idx);
    const latRad = (coords.lat * Math.PI) / 180;
    const lonRad = (coords.lon * Math.PI) / 180;
    targetRotYRef.current = -lonRad - Math.PI / 2;
    targetRotXRef.current = Math.max(-0.82, Math.min(0.82, latRad * 0.85));
  }, [selectedNodeId, nodes]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = getCyberThemePalette(themeId);
    let animationFrameId: number;
    let pulseTick = 0;

    const render = () => {
      pulseTick += 0.032;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (
        canvas.width !== Math.floor(rect.width * dpr) ||
        canvas.height !== Math.floor(rect.height * dpr)
      ) {
        canvas.width = Math.floor(rect.width * dpr);
        canvas.height = Math.floor(rect.height * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      const width = rect.width;
      const height = rect.height;
      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2 + 4;
      const radius = Math.min(width, height) * 0.415;

      // 0. Subtle Hacker Background Grid & Flowing Blurred Code Streams Behind the Globe
      ctx.save();
      ctx.strokeStyle = `rgba(${palette.primaryRgb}, 0.038)`;
      ctx.lineWidth = 1;
      const gridStep = 28;
      for (let gx = 0; gx < width; gx += gridStep) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
        ctx.stroke();
      }
      for (let gy = 0; gy < height; gy += gridStep) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
        ctx.stroke();
      }

      // Render drifting blurred glowing code columns in the background
      codeStreamsRef.current.forEach((col, cIdx) => {
        col.y -= col.speed;
        const lineHeight = col.fontSize + 7;
        const blockHeight = col.lines.length * lineHeight;
        if (col.y < -blockHeight) {
          col.y = 0;
        }

        ctx.save();
        ctx.font = `600 ${col.fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        ctx.shadowColor = cIdx % 2 === 0 ? palette.primary : palette.secondary;
        ctx.shadowBlur = col.blur * 3;
        const xPos = width * col.xRatio;

        for (let loop = 0; loop < 2; loop++) {
          col.lines.forEach((line, lIdx) => {
            const yPos = col.y + loop * blockHeight + lIdx * lineHeight;
            if (yPos > -20 && yPos < height + 20) {
              const edgeFade = Math.min(1, Math.min(yPos / 60, (height - yPos) / 60));
              const alpha = Math.max(0.02, col.opacity * edgeFade);
              const isHighlight = lIdx % 4 === 0;
              ctx.fillStyle = isHighlight
                ? `rgba(${palette.secondaryRgb}, ${(alpha * 1.25).toFixed(3)})`
                : `rgba(${palette.primaryRgb}, ${alpha.toFixed(3)})`;
              ctx.fillText(line, xPos, yPos);
            }
          });
        }
        ctx.restore();
      });
      ctx.restore();

      // Update globe rotation
      if (!isDraggingRef.current) {
        if (targetRotYRef.current !== null && targetRotXRef.current !== null) {
          let dy = targetRotYRef.current - rotYRef.current;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          const dx = targetRotXRef.current - rotXRef.current;
          rotYRef.current += dy * 0.085;
          rotXRef.current += dx * 0.085;
          if (Math.abs(dy) < 0.006 && Math.abs(dx) < 0.006) {
            targetRotYRef.current = null;
            targetRotXRef.current = null;
          }
        } else if (autoRotate) {
          rotYRef.current += 0.003;
        }
      }

      const cosY = Math.cos(rotYRef.current);
      const sinY = Math.sin(rotYRef.current);
      const cosX = Math.cos(rotXRef.current);
      const sinX = Math.sin(rotXRef.current);

      const project3D = (latDeg: number, lonDeg: number, rMultiplier = 1) => {
        const lat = (latDeg * Math.PI) / 180;
        const lon = (lonDeg * Math.PI) / 180;
        const r = radius * rMultiplier;

        const x0 = r * Math.cos(lat) * Math.cos(lon);
        const y0 = -r * Math.sin(lat);
        const z0 = r * Math.cos(lat) * Math.sin(lon);

        const x1 = x0 * cosY - z0 * sinY;
        const z1 = x0 * sinY + z0 * cosY;

        const y2 = y0 * cosX - z1 * sinX;
        const z2 = y0 * sinX + z1 * cosX;

        const perspective = 720 / (720 - z2);
        return {
          x: cx + x1 * perspective,
          y: cy + y2 * perspective,
          z: z2,
          scale: perspective,
          visible: z2 > -radius * 0.08,
        };
      };

      // 1. Outer Rotating Tactical Telemetry Ring Around the Globe
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(pulseTick * 0.15);
      ctx.strokeStyle = `rgba(${palette.primaryRgb}, 0.18)`;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 8, 16, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.rotate(-pulseTick * 0.32);
      ctx.strokeStyle = `rgba(${palette.secondaryRgb}, 0.16)`;
      ctx.setLineDash([2, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.055, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // 2. Atmospheric Halo
      const outerHalo = ctx.createRadialGradient(cx, cy, radius * 0.72, cx, cy, radius * 1.3);
      outerHalo.addColorStop(0, `rgba(${palette.primaryRgb}, 0.09)`);
      outerHalo.addColorStop(0.6, `rgba(${palette.secondaryRgb}, 0.04)`);
      outerHalo.addColorStop(1, 'rgba(5, 8, 13, 0)');
      ctx.fillStyle = outerHalo;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.3, 0, Math.PI * 2);
      ctx.fill();

      // 3. Globe Dark Ocean Sphere Fill
      const sphereGrad = ctx.createRadialGradient(
        cx - radius * 0.28,
        cy - radius * 0.28,
        radius * 0.08,
        cx,
        cy,
        radius
      );
      sphereGrad.addColorStop(0, palette.bgElevated);
      sphereGrad.addColorStop(0.75, palette.bgPanel);
      sphereGrad.addColorStop(1, palette.bgDark);
      ctx.fillStyle = sphereGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      // Crisp 1px Sphere Rim
      ctx.strokeStyle = `rgba(${palette.primaryRgb}, 0.35)`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      // 4. Graticule Grid (Latitude & Longitude lines)
      ctx.lineWidth = 0.6;
      for (let lon = -180; lon < 180; lon += 30) {
        ctx.beginPath();
        let started = false;
        for (let lat = -75; lat <= 75; lat += 6) {
          const p = project3D(lat, lon);
          if (p.z > 0) {
            if (!started) {
              ctx.moveTo(p.x, p.y);
              started = true;
            } else {
              ctx.lineTo(p.x, p.y);
            }
          } else {
            started = false;
          }
        }
        ctx.strokeStyle = `rgba(${palette.primaryRgb}, 0.14)`;
        ctx.stroke();
      }

      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        let started = false;
        for (let lon = -180; lon <= 180; lon += 6) {
          const p = project3D(lat, lon);
          if (p.z > 0) {
            if (!started) {
              ctx.moveTo(p.x, p.y);
              started = true;
            } else {
              ctx.lineTo(p.x, p.y);
            }
          } else {
            started = false;
          }
        }
        ctx.strokeStyle = `rgba(${palette.primaryRgb}, 0.14)`;
        ctx.stroke();
      }

      // 5. Dense Dot-Matrix Continental Landmasses
      const dots = continentDotsRef.current;
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        const p = project3D(d.lat, d.lon);
        if (p.z > -radius * 0.15) {
          const depthAlpha = Math.max(0.08, Math.min(1, (p.z + radius * 0.15) / (radius * 1.15)));
          if (p.z > 0) {
            ctx.fillStyle = d.isCoast
              ? `rgba(${palette.primaryRgb}, ${(depthAlpha * 0.82).toFixed(2)})`
              : `rgba(${palette.primaryRgb}, ${(depthAlpha * 0.45).toFixed(2)})`;
            const dotSize = (d.isCoast ? 1.6 : 1.32) * p.scale;
            ctx.fillRect(p.x - dotSize / 2, p.y - dotSize / 2, dotSize, dotSize);
          } else {
            ctx.fillStyle = `rgba(${palette.primaryRgb}, ${(depthAlpha * 0.11).toFixed(2)})`;
            ctx.fillRect(p.x - 0.5, p.y - 0.5, 1, 1);
          }
        }
      }

      // 6. Project Client Nodes & Draw High-Arc Network Routing Curves
      const coreHub = project3D(33.6844, 73.0479, 1.01);
      const projectedList: ProjectedNode[] = [];
      nodes.forEach((node, index) => {
        const coords = getNodeCoordinates(node.id, index);
        const p = project3D(coords.lat, coords.lon, 1.01);
        projectedList.push({
          id: node.id,
          name: node.name,
          x: p.x,
          y: p.y,
          z: p.z,
          scale: p.scale,
          visible: p.visible,
          lat: coords.lat,
          lon: coords.lon,
          cityLabel: coords.cityLabel,
          node,
        });
      });

      projectedNodesRef.current = projectedList;

      projectedList.forEach((pNode, idx) => {
        if (!pNode.visible) return;
        const isSelected = pNode.id === selectedNodeId;
        const isSuspended = pNode.node.status === 'suspended';

        const peer =
          idx > 0 && projectedList[idx - 1].visible ? projectedList[idx - 1] : coreHub;
        if (peer && peer.visible) {
          const midX = (peer.x + pNode.x) / 2;
          const midY = (peer.y + pNode.y) / 2;
          const vecX = midX - cx;
          const vecY = midY - cy;
          const vecLen = Math.max(1, Math.hypot(vecX, vecY));
          const lift = isSelected ? radius * 0.46 : radius * 0.32;
          const ctrlX = midX + (vecX / vecLen) * lift;
          const ctrlY = midY + (vecY / vecLen) * lift - 18;

          ctx.beginPath();
          ctx.moveTo(peer.x, peer.y);
          ctx.quadraticCurveTo(ctrlX, ctrlY, pNode.x, pNode.y);
          ctx.strokeStyle = isSelected
            ? `rgba(${palette.secondaryRgb}, 0.92)`
            : isSuspended
            ? 'rgba(244, 63, 94, 0.5)'
            : `rgba(${palette.primaryRgb}, 0.55)`;
          ctx.lineWidth = isSelected ? 1.7 : 1.1;
          ctx.stroke();

          // Traveling packet along arc
          const t = (pulseTick * 0.45 + idx * 0.21) % 1;
          const invT = 1 - t;
          const pktX = invT * invT * peer.x + 2 * invT * t * ctrlX + t * t * pNode.x;
          const pktY = invT * invT * peer.y + 2 * invT * t * ctrlY + t * t * pNode.y;
          ctx.fillStyle = isSelected ? palette.secondary : palette.primary;
          ctx.beginPath();
          ctx.arc(pktX, pktY, isSelected ? 2.5 : 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      // 7. Draw Glowing Location Pin Markers
      const drawLocationPin = (
        x: number,
        y: number,
        color: string,
        scaleFactor: number,
        isFocused: boolean
      ) => {
        ctx.save();
        ctx.translate(x, y);
        const s = Math.max(0.75, Math.min(1.25, scaleFactor)) * (isFocused ? 1.2 : 0.95);
        ctx.scale(s, s);

        const rippleScale = 1 + (Math.sin(pulseTick * 2.5) + 1) * 0.35;
        ctx.strokeStyle = color;
        ctx.globalAlpha = isFocused ? 0.7 : 0.35;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(
          0,
          0,
          (isFocused ? 9 : 5.5) * rippleScale,
          (isFocused ? 4 : 2.5) * rippleScale,
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.shadowColor = color;
        ctx.shadowBlur = isFocused ? 16 : 9;

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(-5, -6, -7.5, -10, -7.5, -13.5);
        ctx.arc(0, -13.5, 7.5, Math.PI, 0, false);
        ctx.bezierCurveTo(7.5, -10, 5, -6, 0, 0);
        ctx.closePath();
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.fillStyle = palette.bgDark;
        ctx.beginPath();
        ctx.arc(0, -13.5, 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      };

      projectedList
        .slice()
        .sort((a, b) => a.z - b.z)
        .forEach((pNode, idx) => {
          if (!pNode.visible) return;
          const isSelected = pNode.id === selectedNodeId;
          const isHovered = pNode.id === hoveredNodeId;
          const isSuspended = pNode.node.status === 'suspended';
          const isAltColor = isSelected || Boolean(pNode.node.freeAccess) || idx % 3 === 1;

          const pinColor = isSuspended
            ? '#F43F5E'
            : isSelected
            ? palette.secondary
            : isAltColor
            ? palette.secondary
            : palette.primary;

          drawLocationPin(pNode.x, pNode.y, pinColor, pNode.scale, isSelected || isHovered);

          if (isSelected || isHovered) {
            const label = `${pNode.name} · ${pNode.cityLabel.split(' ')[0]}`;
            ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
            const textW = ctx.measureText(label).width;
            const bx = Math.min(width - textW - 18, Math.max(8, pNode.x + 11));
            const by = Math.max(12, pNode.y - 26);

            ctx.fillStyle = 'rgba(5, 8, 13, 0.92)';
            ctx.strokeStyle = isSelected ? palette.secondary : palette.primary;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(bx, by, textW + 12, 18, 3);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = isSelected ? palette.secondary : palette.primary;
            ctx.fillText(label, bx + 6, by + 12.5);
          }
        });

      ctx.restore();
      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animationFrameId);
  }, [nodes, selectedNodeId, hoveredNodeId, autoRotate, themeId]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDraggingRef.current = true;
    targetRotYRef.current = null;
    targetRotXRef.current = null;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      rotY: rotYRef.current,
      rotX: rotXRef.current,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (isDraggingRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      rotYRef.current = dragStartRef.current.rotY + dx * 0.007;
      rotXRef.current = Math.max(-1.05, Math.min(1.05, dragStartRef.current.rotX + dy * 0.007));
      return;
    }

    let foundHover: string | null = null;
    for (const pNode of projectedNodesRef.current) {
      if (!pNode.visible) continue;
      const dist = Math.hypot(mx - pNode.x, my - (pNode.y - 10));
      if (dist <= 18) {
        foundHover = pNode.id;
        break;
      }
    }
    if (foundHover !== hoveredNodeId) {
      setHoveredNodeId(foundHover);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const movedDist = Math.hypot(
      e.clientX - dragStartRef.current.x,
      e.clientY - dragStartRef.current.y
    );
    isDraggingRef.current = false;

    if (movedDist < 6) {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      for (const pNode of projectedNodesRef.current) {
        if (!pNode.visible) continue;
        const dist = Math.hypot(mx - pNode.x, my - (pNode.y - 10));
        if (dist <= 20) {
          onSelectNode(pNode.id);
          break;
        }
      }
    }
  };

  return (
    <div className="relative w-full h-full min-h-[260px] sm:min-h-[360px] flex flex-col justify-between select-none bg-[#05080D]">
      {/* Subtle Top Corner Controls */}
      <div className="absolute top-2.5 left-3 right-3 z-10 flex items-center justify-between pointer-events-none gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] font-mono text-slate-400 min-w-0">
          <span className="w-2 h-2 rounded-full bg-[#00E599] shadow-[0_0_8px_#00E599] animate-pulse shrink-0" />
          <span className="text-slate-200 font-bold tracking-wider truncate">
            GLOBAL_NODE_MAP // LIVE
          </span>
        </div>

        <button
          type="button"
          onClick={() => setAutoRotate((prev) => !prev)}
          className={`pointer-events-auto px-2 py-0.5 rounded text-[10px] font-mono border transition-colors flex items-center gap-1 cursor-pointer shrink-0 ${
            autoRotate
              ? 'bg-[#00E599]/10 text-[#00E599] border-[#00E599]/30'
              : 'bg-[#0A1118] text-slate-400 border-[#142830] hover:text-slate-200'
          }`}
        >
          <RefreshCw className={`w-2.5 h-2.5 ${autoRotate ? 'animate-spin' : ''}`} />
          {autoRotate ? 'ROTATE:ON' : 'ROTATE:OFF'}
        </button>
      </div>

      {/* Interactive 3D Continental Globe Canvas with Flowing Blurred Background Code */}
      <div className="relative flex-1 w-full min-h-[260px] sm:min-h-[340px] flex items-center justify-center">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            isDraggingRef.current = false;
            setHoveredNodeId(null);
          }}
          className={`w-full h-full min-h-[260px] sm:min-h-[340px] touch-none ${
            hoveredNodeId ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
          }`}
        />
      </div>
    </div>
  );
};
