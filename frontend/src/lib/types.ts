export type Role = "admin" | "teacher" | "student" | "parent";
export interface Me {
  id: number; name: string; email: string; role: Role; phone?: string | null; student_id?: number | null;
  children: { id: number; name: string; reg_no: string; photo?: string | null; class_name?: string | null }[];
  app_name: string;
}
export interface LastSeen { location_id: number; location: string; kind: string; ts: string; live: boolean }
export interface Student {
  id: number; reg_no: string; name: string; dob?: string | null; age?: number | null; gender?: string | null;
  class_id?: number | null; class_name?: string | null; department?: string | null; blood_group?: string | null;
  phone?: string | null; guardian_name?: string | null; guardian_phone?: string | null; address?: string | null;
  valid_till?: string | null; photo?: string | null; id_card?: string | null; consent: boolean; active: boolean;
  faces: number; last_seen?: LastSeen | null;
  face_samples?: { id: number; source: string; quality: number; face_px: number; created_at: string }[];
  parents?: { id: number; name: string; phone?: string; email: string }[];
  login?: string | null;
  attendance_30d?: { total: number; present: number; late: number; absent: number; excused: number; pct: number | null };
}
export interface Visit {
  id: number; location_id: number; location: string; kind: string; floor: string; camera_id?: number | null;
  from: string; to: string; minutes: number; sightings: number; confidence: number; snapshot?: string | null;
}
export interface Alert {
  id: number; kind: string; severity: "info" | "warn" | "critical"; title: string; message: string;
  student_id?: number | null; student?: string | null; location?: string | null; snapshot?: string | null;
  ts: string; resolved: boolean; read: boolean;
}
export interface Camera {
  id: number; name: string; source: string; source_raw?: string; location_id: number; location: string;
  location_kind?: string; direction: string; enabled: boolean; long_range: boolean; scan_interval: number; min_face_px: number;
  status: { online: boolean; fps?: number; resolution?: string | null; faces?: number; proc_ms?: number; error?: string;
    known_now?: { student_id: number; name: string; confidence: number; face_px: number }[] };
}
export interface Location {
  id: number; name: string; floor: string; building: string; kind: string; capacity: number; label: string;
  map: { x: number; y: number; w: number; h: number };
}
export interface SchoolClass { id: number; name: string; home_location_id?: number | null; home_location?: string | null; teacher_id?: number | null; teacher?: string | null; students: number }
export interface Period { id: number; class_id: number; weekday: number; start: string; end: string; subject: string; location_id?: number | null; location?: string | null; teacher_id?: number | null; teacher?: string | null }
export interface FeedItem { id: number; student_id: number; name: string; photo?: string | null; location: string; ts: string; confidence: number; face_px: number; snapshot?: string | null }
