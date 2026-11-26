import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateArrivalMinutes } from '../src/services/arrivalEstimate.ts';
import { matchHospitals } from '../src/services/hospitalMatching.ts';

test('road-distance arrival estimate uses the configured assumed speed', () => {
  assert.equal(estimateArrivalMinutes(24_000), 18);
  assert.equal(estimateArrivalMinutes(0), 1);
  assert.equal(estimateArrivalMinutes(Number.NaN), null);
});

test('hospital suitability no longer depends on ambulance inventory', () => {
  const hospitals = [{ id: 'h1', name: 'Hospital', admin_id: 'partner', level: 4, latitude: -1, longitude: 36, location: 'Nairobi', max_bed_capacity: 20, available_beds: 5, partner_status: 'active', services: [] }];
  const matches = matchHospitals(hospitals, -1, 36, 'pure_red');
  assert.equal(matches.length, 1);
  assert.equal(matches[0].is_suitable, true);
  assert.equal('ambulances_available' in matches[0], false);
});
