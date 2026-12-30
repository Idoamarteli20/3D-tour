// Solar position (low-precision NOAA/Meeus approximation, ~0.5 deg) and Israel local time.

const RAD = Math.PI / 180;

// Israel DST: from the Friday before the last Sunday of March to the last Sunday of October.
function lastSunday(year, month) {
  const d = new Date(Date.UTC(year, month + 1, 0));
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d;
}
export function israelUtcOffset(year, month, day) {
  const start = lastSunday(year, 2); start.setUTCDate(start.getUTCDate() - 2);
  const end = lastSunday(year, 9);
  const t = Date.UTC(year, month, day);
  return t >= start.getTime() && t < end.getTime() ? 3 : 2;
}

// Returns azimuth (deg, clockwise from north) and elevation (deg).
export function sunPosition(utcMs, lat, lon) {
  const n = utcMs / 86400000 + 2440587.5 - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const ha = (gmst * 15 + lon) * RAD - ra;
  const phi = lat * RAD;
  const el = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha));
  return { azimuth: ((az / RAD) + 360) % 360, elevation: el / RAD };
}

export function sunForLocal(dateStr, hour, lat, lon) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const off = israelUtcOffset(y, m - 1, d);
  const utc = Date.UTC(y, m - 1, d, 0, 0) + (hour - off) * 3600000;
  return { ...sunPosition(utc, lat, lon), utcOffset: off };
}

// Unit vector toward the sun in East/North/Up.
export function sunENU({ azimuth, elevation }) {
  const a = azimuth * RAD, e = elevation * RAD;
  return { E: Math.cos(e) * Math.sin(a), N: Math.cos(e) * Math.cos(a), U: Math.sin(e) };
}
