// Shared settings for PO approval notifications (bell in the header + PO approval page)

// Roles that approve POs and should receive PO approval notifications
export const PO_APPROVER_ROLES = ["Admin"];

// A PO pending for this many days (or more) is treated as overdue
export const OVERDUE_DAYS = 7;

// The PO approval page fires this after it loads or changes data, so the bell stays in sync
export const PO_APPROVALS_EVENT = "po-approvals-updated";
