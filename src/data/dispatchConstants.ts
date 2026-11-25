import type { CaseStatus, TriageCategory, AmbulanceStatus } from '@/types';

export const triageCategories: { id: TriageCategory; label: string; color: string; bgColor: string; priority: number; description: string }[] = [
  { id: 'pure_red', label: 'Pure Red', color: 'triage-red', bgColor: 'triage-red-light', priority: 1, description: 'Immediate life-threatening emergency. Requires instant intervention.' },
  { id: 'orange_red', label: 'Orange-Red', color: 'triage-orange', bgColor: 'triage-orange-light', priority: 2, description: 'Very urgent. Requires rapid assessment and transport.' },
  { id: 'yellow_amber', label: 'Yellow / Amber', color: 'triage-yellow', bgColor: 'triage-yellow-light', priority: 3, description: 'Urgent but not immediately life-threatening. Standard response.' },
  { id: 'light_green', label: 'Light Green', color: 'triage-light-green', bgColor: 'triage-light-green-light', priority: 4, description: 'Less urgent. Can wait for assessment without risk.' },
  { id: 'pure_green', label: 'Pure Green', color: 'triage-green', bgColor: 'triage-green-light', priority: 5, description: 'Minor condition. Non-urgent, routine care appropriate.' },
];

export const caseStatusLabels: Record<CaseStatus, string> = {
  new: 'New', assessment_in_progress: 'Assessment in Progress', matching: 'Matching', awaiting_confirmation: 'Awaiting Confirmation',
  hospital_confirmed: 'Hospital Confirmed', ambulance_assigned: 'Ambulance Assigned', dispatched: 'Dispatched', in_transit: 'In Transit', arrived: 'Arrived', completed: 'Completed', cancelled: 'Cancelled',
};

export const ambulanceStatusLabels: Record<AmbulanceStatus, string> = {
  available: 'Available', dispatched: 'Dispatched', on_mission: 'On Mission', maintenance: 'Maintenance', unavailable: 'Unavailable',
};

const transitions: Record<CaseStatus, CaseStatus[]> = {
  new: ['assessment_in_progress', 'cancelled'], assessment_in_progress: ['matching', 'cancelled'], matching: ['awaiting_confirmation', 'cancelled'],
  awaiting_confirmation: ['hospital_confirmed', 'matching', 'cancelled'], hospital_confirmed: ['ambulance_assigned', 'dispatched', 'cancelled'],
  ambulance_assigned: ['dispatched', 'cancelled'], dispatched: ['in_transit', 'cancelled'], in_transit: ['arrived', 'cancelled'], arrived: ['completed', 'cancelled'], completed: [], cancelled: [],
};

export const getDispatchStatusOptions = (status: CaseStatus) => transitions[status].map((value) => ({ value, label: caseStatusLabels[value] }));
