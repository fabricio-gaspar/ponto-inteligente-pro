import { useEffect, useRef } from 'react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface Props {
  latitude: number | null;
  longitude: number | null;
  radius: number;
  onSelect: (latitude: number, longitude: number) => void;
}

export function GeofenceMap({ latitude, longitude, radius, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const circle = useRef<L.Circle | null>(null);
  const selected = useRef(onSelect);
  selected.current = onSelect;
  const valid = latitude !== null && longitude !== null && Number.isFinite(latitude) && Number.isFinite(longitude)
    && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;

  useEffect(() => {
    if (!container.current) return;
    const instance = L.map(container.current).setView(valid ? [latitude!, longitude!] : [-14.235, -51.9253], valid ? 16 : 4);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(instance);
    instance.on('click', (event: L.LeafletMouseEvent) => selected.current(Number(event.latlng.lat.toFixed(6)), Number(event.latlng.lng.toFixed(6))));
    map.current = instance;
    return () => { instance.remove(); map.current = null; circle.current = null; };
    // Initial map view only. Coordinate changes update the circle below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!map.current) return;
    if (!valid) { circle.current?.remove(); circle.current = null; return; }
    const center: L.LatLngExpression = [latitude!, longitude!];
    if (!circle.current) {
      circle.current = L.circle(center, { radius: Math.max(1, radius), color: '#404040' }).addTo(map.current);
      map.current.setView(center, 16);
    } else {
      circle.current.setLatLng(center).setRadius(Math.max(1, radius));
      if (!map.current.getBounds().contains(center)) map.current.panTo(center);
    }
  }, [latitude, longitude, radius, valid]);

  return <div ref={container} className="h-72 w-full rounded-md border" aria-label="Mapa da área autorizada" />;
}
