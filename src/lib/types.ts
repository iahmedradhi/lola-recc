export type Role = "admin" | "finance_manager" | "accountant" | "viewer";

export type Frequency = "weekly" | "monthly" | "quarterly" | "semiannual" | "annual" | "custom";

export type PaymentMethod = "bank_transfer" | "cheque" | "card_auto" | "card_manual" | "cash" | "direct_debit";

export type ExpenseStatus = "active" | "paused" | "cancelled" | "expired";

export type PaymentStatus =
  | "scheduled"
  | "awaiting_invoice"
  | "pending"
  | "prepared"
  | "approved"
  | "awaiting_confirmation"
  | "paid"
  | "reconciled"
  | "cancelled";

export interface Entity {
  id: string;
  name: string;
  shortCode: string;
  country: string;
  currency: string;
  vatNumber?: string;
  crNumber?: string;
  address?: string;
  active: boolean;
  createdAt?: string;
}

export interface Vendor {
  id: string;
  name: string;
  category?: string;
  contactName?: string;
  email?: string;
  phone?: string;
  website?: string;
  country?: string;
  defaultCurrency?: string;
  vatNumber?: string;
  beneficiaryName?: string;
  bankName?: string;
  iban?: string;
  accountNumber?: string;
  swift?: string;
  bankAddress?: string;
  notes?: string;
  active: boolean;
  createdAt?: string;
}

export interface PaymentAccount {
  id: string;
  name: string;
  type: "bank" | "card" | "cheque_book" | "cash";
  entityId: string;
  bankName?: string;
  accountNumberMasked?: string;
  iban?: string;
  cardLast4?: string;
  cardHolder?: string;
  currency: string;
  notes?: string;
  active: boolean;
  createdAt?: string;
}

export interface Expense {
  id: string;
  code: string;
  name: string;
  vendorId: string;
  description?: string;
  entityId: string;
  department?: string;
  costCenter?: string;
  category: string;
  subcategory?: string;
  responsible?: string;

  billingFrequency: Frequency;
  paymentFrequency: Frequency;
  customIntervalDays?: number;
  startDate: string;
  endDate?: string;
  nextInvoiceDate?: string;
  nextPaymentDate: string;
  autoRenewal: boolean;
  renewalDate?: string;
  noticePeriodDays?: number;

  costType: "fixed" | "variable";
  expectedAmount: number;
  /** Credit the vendor holds for this account, used up by future bills. */
  creditBalance?: number;
  minAmount?: number;
  maxAmount?: number;
  currency: string;
  vatTreatment: "standard" | "zero" | "exempt" | "out_of_scope" | "reverse_charge" | "included";
  varianceThresholdPct?: number;

  paymentMethod: PaymentMethod;
  paymentAccountId?: string;
  automatic: boolean;
  beneficiaryName?: string;
  bankName?: string;
  bankAccountDetails?: string;
  paymentInstructions?: string;
  chequeDetails?: string;
  invoiceRequired: boolean;

  status: ExpenseStatus;
  archived: boolean;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
}

export interface Payment {
  id: string;
  expenseId: string;
  entityId: string;
  vendorId: string;
  period: string; // YYYY-MM of due date
  dueDate: string;
  /** Date the recurring schedule planned this payment for. Set once its due date is changed by hand. */
  scheduledFor?: string;
  expectedAmount: number;
  currency: string;
  paymentMethod: PaymentMethod;
  paymentAccountId?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  invoiceAmount?: number;
  invoiceDocId?: string;
  amountToPay?: number;
  /** Cash paid. Excludes anything taken from the account's credit. */
  paidAmount?: number;
  creditUsed?: number;
  paidDate?: string;
  reference?: string;
  chequeNumber?: string;
  proofDocId?: string;
  status: PaymentStatus;
  preparedBy?: string;
  preparedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  confirmedBy?: string;
  confirmedAt?: string;
  notes?: string;
  adHoc?: boolean;
  createdAt?: string;
}

export type DocType = "invoice" | "contract" | "receipt" | "payment_proof" | "quotation" | "other";

export interface DocRecord {
  id: string;
  name: string;
  docType: DocType;
  entityId: string;
  expenseId?: string;
  paymentId?: string;
  vendorId?: string;
  storage: "firestore" | "link";
  url?: string;
  mimeType?: string;
  size?: number;
  chunkCount?: number;
  notes?: string;
  uploadedBy?: string;
  uploadedAt?: string;
}

export interface AppUser {
  id: string; // uid
  email: string;
  name: string;
  role: Role;
  entityIds: string[]; // empty = all entities
  active: boolean;
  createdAt?: string;
  lastLoginAt?: string;
}

export interface Invite {
  id: string; // lowercase email
  email: string;
  name: string;
  role: Role;
  entityIds: string[];
  invitedBy?: string;
  createdAt?: string;
}

export interface ActivityEntry {
  id: string;
  at: string;
  uid: string;
  userName: string;
  action: string;
  targetType: string;
  targetId?: string;
  summary: string;
  entityId?: string;
}

export interface Settings {
  baseCurrency: string;
  fxRates: Record<string, number>; // 1 unit of currency = x base currency
  varianceThresholdPct: number;
  upcomingDays: number;
  renewalAlertDays: number;
  scheduleMonthsAhead: number;
  categories: string[];
  departments: string[];
  costCenters: string[];
  companyName: string;
  simpleMode: boolean;
}
