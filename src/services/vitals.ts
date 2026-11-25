import type { PatientVitals } from '@/types';

export type VitalKey = 'temperature' | 'heart_rate' | 'respiratory_rate' | 'blood_pressure_systolic' | 'blood_pressure_diastolic' | 'oxygen_saturation' | 'glasgow_coma_scale' | 'blood_glucose';
type Bounds = { min: number; max: number; integer?: boolean };

// Broad data-quality limits, not normal ranges or treatment thresholds. Keep units aligned with PatientVitals; local clinical owners should approve these gates before production use.
export const VITAL_PLAUSIBILITY_BOUNDS: Record<VitalKey, Bounds> = {
  temperature: { min: 20, max: 50 }, heart_rate: { min: 1, max: 300, integer: true }, respiratory_rate: { min: 0, max: 150, integer: true },
  blood_pressure_systolic: { min: 1, max: 300, integer: true }, blood_pressure_diastolic: { min: 1, max: 250, integer: true },
  oxygen_saturation: { min: 0, max: 100 }, glasgow_coma_scale: { min: 3, max: 15, integer: true }, blood_glucose: { min: 1, max: 2000 },
};

export interface VitalsValidation { errors: string[]; warnings: string[] }
// Reference warning policy is intentionally limited to thresholds shared for adults and children in the LA County EMS Vital Signs guideline (2024). Clinical directors should approve a local protocol before production use.
export const CLINICAL_WARNING_SOURCE = 'Los Angeles County EMS Medical Control Guideline 1380, Vital Signs (2024), normal SpO₂ and temperature reference values.';
export function validateVitals(vitals: PatientVitals): VitalsValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fields: [VitalKey, number | undefined, string][] = [
    ['temperature', vitals.temperature, 'Temperature'], ['heart_rate', vitals.heart_rate, 'Heart rate'], ['respiratory_rate', vitals.respiratory_rate, 'Respiratory rate'],
    ['blood_pressure_systolic', vitals.blood_pressure_systolic, 'Systolic blood pressure'], ['blood_pressure_diastolic', vitals.blood_pressure_diastolic, 'Diastolic blood pressure'],
    ['oxygen_saturation', vitals.oxygen_saturation, 'Oxygen saturation'], ['glasgow_coma_scale', vitals.glasgow_coma_scale, 'Glasgow Coma Scale'], ['blood_glucose', vitals.blood_glucose, 'Blood glucose'],
  ];
  for (const [key, value, label] of fields) {
    if (value === undefined) continue;
    const bound = VITAL_PLAUSIBILITY_BOUNDS[key];
    if (!Number.isFinite(value) || value < bound.min || value > bound.max || (bound.integer && !Number.isInteger(value))) errors.push(`${label} must be ${bound.integer ? 'a whole number ' : ''}between ${bound.min} and ${bound.max}.`);
  }
  const systolic = vitals.blood_pressure_systolic;
  const diastolic = vitals.blood_pressure_diastolic;
  if ((systolic === undefined) !== (diastolic === undefined)) errors.push('Enter both systolic and diastolic blood pressure.');
  if (systolic !== undefined && diastolic !== undefined && systolic <= diastolic) errors.push('Systolic pressure must be greater than diastolic pressure.');
  if (vitals.oxygen_saturation !== undefined && vitals.oxygen_saturation < 94) warnings.push('Oxygen saturation is below 94% (reference warning; confirm the reading and patient context).');
  if (vitals.temperature !== undefined && (vitals.temperature < 36 || vitals.temperature >= 38)) warnings.push('Temperature is outside the 36–37.9 °C reference range (review the reading and patient context).');
  return { errors, warnings };
}

export type ExtractedVitals = Partial<Record<VitalKey, number>> & { observations: string[] };
export function extractVitals(transcript: string): ExtractedVitals {
  const text = transcript.toLowerCase().replace(/,/g, ' ');
  const result: ExtractedVitals = { observations: [] };
  const number = '(\\d{1,3}(?:\\.\\d{1,2})?)';
  const bp = text.match(new RegExp(`(?:blood pressure|\\bbp\\b)\\s*(?:is|of|:)?\\s*${number}\\s*(?:over|/)\\s*${number}`));
  if (bp) { result.blood_pressure_systolic = Number(bp[1]); result.blood_pressure_diastolic = Number(bp[2]); }
  const patterns: [VitalKey, RegExp][] = [
    ['heart_rate', new RegExp(`(?:heart rate|pulse)\\s*(?:is|of|:)?\\s*${number}`)],
    ['respiratory_rate', new RegExp(`(?:respiratory rate|breathing rate|respirations)\\s*(?:is|of|:)?\\s*${number}`)],
    ['oxygen_saturation', new RegExp(`(?:oxygen saturation|spo2|o2 sat)\\s*(?:is|of|:)?\\s*${number}`)],
    ['glasgow_coma_scale', new RegExp(`(?:glasgow coma scale|gcs)\\s*(?:is|of|:)?\\s*${number}`)],
  ];
  for (const [key, pattern] of patterns) { const match = text.match(pattern); if (match) result[key] = Number(match[1]); }
  const temperature = text.match(new RegExp(`(?:temperature|temp)\\s*(?:is|of|:)?\\s*${number}\\s*(degrees?\\s+celsius|°?c|degrees?\\s+fahrenheit|°?f)`));
  if (temperature) result.temperature = /fahrenheit|°?f$/i.test(temperature[2]) ? (Number(temperature[1]) - 32) * 5 / 9 : Number(temperature[1]);
  const glucose = text.match(new RegExp(`(?:blood glucose|blood sugar|glucose)\\s*(?:is|of|:)?\\s*${number}\\s*(mg\\s*\\/?\\s*dl)`));
  if (glucose) result.blood_glucose = Number(glucose[1]);
  const known = text.replace(/(?:blood pressure|\bbp\b)\s*(?:is|of|:)?\s*\d{1,3}(?:\.\d{1,2})?\s*(?:over|\/)\s*\d{1,3}(?:\.\d{1,2})?/g, ' ')
    .replace(/(?:heart rate|pulse|respiratory rate|breathing rate|respirations|oxygen saturation|spo2|o2 sat|glasgow coma scale|gcs)\s*(?:is|of|:)?\s*\d{1,3}(?:\.\d{1,2})?\s*(?:percent|%|bpm|per minute)?/g, ' ')
    .replace(/(?:temperature|temp)\s*(?:is|of|:)?\s*\d{1,3}(?:\.\d{1,2})?\s*(?:degrees?\s+celsius|°?c|degrees?\s+fahrenheit|°?f)/g, ' ')
    .replace(/(?:blood glucose|blood sugar|glucose)\s*(?:is|of|:)?\s*\d{1,3}(?:\.\d{1,2})?\s*mg\s*\/?\s*dl/g, ' ')
    .replace(/[\d\s.,:;/%]+/g, ' ').replace(/\b(and|the|a|an|is|was|were|patient|has|have|also|with|of)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (known.length > 2) result.observations.push(known);
  return result;
}
