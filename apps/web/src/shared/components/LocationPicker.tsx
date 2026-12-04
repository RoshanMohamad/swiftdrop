import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./Icon.js";

/**
 * Optional OpenStreetMap address picker.
 *
 * Leaflet is loaded lazily from the unpkg CDN the first time the map is
 * opened, so the app carries no extra bundle weight or dependency when the
 * picker is unused. The map is purely an aid: the parent text field stays the
 * source of truth, so all existing address validation is unchanged.
 */

// Centre of Colombo — the fallback when geolocation is unavailable or denied.
const DEFAULT_CENTRE: [number, number] = [6.9271, 79.8612];
const DEFAULT_ZOOM = 13;
const LEAFLET_VERSION = "1.9.4";
const MAX_ADDRESS_LENGTH = 300;

// Minimal shape of the Leaflet globals we touch, to avoid an @types/leaflet dep.
type LeafletMap = {
  setView: (centre: [number, number], zoom: number) => LeafletMap;
  on: (event: string, handler: (event: { latlng: LatLng }) => void) => void;
  remove: () => void;
};
type LatLng = { lat: number; lng: number };
type LeafletMarker = {
  setLatLng: (centre: [number, number]) => LeafletMarker;
  on: (event: string, handler: () => void) => void;
  getLatLng: () => LatLng;
  addTo: (map: LeafletMap) => LeafletMarker;
};
type Leaflet = {
  map: (element: HTMLElement) => LeafletMap;
  tileLayer: (
    url: string,
    options: { attribution: string; maxZoom: number },
  ) => { addTo: (map: LeafletMap) => unknown };
  marker: (
    centre: [number, number],
    options: { draggable: boolean },
  ) => LeafletMarker;
};

declare global {
  interface Window {
    L?: Leaflet;
  }
}

let leafletPromise: Promise<Leaflet> | undefined;

/** Loads the Leaflet CSS + JS from the CDN once and caches the promise. */
function loadLeaflet(): Promise<Leaflet> {
  if (window.L) return Promise.resolve(window.L);
  if (leafletPromise) return leafletPromise;
  leafletPromise = new Promise<Leaflet>((resolve, reject) => {
    const cssId = "leaflet-css";
    if (!document.getElementById(cssId)) {
      const link = document.createElement("link");
      link.id = cssId;
      link.rel = "stylesheet";
      link.href = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.css`;
      document.head.appendChild(link);
    }
    const script = document.createElement("script");
    script.src = `https://unpkg.com/leaflet@${LEAFLET_VERSION}/dist/leaflet.js`;
    script.async = true;
    script.onload = () => {
      if (window.L) resolve(window.L);
      else reject(new Error("Leaflet failed to initialise."));
    };
    script.onerror = () => reject(new Error("Could not load the map."));
    document.body.appendChild(script);
  });
  return leafletPromise;
}

/** Turns coordinates into a readable address via OpenStreetMap's Nominatim. */
async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lng));
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error("Address lookup failed.");
  const data = (await response.json()) as { display_name?: string };
  return (data.display_name ?? "").slice(0, MAX_ADDRESS_LENGTH);
}

export interface LocationPickerProps {
  /** Receives the reverse-geocoded address when the user pins a point. */
  onPick: (address: string) => void;
}

export function LocationPicker({ onPick }: LocationPickerProps) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<string>("");
  const [error, setError] = useState<string>("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerRef = useRef<LeafletMarker | null>(null);
  const statusId = useId();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    void (async () => {
      try {
        setError("");
        setStatus("Loading map…");
        const L = await loadLeaflet();
        if (cancelled || !containerRef.current) return;

        const map = L.map(containerRef.current).setView(
          DEFAULT_CENTRE,
          DEFAULT_ZOOM,
        );
        L.tileLayer(
          "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
          {
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            maxZoom: 19,
          },
        ).addTo(map);

        const marker = L.marker(DEFAULT_CENTRE, { draggable: true }).addTo(map);
        mapRef.current = map;
        markerRef.current = marker;
        setStatus("");

        const pin = (lat: number, lng: number) => {
          marker.setLatLng([lat, lng]);
          void (async () => {
            setStatus("Finding address…");
            try {
              const address = await reverseGeocode(lat, lng);
              if (cancelled) return;
              if (address) {
                onPick(address);
                setStatus("Address added from the map.");
              } else {
                setStatus(`Pinned ${lat.toFixed(5)}, ${lng.toFixed(5)}.`);
              }
            } catch {
              if (!cancelled)
                setStatus("Pinned, but the address lookup failed. Type it in.");
            }
          })();
        };

        map.on("click", (event) => pin(event.latlng.lat, event.latlng.lng));
        marker.on("dragend", () => {
          const { lat, lng } = marker.getLatLng();
          pin(lat, lng);
        });

        // Centre on the customer's current location when they allow it.
        if (navigator.geolocation) {
          setStatus("Finding your location…");
          navigator.geolocation.getCurrentPosition(
            (position) => {
              if (cancelled) return;
              const { latitude, longitude } = position.coords;
              map.setView([latitude, longitude], 16);
              marker.setLatLng([latitude, longitude]);
              setStatus("Showing your location. Tap the map to pin a point.");
            },
            () => {
              if (!cancelled)
                setStatus("Tap the map or drag the pin to set the address.");
            },
            { enableHighAccuracy: true, timeout: 8000 },
          );
        } else {
          setStatus("Tap the map or drag the pin to set the address.");
        }
      } catch (reason) {
        if (!cancelled)
          setError(
            reason instanceof Error ? reason.message : "Could not load the map.",
          );
      }
    })();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
      }
    };
  }, [open, onPick]);

  return (
    <div className="location-picker">
      <button
        type="button"
        className="secondary compact location-picker-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="pin" />
        {open ? "Hide map" : "Pin on map (optional)"}
      </button>
      {open && (
        <div className="location-picker-body">
          <div
            ref={containerRef}
            className="location-picker-map"
            role="application"
            aria-label="Delivery location map"
          />
          {error ? (
            <p className="field-error" role="alert">
              {error}
            </p>
          ) : (
            status && (
              <p className="muted" id={statusId} role="status">
                {status}
              </p>
            )
          )}
        </div>
      )}
    </div>
  );
}
