import { mockUsers, mockHospitals, mockEmergencyCases, mockNotifications, mockActivityLogs } from '@/data/mockData';
import { matchHospitals as calculateHospitalMatches } from '@/services/hospitalMatching';
import type {
  User,
  Hospital,
  EmergencyCase,
  Notification,
  ActivityLog,
  HospitalService,
  Ambulance,
  HospitalMatch,
  TriageCategory,
  CaseStatus,
  AmbulanceStatus,
  PartnerStatus,
  HospitalLevel,
} from '@/types';

let hospitals = [...mockHospitals];
const users = [...mockUsers];
let emergencyCases = [...mockEmergencyCases];
let notifications = [...mockNotifications];
let activityLogs = [...mockActivityLogs];

export const mockService = {
  // Retained for the existing Health Partner profile view; authentication and approvals use Firebase.
  getUserByHospitalId(hospitalId: string): User | undefined {
    return users.find((u) => u.hospital_id === hospitalId);
  },
  // Hospitals
  getHospitals(): Hospital[] {
    return [...hospitals];
  },
  getHospitalById(id: string): Hospital | undefined {
    return hospitals.find((h) => h.id === id);
  },
  getActiveHospitals(): Hospital[] {
    return hospitals.filter((h) => h.partner_status === 'active');
  },
  getSuspendedHospitals(): Hospital[] {
    return hospitals.filter((h) => h.partner_status === 'suspended');
  },
  addHospital(data: {
    name: string;
    level: HospitalLevel;
    latitude: number;
    longitude: number;
    location: string;
    max_bed_capacity: number;
  }): Hospital {
    const id = `h-${Date.now()}`;
    const newHospital: Hospital = {
      id,
      name: data.name,
      level: data.level,
      latitude: data.latitude,
      longitude: data.longitude,
      location: data.location,
      max_bed_capacity: data.max_bed_capacity,
      available_beds: data.max_bed_capacity,
      partner_status: 'active',
      registration_date: new Date().toISOString(),
      services: ['Trauma Care', 'ICU', 'Maternity', 'Blood Bank'].map((name, i) => ({
        id: `svc-${id}-${i}`,
        hospital_id: id,
        name,
        description: '',
        status: 'available' as const,
        last_updated: new Date().toISOString(),
      })),
      ambulances: [],
    };
    hospitals = [...hospitals, newHospital];
    return newHospital;
  },
  updateHospitalStatus(id: string, status: PartnerStatus): void {
    hospitals = hospitals.map((h) =>
      h.id === id ? { ...h, partner_status: status } : h
    );
  },
  updateHospital(id: string, data: Partial<Hospital>): void {
    hospitals = hospitals.map((h) => (h.id === id ? { ...h, ...data } : h));
  },
  deleteHospital(id: string): void {
    hospitals = hospitals.filter((h) => h.id !== id);
  },
  updateBedAvailability(id: string, availableBeds: number): void {
    hospitals = hospitals.map((h) =>
      h.id === id
        ? { ...h, available_beds: availableBeds, services: h.services.map((s) => ({ ...s, last_updated: new Date().toISOString() })) }
        : h
    );
  },

  // Services
  addService(hospitalId: string, data: { name: string; description: string; status: HospitalService['status'] }): HospitalService {
    const svc: HospitalService = {
      id: `svc-${hospitalId}-${Date.now()}`,
      hospital_id: hospitalId,
      name: data.name,
      description: data.description,
      status: data.status,
      last_updated: new Date().toISOString(),
    };
    hospitals = hospitals.map((h) =>
      h.id === hospitalId ? { ...h, services: [...h.services, svc] } : h
    );
    return svc;
  },
  updateService(hospitalId: string, serviceId: string, data: Partial<HospitalService>): void {
    hospitals = hospitals.map((h) =>
      h.id === hospitalId
        ? {
            ...h,
            services: h.services.map((s) =>
              s.id === serviceId ? { ...s, ...data, last_updated: new Date().toISOString() } : s
            ),
          }
        : h
    );
  },
  deleteService(hospitalId: string, serviceId: string): void {
    hospitals = hospitals.map((h) =>
      h.id === hospitalId
        ? { ...h, services: h.services.filter((s) => s.id !== serviceId) }
        : h
    );
  },

  // Ambulances
  addAmbulance(hospitalId: string, data: { plate_number: string; identifier: string; type: string; status: AmbulanceStatus }): Ambulance {
    const amb: Ambulance = {
      id: `amb-${hospitalId}-${Date.now()}`,
      hospital_id: hospitalId,
      plate_number: data.plate_number,
      identifier: data.identifier,
      type: data.type,
      status: data.status,
      last_updated: new Date().toISOString(),
    };
    hospitals = hospitals.map((h) =>
      h.id === hospitalId ? { ...h, ambulances: [...h.ambulances, amb] } : h
    );
    return amb;
  },
  updateAmbulance(hospitalId: string, ambulanceId: string, data: Partial<Ambulance>): void {
    hospitals = hospitals.map((h) =>
      h.id === hospitalId
        ? {
            ...h,
            ambulances: h.ambulances.map((a) =>
              a.id === ambulanceId ? { ...a, ...data, last_updated: new Date().toISOString() } : a
            ),
          }
        : h
    );
  },
  deleteAmbulance(hospitalId: string, ambulanceId: string): void {
    hospitals = hospitals.map((h) =>
      h.id === hospitalId
        ? { ...h, ambulances: h.ambulances.filter((a) => a.id !== ambulanceId) }
        : h
    );
  },

  // Emergency Cases
  getEmergencyCases(): EmergencyCase[] {
    return [...emergencyCases];
  },
  getEmergencyCaseById(id: string): EmergencyCase | undefined {
    return emergencyCases.find((c) => c.id === id);
  },
  createEmergencyCase(data: Partial<EmergencyCase>): EmergencyCase {
    const id = `ec-${Date.now()}`;
    const now = new Date().toISOString();
    const newCase: EmergencyCase = {
      id,
      case_reference: `RL-${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}${String(new Date().getDate()).padStart(2, '0')}-${String(emergencyCases.length + 1).padStart(3, '0')}`,
      call_received_time: now,
      dispatcher_name: data.dispatcher_name || 'Unknown',
      caller_name: data.caller_name,
      caller_phone: data.caller_phone,
      emergency_description: data.emergency_description || '',
      number_of_patients: data.number_of_patients || 1,
      additional_notes: data.additional_notes,
      triage_category: data.triage_category || 'yellow_amber',
      priority_level: data.priority_level || 3,
      required_services: data.required_services || [],
      triage_notes: data.triage_notes,
      triage_timestamp: data.triage_timestamp || now,
      patient_latitude: data.patient_latitude || 0,
      patient_longitude: data.patient_longitude || 0,
      location_address: data.location_address,
      location_accuracy: data.location_accuracy || 'medium',
      location_notes: data.location_notes,
      vitals: data.vitals,
      status: data.status || 'new',
      assigned_hospital_id: data.assigned_hospital_id,
      assigned_ambulance_id: data.assigned_ambulance_id,
      created_time: now,
      updated_time: now,
      timeline: data.timeline || [{ id: `t-${Date.now()}`, event: 'Case Created', timestamp: now, description: 'Emergency hotline call received.' }],
    };
    emergencyCases = [newCase, ...emergencyCases];
    return newCase;
  },
  startEmergencyDispatch(data: Partial<EmergencyCase>, hospitalId: string, dispatcherName: string): EmergencyCase {
    const hospital = hospitals.find((item) => item.id === hospitalId && item.partner_status === 'active');
    const hasCoordinates = Number.isFinite(data.patient_latitude) && Number.isFinite(data.patient_longitude)
      && Math.abs(data.patient_latitude ?? 91) <= 90 && Math.abs(data.patient_longitude ?? 181) <= 180;
    if (!hasCoordinates) throw new Error('A valid patient location is required to start this trip.');
    if (!hospital) throw new Error('The selected hospital is no longer available.');
    const match = calculateHospitalMatches(
      hospitals,
      data.patient_latitude!,
      data.patient_longitude!,
      data.triage_category || 'yellow_amber',
      data.required_services || [],
    ).find((candidate) => candidate.hospital.id === hospitalId);
    if (!match?.is_suitable) throw new Error('The selected hospital no longer meets the recorded matching criteria.');

    const created = this.createEmergencyCase({
      ...data,
      assigned_hospital_id: hospital.id,
      status: 'hospital_confirmed',
    });
    this.addTimelineEvent(created.id, 'Hospital Confirmed', `${hospital.name} selected for this case.`);
    this.updateEmergencyCase(created.id, { status: 'dispatched' });
    this.addTimelineEvent(created.id, 'Dispatched', 'Trip started toward the selected hospital.');
    this.addActivityLog({
      user: dispatcherName,
      role: 'paramedic',
      action: 'Emergency Dispatch Started',
      description: `Started case ${created.case_reference} to ${hospital.name}.`,
      status: 'success',
    });
    return this.getEmergencyCaseById(created.id)!;
  },
  updateEmergencyCase(id: string, data: Partial<EmergencyCase>): void {
    emergencyCases = emergencyCases.map((c) =>
      c.id === id ? { ...c, ...data, updated_time: new Date().toISOString() } : c
    );
  },
  addTimelineEvent(caseId: string, event: string, description?: string): void {
    const tlEvent = {
      id: `t-${Date.now()}`,
      event,
      timestamp: new Date().toISOString(),
      description,
    };
    emergencyCases = emergencyCases.map((c) =>
      c.id === caseId ? { ...c, timeline: [...c.timeline, tlEvent] } : c
    );
  },

  // Hospital Matching
  matchHospitals(
    patientLat: number,
    patientLon: number,
    triage: TriageCategory,
    requiredServices: string[] = []
  ): HospitalMatch[] {
    return calculateHospitalMatches(hospitals, patientLat, patientLon, triage, requiredServices);
  },

  // Notifications
  getNotifications(role: string, userId?: string): Notification[] {
    return notifications.filter(
      (n) => n.role === role && (!n.user_id || n.user_id === userId)
    );
  },
  markNotificationRead(id: string): void {
    notifications = notifications.map((n) => (n.id === id ? { ...n, read: true } : n));
  },
  markAllNotificationsRead(role: string, userId?: string): void {
    notifications = notifications.map((n) =>
      n.role === role && (!n.user_id || n.user_id === userId) ? { ...n, read: true } : n
    );
  },

  // Activity Logs
  getActivityLogs(): ActivityLog[] {
    return [...activityLogs];
  },
  addActivityLog(log: Omit<ActivityLog, 'id' | 'timestamp'>): void {
    activityLogs = [
      { ...log, id: `a-${Date.now()}`, timestamp: new Date().toISOString() },
      ...activityLogs,
    ];
  },

  // Case status helpers
  getCaseStatusOptions(currentStatus: CaseStatus): { value: CaseStatus; label: string }[] {
    const flow: Record<CaseStatus, CaseStatus[]> = {
      new: ['assessment_in_progress', 'cancelled'],
      assessment_in_progress: ['matching', 'cancelled'],
      matching: ['awaiting_confirmation', 'cancelled'],
      awaiting_confirmation: ['hospital_confirmed', 'matching', 'cancelled'],
      hospital_confirmed: ['ambulance_assigned', 'dispatched', 'cancelled'],
      ambulance_assigned: ['dispatched', 'cancelled'],
      dispatched: ['in_transit', 'cancelled'],
      in_transit: ['arrived', 'cancelled'],
      arrived: ['completed', 'cancelled'],
      completed: [],
      cancelled: [],
    };
    return (flow[currentStatus] || []).map((s) => ({ value: s, label: s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) }));
  },
};
