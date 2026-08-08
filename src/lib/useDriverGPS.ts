import { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';

export interface DriverGpsState {
  lat: number | null;
  lng: number | null;
  heading: number | null;
  speed: number | null;
  accuracy: number | null;
  updatedAt: number | null;
  error: string | null;
  permission: 'granted' | 'denied' | 'prompt' | 'unknown';
}

/**
 * Continuously tracks the driver's GPS position via `navigator.geolocation.watchPosition`.
 * Writes updates to `driver_profiles` (current_lat/lng/heading/speed/accuracy/last_gps_at)
 * and inserts a row into `shipment_gps_history` for the active shipment.
 *
 * - Sends updates every ~5s while moving, every ~30s while stationary.
 * - Stops automatically on unmount / logout.
 */
export function useDriverGPS(activeShipmentId: string | null = null) {
  const { user, profile } = useAuth();
  const [state, setState] = useState<DriverGpsState>({
    lat: null, lng: null, heading: null, speed: null,
    accuracy: null, updatedAt: null, error: null, permission: 'unknown',
  });

  const watchIdRef = useRef<number | null>(null);
  const lastDbWriteRef = useRef(0);
  const lastPosRef = useRef<{ lat: number; lng: number; ts: number } | null>(null);
  const activeShipmentIdRef = useRef<string | null>(activeShipmentId);

  activeShipmentIdRef.current = activeShipmentId;

  useEffect(() => {
    if (!user || !profile) return;
    if (profile.role !== 'driver') return;
    if (!('geolocation' in navigator)) {
      setState(s => ({ ...s, error: 'Geolocation not supported on this device.' }));
      return;
    }

    // Check permission state
    if ('permissions' in navigator) {
      navigator.permissions.query({ name: 'geolocation' as PermissionName }).then(result => {
        setState(s => ({ ...s, permission: result.state as DriverGpsState['permission'] }));
        result.onchange = () => {
          setState(s => ({ ...s, permission: result.state as DriverGpsState['permission'] }));
        };
      }).catch(() => {/* not all browsers support permissions query */});
    }

    const MOVING_INTERVAL = 5000;   // 5s when moving
    const STATIONARY_INTERVAL = 30000; // 30s when stationary
    const STATIONARY_SPEED_THRESHOLD = 1.5; // m/s

    function shouldWriteNow(pos: GeolocationPosition): boolean {
      const now = pos.timestamp;
      const last = lastDbWriteRef.current;
      if (last === 0) return true;

      const speed = pos.coords.speed ?? 0;
      const isMoving = speed > STATIONARY_SPEED_THRESHOLD;
      const interval = isMoving ? MOVING_INTERVAL : STATIONARY_INTERVAL;

      // Also write if position changed significantly even if "stationary"
      if (lastPosRef.current) {
        const dLat = pos.coords.latitude - lastPosRef.current.lat;
        const dLng = pos.coords.longitude - lastPosRef.current.lng;
        const distDeg = Math.sqrt(dLat * dLat + dLng * dLng);
        if (distDeg > 0.0001) return now - last >= MOVING_INTERVAL;
      }

      return now - last >= interval;
    }

    async function writeToDb(lat: number, lng: number, heading: number | null, speed: number | null, accuracy: number | null, ts: number) {
      const now = new Date(ts);
      const driverId = user!.id;

      // Update driver_profiles with latest position
      supabase
        .from('driver_profiles')
        .update({
          current_lat: lat,
          current_lng: lng,
          current_heading: heading,
          current_speed: speed,
          gps_accuracy: accuracy,
          last_gps_at: now.toISOString(),
        })
        .eq('id', driverId)
        .then(({ error }) => {
          if (error) console.error('[useDriverGPS] driver_profiles update error:', error.message);
        });

      // Insert GPS history point for the active shipment
      const shipmentId = activeShipmentIdRef.current;
      if (shipmentId) {
        supabase
          .from('shipment_gps_history')
          .insert({
            shipment_id: shipmentId,
            tenant_id: profile!.tenant_id,
            lat,
            lng,
            heading,
            speed_mph: speed != null ? speed * 2.23694 : null, // m/s → mph
            source: 'driver_app',
            captured_at: now.toISOString(),
          })
          .then(({ error }) => {
            if (error) console.error('[useDriverGPS] gps_history insert error:', error.message);
          });
      }
    }

    function onSuccess(pos: GeolocationPosition) {
      const { latitude, longitude, heading, speed, accuracy } = pos.coords;

      setState({
        lat: latitude,
        lng: longitude,
        heading: heading ?? null,
        speed: speed ?? null,
        accuracy: accuracy ?? null,
        updatedAt: pos.timestamp,
        error: null,
        permission: 'granted',
      });

      if (shouldWriteNow(pos)) {
        lastDbWriteRef.current = pos.timestamp;
        lastPosRef.current = { lat: latitude, lng: longitude, ts: pos.timestamp };
        writeToDb(latitude, longitude, heading ?? null, speed ?? null, accuracy ?? null, pos.timestamp);
      }
    }

    function onError(err: GeolocationPositionError) {
      let msg = err.message;
      if (err.code === err.PERMISSION_DENIED) {
        msg = 'Location permission denied. Enable GPS access to share your live location.';
      } else if (err.code === err.POSITION_UNAVAILABLE) {
        msg = 'GPS position unavailable. Check your device location settings.';
      } else if (err.code === err.TIMEOUT) {
        msg = 'GPS request timed out. Retrying...';
      }
      setState(s => ({ ...s, error: msg, permission: err.code === err.PERMISSION_DENIED ? 'denied' : s.permission }));
    }

    watchIdRef.current = navigator.geolocation.watchPosition(onSuccess, onError, {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 15000,
    });

    return () => {
      if (watchIdRef.current != null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [user, profile]);

  return state;
}
