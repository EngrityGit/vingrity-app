export type Role = 'admin' | 'supervisor' | 'technician' | 'viewer';
export type ReportType = 'MT' | 'PT' | 'UT' | 'VT' | 'RT' | 'CI' | 'TPI';
export type ReportStatus = 'draft' | 'pending_review' | 'approved' | 'rejected';
export type JobStatus = 'draft' | 'active' | 'completed' | 'archived';
export type Priority = 'low' | 'medium' | 'high' | 'critical';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  certLevel?: string;
  certNumber?: string;
  phone?: string;
  avatar?: string;
  employmentType?: 'employee' | 'contractor';
  companyName?: string;
  status?: string;
  mustChangePassword?: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface Client {
  id: string;
  name: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  address?: string;
  city?: string;
  province?: string;
  postalCode?: string;
  notes?: string;
  isActive: boolean;
  createdAt: string;
}

export interface Job {
  id: string;
  jobNumber: string;
  title: string;
  clientId: string;
  clientName?: string;
  contactName?: string;
  contactEmail?: string;
  location?: string;
  project?: string;
  description?: string;
  status: JobStatus;
  priority: Priority;
  startDate?: string;
  endDate?: string;
  assignedUserIds: string[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  reportsCount?: number;
}

export interface Attachment {
  id: string;
  reportId: string;
  filename: string;
  originalName: string;
  mimetype: string;
  size: number;
  url: string;
  caption?: string;
  uploadedBy: string;
  createdAt: string;
}

export interface Report {
  id: string;
  reportNumber: string;
  type: ReportType;
  jobId: string;
  jobNumber?: string;
  jobTitle?: string;
  location?: string;
  project?: string;
  clientName?: string;
  technicianName?: string;
  certLevel?: string;
  certNumber?: string;
  status: ReportStatus;
  title?: string;
  data: Record<string, any>;
  images: string[];
  shareToken?: string;
  submittedAt?: string;
  approvedAt?: string;
  approvedBy?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  attachments?: Attachment[];
}

export interface DashboardStats {
  totalJobs: number;
  activeJobs: number;
  totalReports: number;
  draftReports: number;
  submittedReports: number;
  totalClients: number;
  totalUsers: number;
  recentReports: Partial<Report>[];
  reportsByType: { type: string; count: number }[];
}

// MT Report fields
export interface MTReportData {
  // Job Info
  client: string;
  clientPO: string;
  location: string;
  project: string;
  clientSpec: string;
  examinedItems: string;
  examinationDate: string;
  jobNumber: string;
  vinProcedure: string;
  vinProcedureRev: string;
  drawingNumber: string;
  examinationStd: string;
  acceptanceStd: string;
  vinDocNumber: string;
  // Equipment
  uvLightMfr: string;
  uvLightModel: string;
  uvLightSN: string;
  uvLightCalDue: string;
  lightMtrMfr: string;
  lightMtrModel: string;
  lightMtrSN: string;
  lightMtrCalDue: string;
  blackLightBefore: string;
  whiteLightBg: string;
  blackLightAfter: string;
  magnetizingEquip: string;
  magnetizingModel: string;
  magnetizingSN: string;
  liftTestVerified: string;
  calWeightSN: string;
  calWeight: string;
  current: string;
  technique: string;
  demagnetizeReq: string;
  tnom: string;
  // Test Medium
  testMediumType: string;
  testMediumMfr: string;
  suspension: string;
  powderColour: string;
  material: string;
  surfaceCondition: string;
  examLimitations: string;
  scopeOfWork: string;
  // Results table
  weldRows: MTWeldRow[];
  // Conclusion
  conclusion: string;
  meetsCodeReqs: string;
  // Sign off
  technicianName: string;
  technicianCert: string;
  technicianReg: string;
  supervisorName: string;
  supervisorCert: string;
  supervisorReg: string;
  clientRepName: string;
  requireCWBReview: string;
  cwbSupervisorName: string;
  cwbLevel: string;
}

export interface MTWeldRow {
  itemNo: string;
  drawingIso: string;
  size: string;
  weldId: string;
  welderId: string;
  material: string;
  acceptReject: string;
  comments: string;
}

export interface PTReportData {
  client: string;
  clientPO: string;
  location: string;
  project: string;
  clientSpec: string;
  examinedItems: string;
  examinationDate: string;
  jobNumber: string;
  vinProcedure: string;
  drawingNumber: string;
  examinationStd: string;
  acceptanceStd: string;
  vinDocNumber: string;
  // Surface
  surfacePrep: string;
  surfaceTemp: string;
  surfaceContaminants: string;
  surfacePrepComments: string;
  // Method
  method: string;
  methodType: string;
  familyBrand: string;
  developerType: string;
  cleaningProduct: string;
  cleaningDetails: string;
  solvent: string;
  penetrantNo: string;
  developerNo: string;
  penetrantRemoverNo: string;
  // Equipment
  whiteLightEquip: string;
  whiteLightSN: string;
  isOver100fc: string;
  blackLightEquip: string;
  blackLightSN: string;
  outputOver1000: string;
  ambientLight: string;
  lessThan2fc: string;
  // Results
  weldRows: PTWeldRow[];
  scopeOfWork: string;
  conclusion: string;
  // Sign off
  technicianName: string;
  technicianCert: string;
  technicianReg: string;
  supervisorName: string;
  supervisorReg: string;
  requireCWBReview: string;
  cwbSupervisorName: string;
  cwbLevel: string;
  clientRepName: string;
}

export interface PTWeldRow {
  itemNo: string;
  drawingIso: string;
  size: string;
  weldId: string;
  welderId: string;
  material: string;
  acceptReject: string;
  comments: string;
}

export interface UTReportData {
  client: string;
  location: string;
  project: string;
  clientSpec: string;
  examinedItems: string;
  examinationDate: string;
  jobNumber: string;
  vinProcedure: string;
  drawingNumber: string;
  examinationStd: string;
  acceptanceStd: string;
  vinDocNumber: string;
  equipMfr: string;
  equipModel: string;
  equipSN: string;
  probeType: string;
  probeFreq: string;
  probeSN: string;
  couplingAgent: string;
  surfaceCondition: string;
  materialSpec: string;
  thickness: string;
  tmlRows: UTTMLRow[];
  weldRows: UTWeldRow[];
  scopeOfWork: string;
  conclusion: string;
  technicianName: string;
  technicianCert: string;
  supervisorName: string;
}

export interface UTTMLRow {
  tmlId: string;
  location: string;
  reading1: string;
  reading2: string;
  reading3: string;
  minReading: string;
  nominalThk: string;
  acceptReject: string;
  comments: string;
}

export interface UTWeldRow {
  itemNo: string;
  weldId: string;
  size: string;
  material: string;
  indication: string;
  acceptReject: string;
  comments: string;
}

export interface VTReportData {
  client: string;
  location: string;
  project: string;
  clientSpec: string;
  examinedItems: string;
  examinationDate: string;
  jobNumber: string;
  vinProcedure: string;
  drawingNumber: string;
  examinationStd: string;
  acceptanceStd: string;
  vinDocNumber: string;
  lightingEquip: string;
  lightLevel: string;
  surfaceCondition: string;
  method: string;
  examDistance: string;
  examAngle: string;
  visionCheck: string;
  weldRows: VTWeldRow[];
  scopeOfWork: string;
  conclusion: string;
  technicianName: string;
  technicianCert: string;
  supervisorName: string;
}

export interface VTWeldRow {
  itemNo: string;
  weldId: string;
  jointType: string;
  size: string;
  material: string;
  defectType: string;
  acceptReject: string;
  comments: string;
}

// ─── Timesheets ───────────────────────────────────────────────────────────────
export type EntryType = 'work' | 'travel' | 'standby';
export interface TimeEntry {
  id: string; timesheetId: string; jobId: string; entryType: EntryType;
  startedAt: string; endedAt: string | null; breakMinutes: number; minutes: number | null; note?: string | null; source: 'clock' | 'manual';
}
export interface SheetTotals { workMinutes: number; regularMinutes: number; overtimeMinutes: number; travelMinutes: number; standbyMinutes: number; totalMinutes: number; otAfterHours: number }
export interface Timesheet {
  id: string; sheetNumber: string; jobId: string; jobNumber?: string; jobTitle?: string; clientName?: string; location?: string; project?: string; poNumber?: string;
  userId: string; technicianName?: string; certLevel?: string; certNumber?: string;
  workDate: string; status: ReportStatus; data: Record<string, any>;
  technicianSignature?: string | null; technicianSignedAt?: string | null; clientRepName?: string | null; clientSignature?: string | null; clientSignedAt?: string | null;
  submittedAt?: string | null; approvedAt?: string | null; approverName?: string | null; reviewComment?: string | null; locked: boolean; running?: boolean;
  totals: SheetTotals; entries?: TimeEntry[]; reports?: { id: string; reportNumber: string; type: ReportType; status: ReportStatus }[]; canEdit?: boolean;
  createdAt: string; updatedAt: string;
}
