'use strict';

function computeAntipode(latitude, longitude) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new TypeError(`latitude and longitude must be numbers, got "${latitude}", "${longitude}"`);
  }
  if (lat < -90 || lat > 90) {
    throw new RangeError(`latitude must be within ±90, got ${lat}`);
  }
  if (lng < -180 || lng > 180) {
    throw new RangeError(`longitude must be within ±180, got ${lng}`);
  }
  const round = (n) => Math.round(n * 1e6) / 1e6;
  return {
    latitude: round(-lat) || 0,
    longitude: round(lng > 0 ? lng - 180 : lng + 180) || 0,
  };
}

module.exports = { computeAntipode };
