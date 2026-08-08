import { useEffect, useRef, useState } from 'react';
import { Navigation, Plus, Minus, Signal, CircleAlert as AlertCircle, Loader as Loader2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { loadGoogleMaps, hasGoogleMapsApiKey } from '../lib/googleMaps';

export type GpsDriverStatus = 'available' | 'delivering' | 'picking_up' | 'offline';

export interface GpsMapDriver {
  id: string;
  name: string;
  initials: string;
  status: GpsDriverStatus;
  lat: number;
  lng: number;
  vehicle?: string;
  heading?: number | null;
  speed?: number | null;    // m/s
  lastGpsAt?: string | null;
  etaMinutes?: number | null;
  distanceToPickup?: number | null; // miles
}

export interface GpsMapLocation {
  id: string;
  type: 'pickup' | 'delivery';
  lat: number;
  lng: number;
  label: string;
  driverId?: string;
}

export type RealtimeStatus = 'connecting' | 'live' | 'error';

export interface GoogleLiveMapProps {
  drivers: GpsMapDriver[];
  locations: GpsMapLocation[];
  selectedDriverId: string | null;
  onSelectDriver: (id: string | null) => void;
  center?: { lat: number; lng: number };
  zoom?: number;
  className?: string;
  realtimeStatus?: RealtimeStatus;
}

const STATUS_COLOR: Record<GpsDriverStatus, string> = {
  available: '#10b981',
  delivering: '#3b82f6',
  picking_up: '#f59e0b',
  offline: '#64748b',
};

const STATUS_LABEL: Record<GpsDriverStatus, string> = {
  available: 'Available',
  delivering: 'Delivering',
  picking_up: 'Picking Up',
  offline: 'Offline',
};

export default function GoogleLiveMap({
  drivers,
  locations,
  selectedDriverId,
  onSelectDriver,
  center,
  zoom = 11,
  className,
  realtimeStatus = 'connecting',
}: GoogleLiveMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markersRef = useRef<Map<string, google.maps.Marker>>(new Map());
  const locationMarkersRef = useRef<Map<string, google.maps.Marker>>(new Map());
  const infoWindowRef = useRef<google.maps.InfoWindow | null>(null);
  const routeRef = useRef<google.maps.Polyline | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapZoom, setMapZoom] = useState(zoom);

  // Initialize the map once
  useEffect(() => {
    if (!hasGoogleMapsApiKey()) {
      setMapError('Google Maps API key not configured. Add VITE_GOOGLE_MAPS_API_KEY to enable the live map.');
      return;
    }

    let cancelled = false;
    loadGoogleMaps()
      .then(() => {
        if (cancelled || !containerRef.current) return;

        const defaultCenter = center ?? { lat: 34.0522, lng: -118.2437 }; // LA

        const map = new google.maps.Map(containerRef.current, {
          center: defaultCenter,
          zoom,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          gestureHandling: 'greedy',
          styles: [
            { elementType: 'geometry', stylers: [{ color: '#0d1117' }] },
            { elementType: 'labels.text.stroke', stylers: [{ color: '#0d1117' }] },
            { elementType: 'labels.text.fill', stylers: [{ color: '#6b7280' }] },
            { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1e2836' }] },
            { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#4b5563' }] },
            { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0a0d14' }] },
            { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#3b4757' }] },
            { featureType: 'landscape', elementType: 'geometry', stylers: [{ color: '#0f1620' }] },
            { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#0f1620' }] },
            { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#4b5563' }] },
            { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#1e2836' }] },
            { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#1e2836' }] },
            { featureType: 'administrative.locality', elementType: 'labels.text.fill', stylers: [{ color: '#9ca3af' }] },
          ],
        });

        mapRef.current = map;
        infoWindowRef.current = new google.maps.InfoWindow();
        setMapReady(true);

        map.addListener('zoom_changed', () => setMapZoom(map.getZoom() ?? zoom));
      })
      .catch(err => {
        if (!cancelled) setMapError(err.message);
      });

    return () => {
      cancelled = true;
      markersRef.current.forEach(m => m.setMap(null));
      markersRef.current.clear();
      locationMarkersRef.current.forEach(m => m.setMap(null));
      locationMarkersRef.current.clear();
      if (routeRef.current) { routeRef.current.setMap(null); routeRef.current = null; }
      if (infoWindowRef.current) { infoWindowRef.current.close(); infoWindowRef.current = null; }
      mapRef.current = null;
      setMapReady(false);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update driver markers
  useEffect(() => {
    if (!mapReady || !mapRef.current || !infoWindowRef.current) return;
    const map = mapRef.current;
    const infoWindow = infoWindowRef.current;
    const existing = markersRef.current;

    // Remove markers for drivers no longer present
    for (const [id, marker] of existing) {
      if (!drivers.find(d => d.id === id)) {
        marker.setMap(null);
        existing.delete(id);
      }
    }

    for (const driver of drivers) {
      const color = STATUS_COLOR[driver.status];
      let marker = existing.get(driver.id);

      if (!marker) {
        marker = new google.maps.Marker({
          position: { lat: driver.lat, lng: driver.lng },
          map,
          title: driver.name,
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 9,
            fillColor: color,
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 2,
          },
        });
        existing.set(driver.id, marker);
        marker.addListener('click', () => {
          onSelectDriver(selectedDriverId === driver.id ? null : driver.id);
        });
      } else {
        marker.setPosition({ lat: driver.lat, lng: driver.lng });
        marker.setIcon({
          path: google.maps.SymbolPath.CIRCLE,
          scale: 9,
          fillColor: color,
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 2,
        });
      }

      // Info window content
      marker.addListener('click', () => {
        const speedMph = driver.speed != null ? (driver.speed * 2.23694).toFixed(1) : null;
        const lastGps = driver.lastGpsAt ? new Date(driver.lastGpsAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : null;
        const eta = driver.etaMinutes != null ? `${driver.etaMinutes} min` : null;
        const dist = driver.distanceToPickup != null ? `${driver.distanceToPickup.toFixed(1)} mi` : null;
        infoWindow.setContent(`
          <div style="font-family:system-ui;padding:6px 4px;min-width:160px">
            <div style="font-weight:700;font-size:13px;color:#f1f5f9;margin-bottom:4px">${driver.name}</div>
            <div style="font-size:11px;color:#94a3b8;margin-bottom:2px"><b>Status:</b> ${STATUS_LABEL[driver.status]}</div>
            ${dist ? `<div style="font-size:11px;color:#94a3b8;margin-bottom:2px"><b>Distance:</b> ${dist}</div>` : ''}
            ${eta ? `<div style="font-size:11px;color:#94a3b8;margin-bottom:2px"><b>ETA:</b> ${eta}</div>` : ''}
            ${speedMph ? `<div style="font-size:11px;color:#94a3b8;margin-bottom:2px"><b>Speed:</b> ${speedMph} mph</div>` : ''}
            ${lastGps ? `<div style="font-size:11px;color:#94a3b8"><b>Last GPS:</b> ${lastGps}</div>` : ''}
          </div>
        `);
        infoWindow.open(map, marker);
      });
    }
  }, [drivers, mapReady, selectedDriverId, onSelectDriver]);

  // Update location markers (pickup/delivery)
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current;
    const existing = locationMarkersRef.current;

    for (const [id, marker] of existing) {
      if (!locations.find(l => l.id === id)) {
        marker.setMap(null);
        existing.delete(id);
      }
    }

    for (const loc of locations) {
      let marker = existing.get(loc.id);
      if (!marker) {
        marker = new google.maps.Marker({
          position: { lat: loc.lat, lng: loc.lng },
          map,
          title: loc.label,
          icon: loc.type === 'pickup'
            ? { path: google.maps.SymbolPath.BACKWARD_CLOSED_ARROW, scale: 6, fillColor: '#10b981', fillOpacity: 1, strokeColor: '#ffffff', strokeWeight: 1 }
            : { path: google.maps.SymbolPath.CIRCLE, scale: 6, fillColor: '#64748b', fillOpacity: 1, strokeColor: '#ffffff', strokeWeight: 1 },
        });
        existing.set(loc.id, marker);
      } else {
        marker.setPosition({ lat: loc.lat, lng: loc.lng });
      }
    }
  }, [locations, mapReady]);

  // Draw route for selected driver: driver → pickup → delivery
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current;

    // Clear previous route
    if (routeRef.current) {
      routeRef.current.setMap(null);
      routeRef.current = null;
    }

    if (!selectedDriverId) return;

    const driver = drivers.find(d => d.id === selectedDriverId);
    if (!driver) return;

    const pickup = locations.find(l => l.type === 'pickup' && l.driverId === selectedDriverId);
    const delivery = locations.find(l => l.type === 'delivery' && l.driverId === selectedDriverId);

    const path: google.maps.LatLngLiteral[] = [{ lat: driver.lat, lng: driver.lng }];
    if (pickup) path.push({ lat: pickup.lat, lng: pickup.lng });
    if (delivery) path.push({ lat: delivery.lat, lng: delivery.lng });

    if (path.length < 2) return;

    routeRef.current = new google.maps.Polyline({
      path,
      geodesic: true,
      strokeColor: '#3b82f6',
      strokeOpacity: 0.7,
      strokeWeight: 3,
    });
    routeRef.current.setMap(map);
  }, [selectedDriverId, drivers, locations, mapReady]);

  // Center on selected driver
  useEffect(() => {
    if (!mapReady || !mapRef.current || !selectedDriverId) return;
    const driver = drivers.find(d => d.id === selectedDriverId);
    if (driver) {
      mapRef.current.panTo({ lat: driver.lat, lng: driver.lng });
    }
  }, [selectedDriverId, drivers, mapReady]);

  function handleZoomIn() {
    if (mapRef.current) mapRef.current.setZoom((mapRef.current.getZoom() ?? zoom) + 1);
  }
  function handleZoomOut() {
    if (mapRef.current) mapRef.current.setZoom((mapRef.current.getZoom() ?? zoom) - 1);
  }

  if (mapError) {
    return (
      <div className={cn('flex flex-col items-center justify-center gap-3 p-6 text-center', className)}>
        <AlertCircle className="w-8 h-8 text-amber-400" />
        <p className="text-xs text-dark-400 max-w-xs">{mapError}</p>
      </div>
    );
  }

  return (
    <div className={cn('relative w-full h-full overflow-hidden', className)}>
      <div ref={containerRef} className="absolute inset-0" />

      {/* Loading overlay */}
      {!mapReady && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0d1117]">
          <Loader2 className="w-6 h-6 text-brand-400 animate-spin" />
        </div>
      )}

      {/* Zoom controls */}
      <div className="absolute bottom-4 right-3 z-10 flex flex-col gap-1">
        <button onClick={handleZoomIn}
          className="w-8 h-8 rounded-lg bg-[#0d1117] border border-white/10 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors">
          <Plus className="w-4 h-4" />
        </button>
        <button onClick={handleZoomOut}
          className="w-8 h-8 rounded-lg bg-[#0d1117] border border-white/10 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors">
          <Minus className="w-4 h-4" />
        </button>
      </div>

      {/* Realtime connection badge */}
      <div className="absolute top-3 left-3 z-10 flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-black/60 backdrop-blur-sm border border-white/10">
        {realtimeStatus === 'live' ? (
          <>
            <span className="relative flex w-2 h-2">
              <span className="absolute inline-flex w-full h-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
              <span className="relative inline-flex w-2 h-2 rounded-full bg-emerald-400" />
            </span>
            <span className="text-[10px] font-semibold text-emerald-400">Live</span>
          </>
        ) : realtimeStatus === 'error' ? (
          <>
            <span className="w-2 h-2 rounded-full bg-red-400" />
            <span className="text-[10px] font-semibold text-red-400">Offline</span>
          </>
        ) : (
          <>
            <Loader2 className="w-3 h-3 text-amber-400 animate-spin" />
            <span className="text-[10px] font-semibold text-amber-400">Connecting...</span>
          </>
        )}
        <span className="text-[10px] text-white/40">·</span>
        <Signal className="w-3 h-3 text-white/40" />
        <span className="text-[10px] font-semibold text-white">
          {drivers.length} driver{drivers.length !== 1 ? 's' : ''}
        </span>
        <span className="text-[10px] text-white/40">·</span>
        <Navigation className="w-3 h-3 text-brand-400" />
        <span className="text-[10px] text-white/60">Zoom {mapZoom}</span>
      </div>
    </div>
  );
}
