import { supabase } from './supabase';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AIDriverCandidate {
  driverId: string;
  driverName: string;
  vehicleCategory: string;
  vehicleType: string;
  vehiclePlate: string;
  rating: number;
  distanceMiles: number;
  status: string;
  score: number;           // 0–100
  reasons: string[];
}

export interface AIBatchSuggestion {
  shipmentIds: string[];
  shipmentNumbers: string[];
  reason: string;
  estimatedSavingsMiles: number;
}

export interface AIRouteStop {
  address: string;
  customerName: string;
  orderNumber: string;
  shipmentId: string;
}

export interface AIDispatchRecommendation {
  id?: string;                     // populated after saving to DB
  shipmentId: string | null;
  shipmentNumber: string;
  orderNumber: string;
  recommendedDriver: AIDriverCandidate | null;
  confidenceScore: number;         // 0–100
  estimatedEtaMinutes: number;
  estimatedRouteMinutes: number;
  estimatedMileage: number;
  suggestedRouteOrder: AIRouteStop[];
  recommendationReasons: string[];
  alternativeDrivers: AIDriverCandidate[];
  batchSuggestions: AIBatchSuggestion[];
}

export interface ShipmentInput {
  id: string;
  shipmentNumber: string;
  orderNumber: string;
  pickupAddress: string;
  deliveryAddress: string;
  priority?: string;
  weight?: number;
  packageSize?: string;
  vehicleType?: string;
  revenue?: number;
}

export interface DriverInput {
  id: string;
  name: string;
  vehicleCategory: string;
  vehicleType: string;
  vehiclePlate: string;
  rating: number;
  distanceMiles: number;
  status: string;
  totalDeliveries?: number;
}

export interface HubInput {
  id: string;
  name: string;
  lat: number;
  lng: number;
  code: string;
}

// ── Scoring weights ───────────────────────────────────────────────────────────

const W = {
  proximity:     35,   // Distance from pickup (most important)
  availability:  25,   // Online/available status
  rating:        15,   // Driver rating
  vehicleMatch:  15,   // Vehicle capacity match
  experience:    10,   // Delivery count experience
};

const VEHICLE_TIER: Record<string, number> = {
  sedan: 0, suv: 1, van: 2, truck: 3,
};

// ── Core scoring ──────────────────────────────────────────────────────────────

