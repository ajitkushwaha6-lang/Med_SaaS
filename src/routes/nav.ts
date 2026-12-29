export interface NavItem {
  /** Relative to the shell base path ('' = index route). */
  path: string;
  title: string;
  /** PRD screen id (docs/PRD.md). */
  prd: string;
  phase: string;
}

export const publicNav: NavItem[] = [
  { path: '', title: 'Home', prd: 'Public Home', phase: 'Phase 7' },
  { path: 'medicines', title: 'Medicines', prd: 'Public Medicines', phase: 'Phase 7' },
  { path: 'about', title: 'About Us', prd: 'Public About', phase: 'Phase 7' },
  { path: 'pharmacist', title: 'Pharmacist', prd: 'Public Pharmacist', phase: 'Phase 7' },
  { path: 'licence', title: 'Licence & Details', prd: 'Public Licence', phase: 'Phase 7' },
  { path: 'contact', title: 'Contact Us', prd: 'Public Contact', phase: 'Phase 7' },
];

export const ownerNav: NavItem[] = [
  { path: '', title: 'Dashboard Overview', prd: 'O1', phase: 'Phase 6' },
  { path: 'profile', title: 'My Pharmacy Profile', prd: 'O2', phase: 'Phase 6' },
  { path: 'licence', title: 'Licence & Pharmacist', prd: 'O3', phase: 'Phase 6' },
  { path: 'medicines', title: 'Manage Medicines', prd: 'O4', phase: 'Phase 6' },
  { path: 'medicines/new', title: 'Add Medicine', prd: 'O5', phase: 'Phase 6' },
  { path: 'stock', title: 'Stock Management', prd: 'O6', phase: 'Phase 6' },
  { path: 'website', title: 'Website Builder', prd: 'O8', phase: 'Phase 7' },
  { path: 'website/preview', title: 'Website Preview', prd: 'O9', phase: 'Phase 7' },
  { path: 'website/qr', title: 'Website & QR', prd: 'O10', phase: 'Phase 7' },
  { path: 'website/versions', title: 'Version History', prd: 'O15', phase: 'Phase 7' },
  { path: 'reminder', title: 'Weekly Reminder', prd: 'O11', phase: 'Phase 10' },
  { path: 'subscription', title: 'Subscription & Plan', prd: 'O12', phase: 'Phase 9' },
  { path: 'activity', title: 'Activity History', prd: 'O13', phase: 'Phase 6' },
  { path: 'support', title: 'Support', prd: 'O14', phase: 'Phase 6' },
];

export const adminNav: NavItem[] = [
  { path: '', title: 'Overview', prd: 'A1', phase: 'Phase 8' },
  { path: 'pharmacies', title: 'Pharmacy Management', prd: 'A2', phase: 'Phase 8' },
  { path: 'verification', title: 'Pharmacy Verification', prd: 'A8', phase: 'Phase 5' },
  { path: 'websites', title: 'Website Management', prd: 'A3', phase: 'Phase 8' },
  { path: 'owners', title: 'Owner Management', prd: 'A4', phase: 'Phase 8' },
  { path: 'plans', title: 'Plan Management', prd: 'A5', phase: 'Phase 9' },
  { path: 'subscriptions', title: 'Subscription Management', prd: 'A6', phase: 'Phase 9' },
  { path: 'payments', title: 'Payment Records', prd: 'A7', phase: 'Phase 9' },
  { path: 'monitoring', title: 'Update Monitoring', prd: 'A9', phase: 'Phase 10' },
  { path: 'reminders', title: 'Reminder Management', prd: 'A10', phase: 'Phase 10' },
  { path: 'reports', title: 'Reports', prd: 'A11', phase: 'Phase 8' },
  { path: 'notifications', title: 'Notifications', prd: 'A12', phase: 'Phase 8' },
  { path: 'support', title: 'Support Tickets', prd: 'A13', phase: 'Phase 8' },
  { path: 'audit', title: 'Audit Logs', prd: 'A14', phase: 'Phase 8' },
  { path: 'settings', title: 'Admin Settings', prd: 'A15', phase: 'Phase 7' },
];
