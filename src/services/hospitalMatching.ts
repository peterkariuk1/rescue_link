import type { Hospital, HospitalMatch, TriageCategory } from '@/types';

function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const earthRadiusKm = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function matchHospitals(
  hospitals: Hospital[],
  patientLat: number,
  patientLon: number,
  triage: TriageCategory,
  requiredServices: string[] = [],
): HospitalMatch[] {
  const active = hospitals.filter((hospital) => hospital.partner_status === 'active');
  const measured = active.map((hospital) => ({
    hospital,
    distance: haversineDistance(patientLat, patientLon, hospital.latitude, hospital.longitude),
  }));
  const distances = measured.map((item) => item.distance);
  const minDistance = Math.min(...distances);
  const maxDistance = Math.max(...distances);

  return measured.map(({ hospital, distance }) => {
    const availableAmbulances = hospital.ambulances.filter((ambulance) => ambulance.status === 'available').length;
    const reasons: string[] = [];
    const levelThreshold = triage === 'pure_red' ? 4 : triage === 'orange_red' ? 3 : null;
    const levelFits = levelThreshold === null || hospital.level >= levelThreshold;
    if (levelThreshold !== null && !levelFits) reasons.push(`Hospital level is below the existing Level ${levelThreshold} minimum for this triage category.`);

    const serviceMatches = requiredServices.filter((required) =>
      hospital.services.some((service) => service.name.toLowerCase() === required.toLowerCase() && service.status === 'available'),
    );
    const missingServices = requiredServices.filter((required) => !serviceMatches.includes(required));
    for (const service of missingServices) reasons.push(`Required service unavailable: ${service}`);

    const bedsAvailable = hospital.available_beds > 0;
    const ambulanceAvailable = availableAmbulances > 0;
    if (!bedsAvailable) reasons.push('No available beds are recorded.');
    if (!ambulanceAvailable) reasons.push('No hospital ambulance is recorded as available.');

    const distanceScore = maxDistance === minDistance
      ? 100
      : Math.round(((maxDistance - distance) / (maxDistance - minDistance)) * 100);
    const scoreFactors = [
      {
        label: 'Triage level',
        score: levelThreshold === null ? null : levelFits ? 100 : 0,
        detail: levelThreshold === null
          ? 'No minimum level is defined for this existing triage category.'
          : `Level ${hospital.level}${levelFits ? ' meets' : ' is below'} the existing Level ${levelThreshold} minimum.`,
      },
      {
        label: 'Required services',
        score: requiredServices.length === 0 ? null : Math.round((serviceMatches.length / requiredServices.length) * 100),
        detail: requiredServices.length === 0
          ? 'No services were specified for this case.'
          : `${serviceMatches.length} of ${requiredServices.length} selected services are available.`,
      },
      {
        label: 'Beds',
        score: bedsAvailable ? 100 : 0,
        detail: `${hospital.available_beds} available of ${hospital.max_bed_capacity} recorded beds.`,
      },
      {
        label: 'Hospital ambulance',
        score: ambulanceAvailable ? 100 : 0,
        detail: `${availableAmbulances} recorded as available.`,
      },
      {
        label: 'Distance',
        score: distanceScore,
        detail: 'Relative to the other active hospitals in this result set; this is straight-line distance, not a road route.',
      },
    ];
    const scoredFactors = scoreFactors.filter((factor) => factor.score !== null);
    const matchPercentage = Math.round(scoredFactors.reduce((sum, factor) => sum + (factor.score || 0), 0) / scoredFactors.length);

    return {
      hospital,
      distance_km: Math.round(distance * 10) / 10,
      estimated_travel_time: 'Road estimate unavailable',
      required_services_available: missingServices.length === 0,
      available_beds: hospital.available_beds,
      ambulances_available: availableAmbulances,
      is_suitable: levelFits && missingServices.length === 0 && bedsAvailable && ambulanceAvailable,
      reasons,
      match_percentage: matchPercentage,
      score_factors: scoreFactors,
    } satisfies HospitalMatch;
  }).sort((a, b) => b.match_percentage - a.match_percentage || a.distance_km - b.distance_km);
}
