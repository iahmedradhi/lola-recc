import type { DocType, ExpenseStatus, Frequency, PaymentMethod, PaymentStatus, Role, Settings } from "./types";

export const FREQUENCIES: { value: Frequency; label: string; perYear: number }[] = [
  { value: "weekly", label: "Weekly", perYear: 52 },
  { value: "monthly", label: "Monthly", perYear: 12 },
  { value: "quarterly", label: "Quarterly", perYear: 4 },
  { value: "semiannual", label: "Semiannual", perYear: 2 },
  { value: "annual", label: "Annual", perYear: 1 },
  { value: "custom", label: "Custom (days)", perYear: 0 },
];

export const PAYMENT_METHODS: { value: PaymentMethod; label: string; automatic: boolean }[] = [
  { value: "bank_transfer", label: "Bank transfer", automatic: false },
  { value: "cheque", label: "Cheque", automatic: false },
  { value: "card_auto", label: "Card – automatic deduction", automatic: true },
  { value: "card_manual", label: "Card – manual payment", automatic: false },
  { value: "direct_debit", label: "Direct debit", automatic: true },
  { value: "cash", label: "Cash", automatic: false },
];

export const EXPENSE_STATUSES: { value: ExpenseStatus; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "cancelled", label: "Cancelled" },
  { value: "expired", label: "Expired" },
];

export const PAYMENT_STATUSES: { value: PaymentStatus; label: string }[] = [
  { value: "scheduled", label: "Scheduled" },
  { value: "awaiting_invoice", label: "Awaiting invoice" },
  { value: "pending", label: "Pending" },
  { value: "prepared", label: "Prepared" },
  { value: "approved", label: "Approved" },
  { value: "awaiting_confirmation", label: "Awaiting confirmation" },
  { value: "paid", label: "Paid" },
  { value: "reconciled", label: "Reconciled" },
  { value: "cancelled", label: "Cancelled" },
];

export const DOC_TYPES: { value: DocType; label: string }[] = [
  { value: "invoice", label: "Invoice" },
  { value: "contract", label: "Contract / agreement" },
  { value: "receipt", label: "Receipt" },
  { value: "payment_proof", label: "Payment proof" },
  { value: "quotation", label: "Quotation" },
  { value: "other", label: "Other" },
];

export const VAT_TREATMENTS = [
  { value: "standard", label: "Standard rated" },
  { value: "zero", label: "Zero rated" },
  { value: "exempt", label: "Exempt" },
  { value: "out_of_scope", label: "Out of scope" },
  { value: "reverse_charge", label: "Reverse charge (imported service)" },
  { value: "included", label: "VAT included in amount" },
] as const;

export const ROLES: { value: Role; label: string; description: string }[] = [
  { value: "admin", label: "Administrator", description: "Full access, users and settings" },
  { value: "finance_manager", label: "Finance manager", description: "All finance work, approves payments" },
  { value: "accountant", label: "Accountant", description: "Manages expenses, prepares and confirms payments" },
  { value: "viewer", label: "Viewer", description: "Read-only access to dashboards and reports" },
];

export const CURRENCIES = ["BHD", "SAR", "QAR", "KWD", "AED", "OMR", "EGP", "USD", "EUR", "GBP"];

// Indicative pegged rates to BHD (1 unit = x BHD). Editable in Settings.
export const DEFAULT_FX: Record<string, number> = {
  BHD: 1,
  SAR: 0.10027,
  QAR: 0.1033,
  AED: 0.10238,
  KWD: 1.2245,
  OMR: 0.97792,
  USD: 0.376,
  EGP: 0.0076,
  EUR: 0.41,
  GBP: 0.48,
};

export const DEFAULT_SETTINGS: Settings = {
  companyName: "Lola Group",
  simpleMode: true,
  baseCurrency: "BHD",
  fxRates: DEFAULT_FX,
  varianceThresholdPct: 15,
  upcomingDays: 14,
  renewalAlertDays: 60,
  scheduleMonthsAhead: 3,
  categories: [
    "Rent & leases",
    "Software & subscriptions",
    "Cloud & hosting",
    "Telecom & internet",
    "Utilities",
    "Marketing & advertising",
    "Maintenance & repairs",
    "Insurance",
    "Professional fees",
    "Government & licences",
    "Logistics & delivery",
    "Bank charges",
    "Staff services",
    "Other",
  ],
  departments: ["Management", "Finance", "Operations", "Marketing", "Technology", "HR", "Kitchen / Production"],
  costCenters: ["HQ", "Cloud kitchen", "Factory", "Online"],
};

export const SEED_ENTITIES = [
  { name: "Lola Online Services W.L.L", shortCode: "LOS-BH", country: "Bahrain", currency: "BHD" },
  { name: "Lola Cake W.L.L", shortCode: "LC-BH", country: "Bahrain", currency: "BHD" },
  { name: "Lola Elkaik for Trading", shortCode: "LE-KSA", country: "Saudi Arabia", currency: "SAR" },
  { name: "Lola Cake for Trading", shortCode: "LC-QA", country: "Qatar", currency: "QAR" },
  { name: "Lola Kuwait", shortCode: "LOLA-KW", country: "Kuwait", currency: "KWD" },
  { name: "Lola Commercial & Electronic Services", shortCode: "LCES-UAE", country: "United Arab Emirates", currency: "AED" },
];

export const CHART_COLORS = ["#2f5bea", "#14b8a6", "#f59e0b", "#8b5cf6", "#ef4444", "#0ea5e9", "#22c55e", "#ec4899", "#64748b", "#a16207"];
