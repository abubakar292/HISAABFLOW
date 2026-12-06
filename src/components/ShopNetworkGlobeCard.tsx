import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  Database,
  Globe,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Store,
} from 'lucide-react';

export interface GlobeShopNode {
  id: string;
  shopName: string;
  ownerName: string;
  ownerEmail: string;
  status: 'active' | 'suspended';
  bytesUsed: number;
  recordsCount: number;
  isFreeAccess: boolean;
  subscriptionStatus: string;
  autoBackupEnabled?: boolean;
}

interface ShopNetworkGlobeCardProps {
  shops: GlobeShopNode[];
  selectedShopId: string | null;
  onSelectShop: (shopId: string) => void;
  totalDbBytes: number;
  totalDbRecords: number;
  onToggleFreeAccess?: (shopId: string) => void;
  onBackupShop?: (shopId: string) => void;
  onToggleStatus?: (shopId: string) => void;
  busyShopId?: string | null;
  backingUpShopId?: string | null;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0.0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

// Deterministic spherical coordinates (lat, lon) per shop so pins distribute evenly around the 3D globe
function getShopSphericalAngles(index: number, total: number): { lat: number; lon: number } {
  if (index === 0) {
    // Master Cloud Core near prime meridian
    return { lat: 0.22, lon: 0.4 };
  }
  const goldenRatio = (1 + Math.sqrt(5)) / 2;
  const i = index + 0.5;
  const n = Math.max(total + 1, 6);
  const phi = Math.acos(1 - (2 * i) / (n + 2)); // 0..PI
  const lat = Math.PI / 2 - phi; // -PI/2..PI/2
  const lon = ((2 * Math.PI * index) / goldenRatio) % (Math.PI * 2);
  return { lat: lat * 0.78, lon };
}

export const ShopNetworkGlobeCard: React.FC<ShopNetworkGlobeCardProps> = ({
  shops,
  selectedShopId,
  onSelectShop,
  totalDbBytes,
  totalDbRecords,
  onToggleFreeAccess,
  onBackupShop,
  onToggleStatus,
  busyShopId,
  backingUpShopId,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Interactive 3D rotation angles & drag state
  const rotationRef = useRef<{ yaw: number; pitch: number; autoRotate: boolean }>({
    yaw: 0.35,
    pitch: 0.18,
    autoRotate: true,
  });
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startYaw: number;
    startPitch: number;
    moved: boolean;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    startYaw: 0,
    startPitch: 0,
    moved: false,
  });

  // Screen positions of rendered 3D shop pins for click/tap hit-testing
  const renderedPinsRef = useRef<
    {
      id: string;
      x: number;
      y: number;
      z: number;
      radius: number;
    }[]
  >([]);

  const [hoveredShopId, setHoveredShopId] = useState<string | null>(null);

  const selectedShop = useMemo(() => {
    if (selectedShopId) {
      const found = shops.find((s) => s.id === selectedShopId);
      if (found) return found;
    }
    return shops[0] || null;
  }, [shops, selectedShopId]);

  // Subtle flowing code stream lines rendered softly in the card background behind the 3D globe
  const flowingCodeColumns = useMemo(() => {
    const baseSnippets = [
      `const cloudCore = HisaabFlow.connect3DGlobe({ region: "asia-south1" });`,
      `await supabase.from("shops").select("id, shopName, storageBytes");`,
      `function verifyRealtimeSync(nodeId, checksum) { return checksum === "OK"; }`,
      `stream.on("pos_transaction", (tx) => replicateToMasterDrive(tx));`,
      `const tlsCipher = "TLS_AES_256_GCM_SHA384"; // Verified Cloud Tunnel`,
      `export async function syncTenantLedger(shopId, recordsCount) {`,
      `  const snapshot = await packEncryptedPayload(shopId);`,
      `  return masterVault.commit(snapshot, { status: 200 });`,
      `}`,
    ];

    const dynamicLines = shops.map(
      (s, i) =>
        `node[${String(i + 1).padStart(2, '0')}] :: "${s.shopName}" -> ${formatBytes(
          s.bytesUsed
        )} (${s.recordsCount} recs) [${s.status.toUpperCase()}]`
    );

    const combined = [...baseSnippets, ...dynamicLines, ...baseSnippets, ...dynamicLines];
    return [
      combined,
      [...dynamicLines, ...baseSnippets, ...dynamicLines],
      [...baseSnippets.slice(3), ...dynamicLines, ...baseSnippets.slice(0, 4)],
    ];
  }, [shops]);

