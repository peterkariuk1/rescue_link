export type UserRole = 'superadmin' | 'healthpartner' | 'paramedic';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type HospitalLevel = 2 | 3 | 4 | 5 | 6;

export type PartnerStatus = 'active' | 'suspended';

export type ServiceStatus = 'available' | 'suspended';

export type TriageCategory =
  | 'pure_red'
  | 'orange_red'
  | 'yellow_amber'
  | 'light_green'
  | 'pure_green';

export type CaseStatus =
  | 'new'
  | 'assessment_in_progress'
  | 'matching'
  | 'awaiting_confirmation'
  | 'hospital_confirmed'
  | 'dispatched'
  | 'in_transit'
  | 'arrived'
  | 'completed'
  | 'cancelled';

export type NotificationType =
  | 'registration'
  | 'suspension'
  | 'service_change'
  | 'bed_alert'
  | 'emergency'
  | 'matching'
  | 'system';

export interface User {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  phone_country_code?: string;
  phone_national_number?: string;
  role: UserRole;
  status: ApprovalStatus;
  hospital_id?: string;
  professional_registration?: string;
  requested_hospital_id?: string;
  application_notes?: string;
  deleted?: boolean;
  registration_date: string;
  last_login?: string;
  avatar_color: string;
}

export interface Hospital {
  id: string;
  name: string;
  level: HospitalLevel;
  latitude: number;
  longitude: number;
  location: string;
  max_bed_capacity: number;
  available_beds: number;
  partner_status: PartnerStatus;
  registration_date: string;
  admin_id?: string;
  services: HospitalService[];
}

export interface HospitalService {
  id: string;
  hospital_id: string;
  name: string;
  description: string;
  status: ServiceStatus;
  last_updated: string;
}

export interface EmergencyCase {
  id: string;
  case_reference: string;
  call_received_time: string;
  dispatcher_name: string;
  dispatcher_uid?: string;
  caller_name?: string;
  caller_phone?: string;
  emergency_description: string;
  number_of_patients: number;
  additional_notes?: string;
  triage_category: TriageCategory;
  priority_level: number;
  required_services?: string[];
  triage_notes?: string;
  triage_timestamp: string;
  patient_latitude: number;
  patient_longitude: number;
  location_address?: string;
  location_accuracy: string;
  location_notes?: string;
  vitals?: PatientVitals;
  status: CaseStatus;
  assigned_hospital_id?: string;
  route_distance_km?: number;
  estimated_arrival_minutes?: number;
  created_time: string;
  updated_time: string;
  timeline: TimelineEvent[];
}

export interface PatientVitals {
  temperature?: number;
  temperature_unit: string;
  heart_rate?: number;
  respiratory_rate?: number;
  blood_pressure_systolic?: number;
  blood_pressure_diastolic?: number;
  oxygen_saturation?: number;
  glasgow_coma_scale?: number;
  blood_glucose?: number;
  additional_observations?: string;
  time_recorded: string;
  notes?: string;
}

export interface TimelineEvent {
  id: string;
  event: string;
  timestamp: string;
  description?: string;
  actor_uid?: string;
}

export interface Notification {
  id: string;
  user_id?: string;
  role: UserRole;
  type: NotificationType;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  case_id?: string;
}

export interface ActivityLog {
  id: string;
  user: string;
  role: UserRole;
  action: string;
  description: string;
  timestamp: string;
  status: 'success' | 'warning' | 'error' | 'info';
  affected_id?: string;
}

export interface HospitalMatch {
  hospital: Hospital;
  distance_km: number;
  estimated_travel_time: string;
  required_services_available: boolean;
  available_beds: number;
  is_suitable: boolean;
  reasons: string[];
  match_percentage: number;
  score_factors: MatchScoreFactor[];
}

export interface MatchScoreFactor {
  label: string;
  score: number | null;
  detail: string;
}
