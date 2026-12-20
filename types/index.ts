export type InvoiceStatus = 'draft' | 'sent' | 'pending' | 'paid' | 'overdue' | 'cancelled';
export type PaymentStatus = 'COMPLETED' | 'PENDING' | 'FAILED' | 'REFUNDED' | 'EXPIRED' | 'CANCELLED';

export interface Profile {
  id: string;
  business_name?: string | null;
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  currency: string;
  tax_id?: string | null;
  logo_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  user_id: string;
  name: string;
  email: string;
  phone?: string | null;
  business_name?: string | null;
  billing_address?: string | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface InvoiceItem {
  id?: string;
  invoice_id?: string;
  description: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  order_index?: number;
}

export interface Invoice {
  id: string;
  user_id: string;
  customer_id?: string | null;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  status: InvoiceStatus;
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  currency: string;
  notes?: string | null;
  terms?: string | null;
  share_token: string;
  created_at: string;
  updated_at: string;
  // Joins
  customer?: Customer | null;
  customers?: Customer | null;
  items?: InvoiceItem[];
  invoice_items?: InvoiceItem[];
  profiles?: Profile | null;
}

export interface Payment {
  id: string;
  user_id: string;
  invoice_id: string;
  customer_id?: string | null;
  gateway?: string | null;
  paypal_order_id?: string | null;
  paypal_capture_id?: string | null;
  safepay_tracker?: string | null;
  safepay_transaction_ref?: string | null;
  safepay_state?: string | null;
  amount: number;
  currency: string;
  status: PaymentStatus;
  payment_method: string;
  payer_email?: string | null;
  payer_name?: string | null;
  raw_details?: any;
  created_at: string;
  updated_at?: string;
  // Joins
  invoice?: Invoice | null;
  invoices?: Invoice | null;
  customer?: Customer | null;
  customers?: Customer | null;
}

export interface DashboardStats {
  totalRevenue: number;
  paidInvoicesCount: number;
  pendingInvoicesCount: number;
  overdueInvoicesCount: number;
  totalCustomersCount: number;
  recentInvoices: Invoice[];
  recentPayments: Payment[];
  monthlyRevenue: Array<{ month: string; revenue: number }>;
}

export interface AIGeneratedInvoice {
  customerName?: string;
  customerEmail?: string;
  customerBusiness?: string;
  invoiceNumber?: string;
  dueDateDays?: number;
  items: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
  }>;
  taxRate?: number;
  discountAmount?: number;
  notes?: string;
  currency?: string;
}