  // Precompute static 3D surface dots for continent-style sphere texture
  const surfaceDots = useMemo(() => {
    const dots: { lat: number; lon: number }[] = [];
    const totalDots = 240;
    const golden = (1 + Math.sqrt(5)) / 2;
    for (let i = 0; i < totalDots; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / totalDots);
      const lat = Math.PI / 2 - phi;
      const lon = (2 * Math.PI * i) / golden;
      dots.push({ lat, lon });
    }
    return dots;
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animFrameId: number;
    let pulseTick = 0;

    const project3D = (
      lat: number,
      lon: number,
      radius: number,
      cx: number,
      cy: number,
      yaw: number,
      pitch: number
    ) => {
      const cosLat = Math.cos(lat);
      const sinLat = Math.sin(lat);
      const cosLon = Math.cos(lon + yaw);
      const sinLon = Math.sin(lon + yaw);

      // 3D Cartesian coordinates on unit sphere
      const x0 = cosLat * sinLon;
      const y0 = sinLat;
      const z0 = cosLat * cosLon;

      // Apply pitch tilt around X-axis
      const cosPitch = Math.cos(pitch);
      const sinPitch = Math.sin(pitch);
      const y1 = y0 * cosPitch - z0 * sinPitch;
      const z1 = y0 * sinPitch + z0 * cosPitch;

      // Perspective factor
      const perspective = 1 + z1 * 0.14;

      return {
        x: cx + x0 * radius * perspective,
        y: cy - y1 * radius * perspective,
        z: z1, // > 0 is front hemisphere, < 0 is back hemisphere
      };
    };

    const renderFrame = () => {
      pulseTick += 0.035;
      if (rotationRef.current.autoRotate && !dragRef.current.active) {
        rotationRef.current.yaw += 0.0045;
      }

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        animFrameId = requestAnimationFrame(renderFrame);
        return;
      }

      if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = h * 0.51;
      const globeRadius = Math.min(w, h) * 0.37;
      const { yaw, pitch } = rotationRef.current;

      // 1. Outer Royal Plum & Lavender Atmospheric Halo
      const outerHalo = ctx.createRadialGradient(
        cx,
        cy,
        globeRadius * 0.65,
        cx,
        cy,
        globeRadius * 1.42
      );
      outerHalo.addColorStop(0, 'rgba(139, 92, 246, 0.24)');
      outerHalo.addColorStop(0.55, 'rgba(82, 45, 96, 0.16)');
      outerHalo.addColorStop(1, 'rgba(28, 13, 38, 0)');
      ctx.fillStyle = outerHalo;
      ctx.beginPath();
      ctx.arc(cx, cy, globeRadius * 1.42, 0, Math.PI * 2);
      ctx.fill();

      // 2. 3D Sphere Core Body with Specular Highlight
      const sphereGrad = ctx.createRadialGradient(
        cx - globeRadius * 0.32,
        cy - globeRadius * 0.32,
        globeRadius * 0.08,
        cx,
        cy,
        globeRadius
      );
      sphereGrad.addColorStop(0, 'rgba(118, 68, 138, 0.55)');
      sphereGrad.addColorStop(0.55, 'rgba(56, 26, 72, 0.78)');
      sphereGrad.addColorStop(1, 'rgba(22, 10, 32, 0.94)');

      ctx.fillStyle = sphereGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, globeRadius, 0, Math.PI * 2);
      ctx.fill();

