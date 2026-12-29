// Loads the Google Maps JavaScript API with the BROWSER key (restrict it by HTTP referrer + "Maps JavaScript API" only).
// Every failure mode is explicit so the UI can say what happened instead of showing a fake map:
//   NO_KEY | SCRIPT_ERROR (network / blocked) | AUTH_FAILURE (key rejected, billing off, referrer not allowed) | TIMEOUT
export class MapsError extends Error { constructor(code, message) { super(message); this.code = code; } }

export function createMapsLoader({ key, doc = globalThis.document, win = globalThis.window, timeoutMs = 12000 }) {
  let promise = null;
  const reset = () => { promise = null; };
  const load = () => {
    if (promise) return promise;
    promise = new Promise((resolve, reject) => {
      if (!key) return reject(new MapsError("NO_KEY", "Google Maps isn't configured (VITE_GOOGLE_MAPS_API_KEY is missing)"));
      if (win.google?.maps?.Map) return resolve(win.google.maps);
      let done = false;
      const fail = (code, msg) => { if (done) return; done = true; clearTimeout(timer); promise = null; reject(new MapsError(code, msg)); };
      const timer = setTimeout(() => fail("TIMEOUT", "Google Maps took too long to load"), timeoutMs);
      // Google calls this global when the key is invalid / billing is disabled / the referrer isn't allowed.
      win.gm_authFailure = () => fail("AUTH_FAILURE", "Google rejected the Maps API key (check billing, enabled APIs and referrer restrictions)");
      const cb = `__ezrMapsReady_${Math.random().toString(36).slice(2)}`;
      win[cb] = () => {
        if (done) return;
        delete win[cb];
        if (!win.google?.maps?.Map) return fail("SCRIPT_ERROR", "Google Maps loaded without the Map class");
        done = true; clearTimeout(timer); resolve(win.google.maps);
      };
      const s = doc.createElement("script");
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&loading=async&callback=${cb}`;
      s.async = true; s.defer = true;
      s.onerror = () => fail("SCRIPT_ERROR", "Couldn't load Google Maps (network problem or blocked)");
      doc.head.appendChild(s);
    });
    return promise;
  };
  return { load, reset };
}