function scoreDriver(
  driver: DriverInput,
  shipment: ShipmentInput,
  allDrivers: DriverInput[],
): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let total = 0;

  // 1. Proximity (35 pts) — inverse linear: 0 mi = 35pts, 20+ mi = 0pts
  const maxDist = 20;
  const proxScore = Math.max(0, (1 - driver.distanceMiles / maxDist)) * W.proximity;
  total += proxScore;
  if (driver.distanceMiles <= 1) reasons.push(`Only ${driver.distanceMiles.toFixed(1)} mi away — closest driver`);
  else if (driver.distanceMiles <= 3) reasons.push(`${driver.distanceMiles.toFixed(1)} mi away — very close`);
  else if (driver.distanceMiles <= 8) reasons.push(`${driver.distanceMiles.toFixed(1)} mi away — reasonable distance`);

  // 2. Availability (25 pts)
  if (driver.status === 'online') {
    total += W.availability;
    reasons.push('Currently online and available');
  } else if (driver.status === 'busy') {
    total += W.availability * 0.3;
    reasons.push('Busy — may finish current delivery soon');
  } else {
    reasons.push('Currently offline');
  }

  // 3. Rating (15 pts)
  if (driver.rating >= 4.8) {
    total += W.rating;
    reasons.push(`Excellent rating (${driver.rating.toFixed(1)}★)`);
  } else if (driver.rating >= 4.5) {
    total += W.rating * 0.8;
    reasons.push(`Good rating (${driver.rating.toFixed(1)}★)`);
  } else if (driver.rating >= 4.0) {
    total += W.rating * 0.6;
  } else if (driver.rating > 0) {
    total += W.rating * 0.3;
  }

  // 4. Vehicle match (15 pts)
  const required = shipment.vehicleType?.toLowerCase() ?? '';
  const driverTier = VEHICLE_TIER[driver.vehicleCategory] ?? 0;
  const requiredTier = VEHICLE_TIER[required] ?? 0;
  if (!required || driverTier >= requiredTier) {
    total += W.vehicleMatch;
    if (required && driver.vehicleCategory === required) {
      reasons.push(`Perfect vehicle match (${driver.vehicleCategory})`);
    } else if (driverTier > requiredTier) {
      reasons.push(`${driver.vehicleCategory} exceeds required capacity`);
    }
  } else {
    reasons.push(`Vehicle (${driver.vehicleCategory}) may not meet capacity`);
  }

  // 5. Experience (10 pts)
  const maxExp = Math.max(...allDrivers.map(d => d.totalDeliveries ?? 0), 1);
  const expRatio = (driver.totalDeliveries ?? 0) / maxExp;
  total += expRatio * W.experience;
  if ((driver.totalDeliveries ?? 0) > 300) reasons.push(`Highly experienced (${driver.totalDeliveries} deliveries)`);
  else if ((driver.totalDeliveries ?? 0) > 100) reasons.push(`Experienced driver (${driver.totalDeliveries} deliveries)`);

  // Priority boost
  if (shipment.priority === 'rush' || shipment.priority === 'urgent') {
    if (driver.status === 'online' && driver.distanceMiles <= 3) {
      total = Math.min(100, total * 1.1);
      reasons.push('Urgency boost — driver is close and available');
    }
  }

  return { score: Math.round(Math.min(100, total)), reasons };
}

// Estimate ETA in minutes based on distance (avg 25 mph city driving)
function estimateEta(distMiles: number): number {
  return Math.round((distMiles / 25) * 60) + 5; // +5 min for pickup
}

// Estimate route time for multi-stop
function estimateRouteMinutes(stops: AIRouteStop[]): number {
  if (stops.length === 0) return 0;
  const drivingMins = stops.length * 15; // avg 15 min per stop driving
  const dwellMins   = stops.length * 8;  // avg 8 min per stop for delivery
  return drivingMins + dwellMins;
}

// Detect shipments that could be batched (same direction heuristic)
function detectBatchOpportunities(
  targetShipment: ShipmentInput,
  otherShipments: ShipmentInput[],
): AIBatchSuggestion[] {
  const suggestions: AIBatchSuggestion[] = [];

  // Simple heuristic: if delivery addresses share the same city/area keyword
  const targetArea = extractArea(targetShipment.deliveryAddress);

  const sameArea = otherShipments.filter(s => {
    if (s.id === targetShipment.id) return false;
    const area = extractArea(s.deliveryAddress);
    return area && targetArea && area === targetArea;
  });

  if (sameArea.length > 0) {
    const savings = sameArea.length * 3; // rough 3 mi savings per combined stop
    suggestions.push({
      shipmentIds: [targetShipment.id, ...sameArea.map(s => s.id)],
      shipmentNumbers: [targetShipment.shipmentNumber, ...sameArea.map(s => s.shipmentNumber)],
      reason: `${sameArea.length + 1} deliveries heading to ${targetArea} — combine into one route`,
      estimatedSavingsMiles: savings,
    });
  }

  return suggestions;
}

