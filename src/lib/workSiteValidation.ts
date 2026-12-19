export interface WorkSiteLocation {
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number;
}

export function validateWorkSiteLocation(latitude: string, longitude: string, radius: string): WorkSiteLocation {
  const latText = latitude.trim();
  const lngText = longitude.trim();
  const radiusText = radius.trim();
  if (Boolean(latText) !== Boolean(lngText)) throw new Error('Informe latitude e longitude juntas, ou deixe ambas em branco.');
  const lat = latText ? Number(latText) : null;
  const lng = lngText ? Number(lngText) : null;
  if (lat !== null && (!Number.isFinite(lat) || lat < -90 || lat > 90)) throw new Error('Latitude deve estar entre -90 e 90.');
  if (lng !== null && (!Number.isFinite(lng) || lng < -180 || lng > 180)) throw new Error('Longitude deve estar entre -180 e 180.');
  const radiusMeters = Number(radiusText);
  if (!radiusText || !Number.isInteger(radiusMeters) || radiusMeters < 10 || radiusMeters > 50000) {
    throw new Error('O raio deve ser um número inteiro entre 10 e 50.000 metros.');
  }
  return { latitude: lat, longitude: lng, radiusMeters };
}