      // Crisp Rim Light around Sphere
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, globeRadius, 0, Math.PI * 2);
      ctx.stroke();

      // 3. Latitude & Longitude 3D Wireframe Rings
      ctx.lineWidth = 0.85;
      const latLines = [-0.9, -0.45, 0, 0.45, 0.9];
      for (const lat of latLines) {
        ctx.beginPath();
        let started = false;
        for (let step = 0; step <= 60; step++) {
          const lon = (step / 60) * Math.PI * 2;
          const pt = project3D(lat, lon, globeRadius, cx, cy, yaw, pitch);
          if (pt.z > -0.15) {
            if (!started) {
              ctx.moveTo(pt.x, pt.y);
              started = true;
            } else {
              ctx.lineTo(pt.x, pt.y);
            }
          } else {
            started = false;
          }
        }
        ctx.strokeStyle = lat === 0 ? 'rgba(216, 180, 254, 0.28)' : 'rgba(168, 85, 247, 0.14)';
        ctx.stroke();
      }

      const lonCount = 10;
      for (let l = 0; l < lonCount; l++) {
        const lon = (l / lonCount) * Math.PI * 2;
        ctx.beginPath();
        let started = false;
        for (let step = 0; step <= 48; step++) {
          const lat = -Math.PI / 2 + (step / 48) * Math.PI;
          const pt = project3D(lat, lon, globeRadius, cx, cy, yaw, pitch);
          if (pt.z > -0.1) {
            if (!started) {
              ctx.moveTo(pt.x, pt.y);
              started = true;
            } else {
              ctx.lineTo(pt.x, pt.y);
            }
          } else {
            started = false;
          }
        }
        ctx.strokeStyle = 'rgba(168, 85, 247, 0.14)';
        ctx.stroke();
      }

      // 4. 3D Surface Fibonacci Dots (Continent / Grid Texture)
      for (const dot of surfaceDots) {
        const pt = project3D(dot.lat, dot.lon, globeRadius, cx, cy, yaw, pitch);
        if (pt.z > -0.1) {
          const alpha = Math.max(0.06, (pt.z + 0.2) * 0.35);
          ctx.fillStyle = `rgba(216, 180, 254, ${alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.z > 0.4 ? 1.5 : 1.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 5. Project all Shop Nodes in 3D and Depth-Sort (Back to Front)
      const projectedShops = shops.map((shop, idx) => {
        const angles = getShopSphericalAngles(idx, shops.length);
        const pt = project3D(angles.lat, angles.lon, globeRadius, cx, cy, yaw, pitch);
        return {
          shop,
          idx,
          angles,
          ...pt,
        };
      });

      // Draw curved 3D telemetry arcs from Master Cloud Core (index 0) to every active shop
      const coreNode = projectedShops[0];
      if (coreNode) {
        projectedShops.slice(1).forEach((target) => {
          if (coreNode.z < -0.35 && target.z < -0.35) return;
          const midX = (coreNode.x + target.x) * 0.5;
          const midY = (coreNode.y + target.y) * 0.5 - 22;

          ctx.save();
          ctx.beginPath();
          ctx.moveTo(coreNode.x, coreNode.y);
          ctx.quadraticCurveTo(midX, midY, target.x, target.y);
          const isTargetSelected = target.shop.id === selectedShop?.id;
          ctx.strokeStyle = isTargetSelected
            ? 'rgba(16, 185, 129, 0.72)'
            : 'rgba(216, 180, 254, 0.26)';
          ctx.lineWidth = isTargetSelected ? 1.8 : 1.0;
          ctx.stroke();

          // Travelling data packet along the arc
          const t = (pulseTick * 0.55 + target.idx * 0.23) % 1;
          const invT = 1 - t;
          const px = invT * invT * coreNode.x + 2 * invT * t * midX + t * t * target.x;
          const py = invT * invT * coreNode.y + 2 * invT * t * midY + t * t * target.y;
          ctx.fillStyle = isTargetSelected ? '#10B981' : '#E9D5FF';
          ctx.beginPath();
          ctx.arc(px, py, isTargetSelected ? 2.6 : 1.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        });
      }

      // Sort back-to-front so front hemisphere shop badges draw cleanly on top
      const sortedNodes = [...projectedShops].sort((a, b) => a.z - b.z);
      const nextHitPins: { id: string; x: number; y: number; z: number; radius: number }[] = [];

      sortedNodes.forEach((node) => {
        const isFront = node.z >= -0.08;
        const isSelected = node.shop.id === selectedShop?.id;
        const isHovered = node.shop.id === hoveredShopId;
        const isSuspended = node.shop.status === 'suspended';

        const dotColor = isSuspended
          ? '#F43F5E' // Rose
          : node.shop.isFreeAccess
          ? '#38BDF8' // Sky Blue
          : '#10B981'; // Emerald

        const baseRadius = isSelected ? 6.5 : isHovered ? 5.5 : isFront ? 4.5 : 2.8;
        const opacity = isFront ? 1 : 0.32;

        ctx.save();
        ctx.globalAlpha = opacity;

        // Pulse ring for selected or front active shops
        if (isFront && (isSelected || isHovered)) {
          const ringRadius = baseRadius + 5 + Math.sin(pulseTick * 2.2) * 2.5;
          ctx.strokeStyle = isSelected ? '#10B981' : '#E9D5FF';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(node.x, node.y, ringRadius, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Outer glow
        const pinGlow = ctx.createRadialGradient(
          node.x,
          node.y,
          1,
          node.x,
          node.y,
          baseRadius * 2.6
        );
        pinGlow.addColorStop(0, dotColor);
        pinGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = pinGlow;
        ctx.beginPath();
        ctx.arc(node.x, node.y, baseRadius * 2.6, 0, Math.PI * 2);
        ctx.fill();

        // Solid 3D pin core
        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(node.x, node.y, baseRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = isSelected ? 2 : 1.2;
        ctx.stroke();

        // Floating Clean Pill Label for front-hemisphere shops (or selected shop)
        if (isFront || isSelected) {
          const shortTitle =
            node.shop.shopName.length > 16
              ? node.shop.shopName.slice(0, 15) + '…'
              : node.shop.shopName;
          const dataBadge = formatBytes(node.shop.bytesUsed);
          const labelText = `${shortTitle} • ${dataBadge}`;

          ctx.font = `${isSelected ? '700' : '600'} 10.5px Inter, system-ui, sans-serif`;
          const textWidth = ctx.measureText(labelText).width;
          const pillW = textWidth + 16;
          const pillH = 20;
          const pillX = node.x + baseRadius + 6;
          const pillY = node.y - pillH / 2;

          // Glass pill background
          ctx.fillStyle = isSelected
            ? 'rgba(82, 45, 96, 0.94)'
            : 'rgba(24, 12, 34, 0.82)';
          ctx.strokeStyle = isSelected
            ? 'rgba(16, 185, 129, 0.85)'
            : 'rgba(192, 132, 252, 0.35)';
          ctx.lineWidth = isSelected ? 1.4 : 1;

          ctx.beginPath();
          ctx.roundRect(pillX, pillY, pillW, pillH, 10);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.textBaseline = 'middle';
          ctx.fillText(labelText, pillX + 8, pillY + pillH / 2 + 0.5);
        }

        ctx.restore();

        nextHitPins.push({
          id: node.shop.id,
          x: node.x,
          y: node.y,
          z: node.z,
          radius: Math.max(16, baseRadius + 10),
        });
      });

      renderedPinsRef.current = nextHitPins;
      ctx.restore();

      animFrameId = requestAnimationFrame(renderFrame);
    };

    animFrameId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(animFrameId);
  }, [shops, selectedShop, hoveredShopId, surfaceDots]);

  // Pointer interaction handlers for smooth 3D drag-to-rotate + pin click selection
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startYaw: rotationRef.current.yaw,
      startPitch: rotationRef.current.pitch,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;

    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        dragRef.current.moved = true;
      }
      rotationRef.current.yaw = dragRef.current.startYaw + dx * 0.008;
      rotationRef.current.pitch = Math.max(
        -0.75,
        Math.min(0.75, dragRef.current.startPitch + dy * 0.006)
      );
      return;
    }

    // Hover hit test
    let bestPin: string | null = null;
    let bestZ = -999;
    for (const pin of renderedPinsRef.current) {
      const dist = Math.hypot(localX - pin.x, localY - pin.y);
      if (dist <= pin.radius && pin.z >= bestZ) {
        bestZ = pin.z;
        bestPin = pin.id;
      }
    }
    setHoveredShopId(bestPin);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;

    if (!wasMoved && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;

      let clickedPinId: string | null = null;
      let bestZ = -999;
      for (const pin of renderedPinsRef.current) {
        const dist = Math.hypot(localX - pin.x, localY - pin.y);
        if (dist <= pin.radius && pin.z >= bestZ) {
          bestZ = pin.z;
          clickedPinId = pin.id;
        }
      }

      if (clickedPinId) {
        onSelectShop(clickedPinId);
      }
    }
  };

  const isSelectedOwner =
    (selectedShop?.ownerEmail || '').toLowerCase() === 'threadsandtailsshop@gmail.com';

  return (
    <div className="relative rounded-2xl overflow-hidden shadow-card border border-[#522D60]/20 bg-gradient-to-br from-[#1B0C24] via-[#2B1438] to-[#13081C] text-white">
      {/* ── SUBTLE FLOWING CODE BACKDROP BEHIND THE 3D GLOBE ── */}
      <style>{`
        @keyframes hfCodeFlowUp {
          0% { transform: translateY(0%); }
          100% { transform: translateY(-50%); }
        }
      `}</style>
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 overflow-hidden opacity-[0.14]"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 px-6 py-4 font-mono text-[10px] leading-relaxed text-purple-200">
          {flowingCodeColumns.map((col, colIdx) => (
            <div
              key={colIdx}
              className="space-y-1.5 whitespace-nowrap"
              style={{
                animation: `hfCodeFlowUp ${26 + colIdx * 6}s linear infinite`,
              }}
            >
              {col.map((line, lineIdx) => (
                <div key={lineIdx} className="truncate">
                  {line}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Radial soft vignette so the 3D Globe pops cleanly in the center */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_38%_50%,rgba(139,92,246,0.14),rgba(19,8,28,0.72)_78%)]"
      />

      {/* ── FOREGROUND CONTENT: 3D SHOP GLOBE + SELECTED SHOP INSPECTOR CARD ── */}
      <div className="relative z-10 p-4 sm:p-6">
        {/* Top Bar inside Showcase Card */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5 text-purple-200" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-extrabold text-white tracking-tight">
                  HisaabFlow 3D Live Shop Network Globe
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  {shops.length} Live Nodes
                </span>
              </div>
              <p className="text-[11px] text-purple-200/75">
                Drag to rotate the 3D globe or click any shop pin to inspect live storage &amp; cloud status.
              </p>
            </div>
          </div>

          {/* Legend Pills */}
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-purple-100/80">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#10B981]" />
              Active Paid/Trial
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-400 shadow-[0_0_8px_#38BDF8]" />
              Free Access
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-400 shadow-[0_0_8px_#F43F5E]" />
              Suspended
            </span>
          </div>
        </div>

        {/* Main 2-Column Showcase Grid: 3D Globe on Left, Clean Selected Shop Card on Right */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-center pt-3">
          {/* 3D Interactive Canvas */}
          <div className="lg:col-span-7 flex flex-col items-center">
            <div className="relative w-full h-[250px] sm:h-[320px] flex items-center justify-center">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                className="w-full h-full cursor-grab active:cursor-grabbing touch-none"
              />
            </div>

            {/* Clean Responsive Total Network Pill */}
            <div className="w-full sm:w-auto mt-1 sm:mt-0 px-3.5 py-2 rounded-xl bg-white/10 backdrop-blur-md border border-white/15 text-[11px] flex items-center justify-center sm:justify-start gap-2 text-purple-100">
              <Database className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <span className="truncate">
                Total Network: <strong className="text-white">{formatBytes(totalDbBytes)}</strong> (
                {totalDbRecords.toLocaleString()} records)
              </span>
            </div>
          </div>

          {/* Right: Selected Shop Live Inspector Card */}
          <div className="lg:col-span-5">
            {selectedShop ? (
              <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center font-extrabold text-sm text-white shrink-0">
                      <Store className="w-5 h-5 text-purple-200" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-purple-200/80 block">
                        Selected Globe Pin
                      </span>
                      <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                        {selectedShop.shopName}
                      </h3>
                      <p className="text-xs text-purple-200/80 truncate">
                        {selectedShop.ownerEmail}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold border shrink-0 whitespace-nowrap ${
                      selectedShop.status === 'suspended'
                        ? 'bg-rose-500/20 text-rose-200 border-rose-400/30'
                        : selectedShop.isFreeAccess
                        ? 'bg-sky-500/20 text-sky-200 border-sky-400/30'
                        : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30'
                    }`}
                  >
                    {selectedShop.status === 'suspended'
                      ? 'Suspended'
                      : selectedShop.isFreeAccess
                      ? 'Free Access'
                      : selectedShop.subscriptionStatus.toUpperCase()}
                  </span>
                </div>

                {/* Live Shop Metrics Grid */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-black/25 border border-white/10">
                    <span className="text-[10px] text-purple-200/70 font-semibold block">
                      Shop Data Size
                    </span>
                    <span className="text-sm sm:text-base font-black text-white tabular-nums">
                      {formatBytes(selectedShop.bytesUsed)}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-black/25 border border-white/10">
                    <span className="text-[10px] text-purple-200/70 font-semibold block">
                      Synced Records
                    </span>
                    <span className="text-sm sm:text-base font-black text-white tabular-nums">
                      {selectedShop.recordsCount.toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* Quick Shop Selector Chips */}
                <div className="space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-purple-200/70 block">
                    Jump to Shop on 3D Globe
                  </span>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                    {shops.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => onSelectShop(s.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer truncate max-w-[165px] border ${
                          s.id === selectedShop.id
                            ? 'bg-white text-[#522D60] border-white shadow-xs'
                            : 'bg-white/10 hover:bg-white/20 text-purple-100 border-white/15'
                        }`}
                      >
                        {s.shopName}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quick Actions for Selected Shop (Responsive Grid — Never Squeezes on Mobile/Tablet) */}
                {isSelectedOwner ? (
                  <div className="pt-2 border-t border-white/10 flex items-center gap-2 text-xs text-emerald-300 font-bold">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>Master Super Admin Account (Protected)</span>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {onToggleFreeAccess && (
                      <button
                        type="button"
                        disabled={busyShopId === selectedShop.id}
                        onClick={() => onToggleFreeAccess(selectedShop.id)}
                        className="w-full py-2.5 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 text-xs font-bold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        {selectedShop.isFreeAccess ? 'Switch to Paid' : 'Set Free Access'}
                      </button>
                    )}

                    {onBackupShop && (
                      <button
                        type="button"
                        disabled={backingUpShopId === selectedShop.id}
                        onClick={() => onBackupShop(selectedShop.id)}
                        className="w-full py-2.5 px-3 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-200 border border-emerald-400/30 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <Cloud className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {backingUpShopId === selectedShop.id
                            ? 'Saving...'
                            : selectedShop.autoBackupEnabled
                            ? 'Auto-Synced'
                            : 'Backup Now'}
                        </span>
                      </button>
                    )}

                    {onToggleStatus && (
                      <button
                        type="button"
                        onClick={() => onToggleStatus(selectedShop.id)}
                        className="w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-purple-100 border border-white/15 text-xs font-bold transition-all cursor-pointer whitespace-nowrap"
                      >
                        {selectedShop.status === 'active' ? 'Suspend Shop' : 'Activate Shop'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-6 text-center text-xs text-purple-200">
                No shops registered yet.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