function extractArea(address: string): string {
  if (!address) return '';
  const parts = address.split(',');
  return (parts[1] ?? parts[0] ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

// ── Main recommendation function ──────────────────────────────────────────────

export function generateRecommendation(
  shipment: ShipmentInput,
  drivers: DriverInput[],
  otherShipments: ShipmentInput[] = [],
): AIDispatchRecommendation {
  const available = drivers.filter(d =>
    d.status === 'online' || d.status === 'busy'
  );

  if (available.length === 0) {
    return {
      shipmentId: shipment.id,
      shipmentNumber: shipment.shipmentNumber,
      orderNumber: shipment.orderNumber,
      recommendedDriver: null,
      confidenceScore: 0,
      estimatedEtaMinutes: 0,
      estimatedRouteMinutes: 0,
      estimatedMileage: 0,
      suggestedRouteOrder: [],
      recommendationReasons: ['No drivers currently available'],
      alternativeDrivers: [],
      batchSuggestions: [],
    };
  }

  const scored: AIDriverCandidate[] = available.map(d => {
    const { score, reasons } = scoreDriver(d, shipment, drivers);
    return {
      driverId: d.id,
      driverName: d.name,
      vehicleCategory: d.vehicleCategory,
      vehicleType: d.vehicleType,
      vehiclePlate: d.vehiclePlate,
      rating: d.rating,
      distanceMiles: d.distanceMiles,
      status: d.status,
      score,
      reasons,
    };
  }).sort((a, b) => b.score - a.score);

  const top = scored[0];
  const alts = scored.slice(1, 4);

  const etaMins = estimateEta(top.distanceMiles);
  const routeMins = etaMins + 20; // delivery time estimate
  const estimatedMileage = top.distanceMiles + 5; // pickup + delivery

  const routeOrder: AIRouteStop[] = [{
    address: shipment.deliveryAddress,
    customerName: '',
    orderNumber: shipment.orderNumber,
    shipmentId: shipment.id,
  }];

  const batchSuggestions = detectBatchOpportunities(shipment, otherShipments);

  const topReasons = [
    ...top.reasons.slice(0, 3),
    ...(batchSuggestions.length > 0 ? [`Batch opportunity: ${batchSuggestions[0].reason}`] : []),
  ];

  return {
    shipmentId: shipment.id,
    shipmentNumber: shipment.shipmentNumber,
    orderNumber: shipment.orderNumber,
    recommendedDriver: top,
    confidenceScore: top.score,
    estimatedEtaMinutes: etaMins,
    estimatedRouteMinutes: routeMins,
    estimatedMileage: parseFloat(estimatedMileage.toFixed(1)),
    suggestedRouteOrder: routeOrder,
    recommendationReasons: topReasons,
    alternativeDrivers: alts,
    batchSuggestions,
  };
}

// ── Route optimization for multiple shipments ─────────────────────────────────

export interface RouteOptimizationResult {
  groups: RouteGroup[];
  totalSavedMiles: number;
  totalSavedMinutes: number;
  recommendation: string;
}

export interface RouteGroup {
  stops: AIRouteStop[];
  suggestedDriver: AIDriverCandidate | null;
  estimatedMiles: number;
  estimatedMinutes: number;
  vehicleRequired: string;
  groupReason: string;
}

export function optimizeRoutes(
  shipments: ShipmentInput[],
  drivers: DriverInput[],
): RouteOptimizationResult {
  if (shipments.length === 0) {
    return { groups: [], totalSavedMiles: 0, totalSavedMinutes: 0, recommendation: 'No shipments to optimize' };
  }

  // Group by delivery area
  const areaMap = new Map<string, ShipmentInput[]>();
  for (const s of shipments) {
    const area = extractArea(s.deliveryAddress) || 'Other';
    const list = areaMap.get(area) ?? [];
    list.push(s);
    areaMap.set(area, list);
  }

  const groups: RouteGroup[] = [];
  let totalSavedMiles = 0;

  for (const [area, group] of areaMap) {
    const stops: AIRouteStop[] = group.map(s => ({
      address: s.deliveryAddress,
      customerName: '',
      orderNumber: s.orderNumber,
      shipmentId: s.id,
    }));

    // Determine vehicle needed based on total weight
    const totalWeight = group.reduce((sum, s) => sum + (s.weight ?? 0), 0);
    let vehicleRequired = 'sedan';
    if (totalWeight > 5000) vehicleRequired = 'truck';
    else if (totalWeight > 2000) vehicleRequired = 'van';
    else if (totalWeight > 600) vehicleRequired = 'suv';

    // Find best driver for this group
    const compatibleDrivers = drivers.filter(d => {
      const dTier = VEHICLE_TIER[d.vehicleCategory] ?? 0;
      const rTier = VEHICLE_TIER[vehicleRequired] ?? 0;
      return dTier >= rTier && d.status === 'online';
    });

    let suggestedDriver: AIDriverCandidate | null = null;
    if (compatibleDrivers.length > 0) {
      const fakeShipment = group[0];
      const scored = compatibleDrivers.map(d => {
        const { score, reasons } = scoreDriver(d, fakeShipment, drivers);
        return {
          driverId: d.id, driverName: d.name, vehicleCategory: d.vehicleCategory,
          vehicleType: d.vehicleType, vehiclePlate: d.vehiclePlate, rating: d.rating,
          distanceMiles: d.distanceMiles, status: d.status, score, reasons,
        };
      }).sort((a, b) => b.score - a.score);
      suggestedDriver = scored[0] ?? null;
    }

    const estMiles   = stops.length * 4 + (suggestedDriver?.distanceMiles ?? 5);
    const estMinutes = estimateRouteMinutes(stops);
    const savedVsIndividual = Math.max(0, (stops.length - 1) * 3);
    totalSavedMiles += savedVsIndividual;

    let groupReason = '';
    if (stops.length === 1) {
      groupReason = `Single delivery to ${area}`;
    } else {
      groupReason = `${stops.length} deliveries in ${area} — combine to save ~${savedVsIndividual} mi`;
    }

    groups.push({ stops, suggestedDriver, estimatedMiles: estMiles, estimatedMinutes: estMinutes, vehicleRequired, groupReason });
  }

  const totalSavedMinutes = Math.round(totalSavedMiles / 25 * 60);
  const multiStopGroups  = groups.filter(g => g.stops.length > 1);

  let recommendation = '';
  if (multiStopGroups.length > 0) {
    recommendation = `${multiStopGroups.length} batch route${multiStopGroups.length > 1 ? 's' : ''} suggested — saves ~${totalSavedMiles} mi and ~${totalSavedMinutes} min`;
  } else {
    recommendation = 'Shipments are spread across different areas — individual dispatch recommended';
  }

  return { groups, totalSavedMiles, totalSavedMinutes, recommendation };
}

// ── Persist recommendation to Supabase ───────────────────────────────────────

export async function saveRecommendation(
  rec: AIDispatchRecommendation,
  tenantId: string,
  createdBy: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from('ai_dispatch_decisions')
    .insert({
      tenant_id: tenantId,
      shipment_id: rec.shipmentId,
      shipment_number: rec.shipmentNumber,
      order_number: rec.orderNumber,
      recommended_driver_id: rec.recommendedDriver?.driverId ?? null,
      recommended_driver_name: rec.recommendedDriver?.driverName ?? null,
      confidence_score: rec.confidenceScore,
      estimated_eta_minutes: rec.estimatedEtaMinutes,
      estimated_route_minutes: rec.estimatedRouteMinutes,
      estimated_mileage: rec.estimatedMileage,
      suggested_route_order: rec.suggestedRouteOrder,
      recommendation_reasons: rec.recommendationReasons,
      alternative_drivers: rec.alternativeDrivers,
      batch_suggestions: rec.batchSuggestions,
      created_by: createdBy,
    })
    .select('id')
    .maybeSingle();

  if (error) { console.error('[saveRecommendation]', error); return null; }
  return data?.id ?? null;
}

export async function recordAcceptance(
  decisionId: string,
  accepted: boolean,
  driverName: string,
  driverId: string | null,
  acceptedBy: string,
): Promise<void> {
  await supabase
    .from('ai_dispatch_decisions')
    .update({
      was_accepted: accepted,
      accepted_driver_name: driverName,
      accepted_driver_id: driverId,
      accepted_by: acceptedBy,
      accepted_at: new Date().toISOString(),
    })
    .eq('id', decisionId);
}
