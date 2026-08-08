/**
 * Loads the Google Maps JavaScript API once and caches the promise.
 * The API key is read from `VITE_GOOGLE_MAPS_API_KEY`.
 * If no key is set, the promise rejects with a descriptive error so
 * callers can show a fallback.
 */

let loaderPromise: Promise<typeof google> | null = null;

export function loadGoogleMaps(): Promise<typeof google> {
  if (typeof google !== 'undefined' && google.maps) {
    return Promise.resolve(google);
  }
  if (loaderPromise) return loaderPromise;

  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim();

  if (!apiKey) {
    return Promise.reject(new Error('Missing VITE_GOOGLE_MAPS_API_KEY — live map cannot load without a Google Maps API key.'));
  }

  loaderPromise = new Promise<typeof google>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&libraries=geometry,marker&loading=async`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (typeof google !== 'undefined' && google.maps) {
        resolve(google);
      } else {
        reject(new Error('Google Maps script loaded but google.maps is undefined.'));
      }
    };
    script.onerror = () => {
      loaderPromise = null;
      reject(new Error('Failed to load Google Maps script. Check your API key and network.'));
    };
    document.head.appendChild(script);
  });

  return loaderPromise;
}

export function hasGoogleMapsApiKey(): boolean {
  return !!(import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim();
}
