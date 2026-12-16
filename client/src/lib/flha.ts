/** Field Level Hazard Assessment checklist, in the order of the paper timesheet (left column, then right column). Keys match the server. */
export const FLHA_ITEMS: { key: string; label: string }[] = [
  { key: 'equipmentChecklist', label: 'Daily Equipment Checklist Complete?' }, { key: 'monitoring', label: 'Personal Monitoring Equipment?' },
  { key: 'transportDocs', label: 'Transportation Documentation?' }, { key: 'barricades', label: 'Radiographic Barricade Signs?' },
  { key: 'conflicting', label: 'Conflicting Work Activities?' }, { key: 'excavationEntry', label: 'Excavation Entry?' },
  { key: 'backSloped', label: 'Excavation Properly Back-Sloped?' }, { key: 'shored', label: 'Excavation Properly Shored?' },
  { key: 'overhead', label: 'Overhead work?' }, { key: 'ladder', label: 'Ladder Usage?' },
  { key: 'scaffolding', label: 'Scaffolding Properly Installed?' }, { key: 'timeConstraints', label: 'Time Constraints?' },
  { key: 'physical', label: 'Physical Limitations?' }, { key: 'atmosphere', label: 'Hazardous Atmosphere?' },
  { key: 'confinedSpace', label: 'Confined Space Plan Reviewed?' }, { key: 'slipsTrips', label: 'Any Slips/Trips/Falls?' },
];
export const RT_NOTES = ['Pipes tracked as per total diameter inch', 'Steel plate tracked as per inch of weld', 'Wide film tracked per piece used'];
export const EQUIP_QUICK: { item: string; qty: string; unit: string; comments: string }[] = [
  { item: 'Truck', qty: '1', unit: 'day', comments: 'per day' }, { item: 'Per diem', qty: '1', unit: 'day', comments: '' },
  { item: 'Lodging', qty: '1', unit: 'night', comments: '' }, { item: 'Consumables', qty: '', unit: 'CANS', comments: '' }, { item: 'Distance', qty: '', unit: 'km', comments: '' },
];
/** Initials for the worker sign-in table, e.g. "Glen Brown" -> "GB". */
export const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).map(w => w[0]?.toUpperCase()).join('').slice(0, 3);
