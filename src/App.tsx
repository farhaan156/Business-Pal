import { useState, useRef, useEffect, useCallback } from "react"
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from "recharts"
import {
  LayoutDashboard, TrendingUp, ScanLine, MessageSquare, Upload,
  AlertTriangle, CheckCircle, Package, Camera, ChevronRight,
  Send, Bot, User, ArrowDown, ArrowUp, Menu, ShoppingCart, Wrench,
  Eye, EyeOff, ChevronLeft, Sparkles, Building2, Globe, Lock,
  UserCircle, LogOut, FileSpreadsheet, Check, Calendar as CalendarIcon,
  Bell, Trash2, X, Clock, FileText
} from "lucide-react"
import logoImg from "@/imports/image0.jpeg"
import jsPDF from "jspdf"

// ─── Types ────────────────────────────────────────────────────────────────────

interface StockItem {
  id: string
  name: string
  category: string
  price: number
  stock: number
  minStock: number
  sku: string
  compatible?: string[]
}

interface CalendarEvent {
  id: string
  title: string
  date: string      // "YYYY-MM-DD"
  time: string       // "HH:MM", 24hr
  notes?: string
  reminder: boolean
}

interface CashflowPoint {
  date: string
  balance: number
  income: number
  expenses: number
}

interface BusinessProfile {
  firstName: string
  lastName: string
  country: string
  currency: string
  currencySymbol: string
  businessName: string
  businessType: string
  email: string
  password: string
  inventory: StockItem[]
  events: CalendarEvent[]
  cashflowData?: CashflowPoint[]
  termsAcceptedAt?: string
}

type AppMode = "landing" | "login" | "signup" | "setup" | "owner" | "customer"
type View = "dashboard" | "cashflow" | "scanner" | "chat" | "calendar"

// ─── Template Inventory (used as base when user uploads file) ─────────────────

const buildTemplateInventory = (uploadedItems: Partial<StockItem>[]): StockItem[] =>
  uploadedItems.map((item, i) => ({
    id: String(i + 1),
    name: item.name || `Item ${i + 1}`,
    category: item.category || "General",
    price: item.price || 0,
    stock: item.stock || 0,
    minStock: item.minStock || Math.max(2, Math.floor((item.stock || 0) * 0.2)),
    sku: item.sku || `SKU-${String(i + 1).padStart(4, "0")}`,
    compatible: item.compatible || [],
  }))

const defaultTemplateInventory: StockItem[] = [
  { id: "1", name: "Product A – Standard", category: "Category 1", price: 250, stock: 30, minStock: 8, sku: "PRD-001", compatible: [] },
  { id: "2", name: "Product B – Premium", category: "Category 1", price: 480, stock: 15, minStock: 5, sku: "PRD-002", compatible: [] },
  { id: "3", name: "Service Package Basic", category: "Services", price: 1200, stock: 99, minStock: 1, sku: "SVC-001", compatible: [] },
  { id: "4", name: "Service Package Pro", category: "Services", price: 2800, stock: 99, minStock: 1, sku: "SVC-002", compatible: [] },
  { id: "5", name: "Supply Item X", category: "Supplies", price: 95, stock: 4, minStock: 10, sku: "SUP-001", compatible: [] },
  { id: "6", name: "Supply Item Y", category: "Supplies", price: 140, stock: 22, minStock: 6, sku: "SUP-002", compatible: [] },
  { id: "7", name: "Equipment Part – Type 1", category: "Parts", price: 620, stock: 8, minStock: 3, sku: "EQP-001", compatible: [] },
  { id: "8", name: "Equipment Part – Type 2", category: "Parts", price: 890, stock: 2, minStock: 4, sku: "EQP-002", compatible: [] },
]

const cashflowData = [
  { date: "01 Aug", balance: 42000, income: 18000, expenses: 11000 },
  { date: "05 Aug", balance: 49000, income: 22000, expenses: 8000 },
  { date: "10 Aug", balance: 38000, income: 9000, expenses: 19000 },
  { date: "15 Aug", balance: 44000, income: 15000, expenses: 12000 },
  { date: "20 Aug", balance: 31000, income: 7000, expenses: 21000 },
  { date: "25 Aug", balance: 18000, income: 6000, expenses: 16000 },
  { date: "30 Aug", balance: 10200, income: 4000, expenses: 11800 },
  { date: "05 Sep", balance: 22000, income: 18000, expenses: 6200 },
  { date: "10 Sep", balance: 34000, income: 20000, expenses: 8000 },
]

// Derives real, live stats from whatever cashflow series is currently active
// (uploaded statement if present, otherwise the bundled demo series) so every
// screen — dashboard, cashflow view, and the AI chat — shows the SAME numbers
// instead of separate hardcoded strings that silently drift out of sync.
interface CashflowStats {
  currentBalance: number
  minBalance: number
  minDate: string
  totalIncome: number
  totalExpenses: number
  net: number
  isShortfall: boolean
}

function computeCashflowStats(points: CashflowPoint[]): CashflowStats {
  if (points.length === 0) {
    return { currentBalance: 0, minBalance: 0, minDate: "", totalIncome: 0, totalExpenses: 0, net: 0, isShortfall: false }
  }
  const currentBalance = points[points.length - 1].balance
  let minPoint = points[0]
  for (const p of points) if (p.balance < minPoint.balance) minPoint = p
  const totalIncome = points.reduce((s, p) => s + p.income, 0)
  const totalExpenses = points.reduce((s, p) => s + p.expenses, 0)
  return {
    currentBalance,
    minBalance: minPoint.balance,
    minDate: minPoint.date,
    totalIncome,
    totalExpenses,
    net: totalIncome - totalExpenses,
    isShortfall: minPoint.balance < 0,
  }
}

const COUNTRIES: { name: string; currency: string; symbol: string }[] = [
  { name: "South Africa", currency: "ZAR", symbol: "R" },
  { name: "United States", currency: "USD", symbol: "$" },
  { name: "United Kingdom", currency: "GBP", symbol: "£" },
  { name: "Nigeria", currency: "NGN", symbol: "₦" },
  { name: "Kenya", currency: "KES", symbol: "KSh" },
  { name: "Ghana", currency: "GHS", symbol: "GH₵" },
  { name: "Zimbabwe", currency: "USD", symbol: "$" },
  { name: "Zambia", currency: "ZMW", symbol: "ZK" },
  { name: "Tanzania", currency: "TZS", symbol: "TSh" },
  { name: "Uganda", currency: "UGX", symbol: "USh" },
  { name: "Botswana", currency: "BWP", symbol: "P" },
  { name: "Namibia", currency: "NAD", symbol: "N$" },
  { name: "Australia", currency: "AUD", symbol: "A$" },
  { name: "Canada", currency: "CAD", symbol: "CA$" },
  { name: "India", currency: "INR", symbol: "₹" },
]

const BUSINESS_TYPES = [
  "Auto Parts & Accessories",
  "Hardware & Building",
  "Spaza / General Store",
  "Wholesale & Distribution",
  "Restaurant & Food",
  "Clothing & Fashion",
  "Electronics & Tech",
  "Pharmacy & Health",
  "Beauty & Cosmetics",
  "Furniture & Home",
  "Agricultural Supplies",
  "Professional Services",
  "Other",
]

// ─── Parse uploaded CSV/TSV ───────────────────────────────────────────────────

function parseInventoryFile(text: string): Partial<StockItem>[] {
  const lines = text.trim().split(/\r?\n/).filter(Boolean)
  if (lines.length < 2) return []
  const headers = lines[0].split(/[,\t;]/).map(h => h.trim().toLowerCase())
  return lines.slice(1).map((line, i) => {
    const cols = line.split(/[,\t;]/).map(c => c.trim().replace(/^["']|["']$/g, ""))
    const get = (keys: string[]) => {
      for (const k of keys) {
        const idx = headers.findIndex(h => h.includes(k))
        if (idx !== -1 && cols[idx]) return cols[idx]
      }
      return ""
    }
    const priceRaw = get(["price", "cost", "amount", "rate"]).replace(/[^0-9.]/g, "")
    const stockRaw = get(["stock", "qty", "quantity", "count", "units"]).replace(/[^0-9]/g, "")
    const minRaw = get(["min", "minimum", "reorder", "threshold"]).replace(/[^0-9]/g, "")
    return {
      id: String(i + 1),
      name: get(["name", "item", "product", "description", "desc"]) || `Item ${i + 1}`,
      category: get(["category", "type", "dept", "group", "class"]) || "General",
      price: priceRaw ? parseFloat(priceRaw) : Math.floor(Math.random() * 500 + 50),
      stock: stockRaw ? parseInt(stockRaw) : Math.floor(Math.random() * 40 + 5),
      minStock: minRaw ? parseInt(minRaw) : 5,
      sku: get(["sku", "code", "ref", "barcode", "id"]) || `SKU-${String(i + 1).padStart(4, "0")}`,
      compatible: [],
    }
  })
}

// Parses a bank statement CSV/TSV export into running-balance points for the
// cashflow chart. Accepts common column header variants and tolerates rows
// that only have a signed "amount" column instead of separate credit/debit.
function parseBankStatementFile(text: string): CashflowPoint[] {
  const lines = text.trim().split(/\r?\n/).filter(Boolean)
  if (lines.length < 2) return []
  const headers = lines[0].split(/[,\t;]/).map(h => h.trim().toLowerCase())
  const findCol = (keys: string[]) => headers.findIndex(h => keys.some(k => h.includes(k)))

  const dateIdx = findCol(["date"])
  const creditIdx = findCol(["credit", "income", "deposit", "in"])
  const debitIdx = findCol(["debit", "expense", "withdrawal", "out"])
  const amountIdx = findCol(["amount", "value"])
  const balanceIdx = findCol(["balance"])

  const toNum = (v: string) => {
    const n = parseFloat((v || "").replace(/[^0-9.-]/g, ""))
    return Number.isFinite(n) ? n : 0
  }

  const rows = lines.slice(1).map(line => line.split(/[,\t;]/).map(c => c.trim().replace(/^["']|["']$/g, "")))

  let runningBalance = balanceIdx !== -1 ? toNum(rows[0][balanceIdx]) : 0
  const points: CashflowPoint[] = rows.map((cols, i) => {
    let income = creditIdx !== -1 ? toNum(cols[creditIdx]) : 0
    let expenses = debitIdx !== -1 ? Math.abs(toNum(cols[debitIdx])) : 0
    if (creditIdx === -1 && debitIdx === -1 && amountIdx !== -1) {
      const amt = toNum(cols[amountIdx])
      if (amt >= 0) income = amt
      else expenses = Math.abs(amt)
    }
    const dateRaw = dateIdx !== -1 ? cols[dateIdx] : ""
    const parsedDate = dateRaw ? new Date(dateRaw) : null
    const label = parsedDate && !isNaN(parsedDate.getTime())
      ? parsedDate.toLocaleDateString("en-ZA", { day: "2-digit", month: "short" })
      : `Row ${i + 1}`

    if (balanceIdx !== -1) {
      runningBalance = toNum(cols[balanceIdx])
    } else {
      runningBalance += income - expenses
    }

    return { date: label, income, expenses, balance: runningBalance }
  })

  return points.filter(p => p.date)
}

// ─── Auto-generated Invoices ────────────────────────────────────────────────

interface InvoiceData {
  invoiceNumber: string
  date: string
  businessName: string
  sellerName: string
  sym: string
  lineItem: { name: string; qty: number; unitPrice: number }
  total: number
}

function titleCase(s: string): string {
  return s.trim().replace(/\s+/g, " ").split(" ")
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
}

// Parses natural-language sale statements like:
//   "Nike Shoes sold for R500"
//   "sold Nike Shoes for 500"
//   "sold 3 Nike Shoes for 500 each"
//   "invoice for Nike Shoes at R500"
function parseInvoiceCommand(input: string): { name: string; qty: number; unitPrice: number } | null {
  const trimmed = input.trim()
  const lower = trimmed.toLowerCase()
  if (!lower.includes("sold") && !lower.includes("invoice")) return null

  const CUR = "[a-z$₦₹£]*"

  let m = trimmed.match(new RegExp(`sold\\s+(\\d+)\\s+(.+?)\\s+for\\s+${CUR}\\s*(\\d+(?:\\.\\d+)?)\\s*each`, "i"))
  if (m) return { qty: parseInt(m[1]), name: titleCase(m[2]), unitPrice: parseFloat(m[3]) }

  m = trimmed.match(new RegExp(`(\\d+)\\s+(.+?)\\s+sold\\s+for\\s+${CUR}\\s*(\\d+(?:\\.\\d+)?)\\s*each`, "i"))
  if (m) return { qty: parseInt(m[1]), name: titleCase(m[2]), unitPrice: parseFloat(m[3]) }

  m = trimmed.match(new RegExp(`(.+?)\\s+sold\\s+for\\s+${CUR}\\s*(\\d+(?:\\.\\d+)?)`, "i"))
  if (m) return { qty: 1, name: titleCase(m[1]), unitPrice: parseFloat(m[2]) }

  m = trimmed.match(new RegExp(`^sold\\s+(.+?)\\s+for\\s+${CUR}\\s*(\\d+(?:\\.\\d+)?)`, "i"))
  if (m) return { qty: 1, name: titleCase(m[1]), unitPrice: parseFloat(m[2]) }

  m = trimmed.match(new RegExp(`invoice\\s+(?:for\\s+)?(.+?)\\s+(?:at|for)\\s+${CUR}\\s*(\\d+(?:\\.\\d+)?)`, "i"))
  if (m) return { qty: 1, name: titleCase(m[1]), unitPrice: parseFloat(m[2]) }

  return null
}

function buildInvoice(profile: BusinessProfile, item: { name: string; qty: number; unitPrice: number }): InvoiceData {
  return {
    invoiceNumber: `INV-${Date.now().toString().slice(-6)}`,
    date: new Date().toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" }),
    businessName: profile.businessName,
    sellerName: `${profile.firstName} ${profile.lastName}`.trim(),
    sym: profile.currencySymbol || "R",
    lineItem: item,
    total: item.qty * item.unitPrice,
  }
}

function downloadInvoicePDF(invoice: InvoiceData) {
  const doc = new jsPDF()
  const { sym } = invoice

  // Header band
  doc.setFillColor(217, 43, 43)
  doc.rect(0, 0, 210, 32, "F")
  doc.setTextColor(255, 255, 255)
  doc.setFont("helvetica", "bold")
  doc.setFontSize(22)
  doc.text("INVOICE", 14, 20)
  doc.setFont("helvetica", "normal")
  doc.setFontSize(10)
  doc.text(invoice.businessName, 196, 12, { align: "right" })
  doc.text(`Invoice #${invoice.invoiceNumber}`, 196, 18, { align: "right" })
  doc.text(invoice.date, 196, 24, { align: "right" })

  // Seller info
  doc.setTextColor(30, 30, 30)
  doc.setFontSize(10)
  doc.setFont("helvetica", "bold")
  doc.text("Billed by", 14, 44)
  doc.setFont("helvetica", "normal")
  doc.text(invoice.businessName, 14, 50)
  if (invoice.sellerName) doc.text(invoice.sellerName, 14, 55)

  // Line item table
  let y = 74
  doc.setFillColor(245, 245, 247)
  doc.rect(14, y - 6, 182, 9, "F")
  doc.setFont("helvetica", "bold")
  doc.setFontSize(9)
  doc.text("ITEM", 18, y)
  doc.text("QTY", 122, y)
  doc.text("UNIT PRICE", 145, y, { align: "left" })
  doc.text("TOTAL", 192, y, { align: "right" })

  y += 12
  doc.setFont("helvetica", "normal")
  doc.setFontSize(10)
  doc.text(invoice.lineItem.name, 18, y)
  doc.text(String(invoice.lineItem.qty), 122, y)
  doc.text(`${sym}${invoice.lineItem.unitPrice.toFixed(2)}`, 145, y)
  doc.text(`${sym}${invoice.total.toFixed(2)}`, 192, y, { align: "right" })

  y += 10
  doc.setDrawColor(225, 225, 225)
  doc.line(14, y, 196, y)

  y += 14
  doc.setFont("helvetica", "bold")
  doc.setFontSize(13)
  doc.setTextColor(217, 43, 43)
  doc.text(`Total Due: ${sym}${invoice.total.toFixed(2)}`, 196, y, { align: "right" })

  doc.setTextColor(150, 150, 150)
  doc.setFont("helvetica", "italic")
  doc.setFontSize(8.5)
  doc.text("Thank you for your business — generated by Business Pal", 14, 282)

  doc.save(`${invoice.invoiceNumber}.pdf`)
}

// ─── Shared helpers ───────────────────────────────────────────────────────────

const Input = ({
  label, type = "text", value, onChange, placeholder, icon: Icon, right
}: {
  label?: string; type?: string; value: string
  onChange: (v: string) => void; placeholder?: string
  icon?: React.ElementType; right?: React.ReactNode
}) => (
  <div className="flex flex-col gap-1.5">
    {label && <label className="text-white/50 text-xs font-medium">{label}</label>}
    <div className="relative">
      {Icon && <Icon size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/25 pointer-events-none" />}
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className={`w-full bg-white/[0.05] border border-white/10 rounded-xl py-3 text-sm text-white placeholder-white/20 outline-none focus:border-[#D92B2B]/60 focus:bg-white/[0.07] transition-all ${Icon ? "pl-9" : "pl-4"} ${right ? "pr-12" : "pr-4"}`}
      />
      {right && <div className="absolute right-3 top-1/2 -translate-y-1/2">{right}</div>}
    </div>
  </div>
)

const Select = ({ label, value, onChange, options, icon: Icon }: {
  label?: string; value: string; onChange: (v: string) => void
  options: { value: string; label: string }[]; icon?: React.ElementType
}) => (
  <div className="flex flex-col gap-1.5">
    {label && <label className="text-white/50 text-xs font-medium">{label}</label>}
    <div className="relative">
      {Icon && <Icon size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/25 pointer-events-none z-10" />}
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className={`w-full bg-white/[0.05] border border-white/10 rounded-xl py-3 text-sm text-white outline-none focus:border-[#D92B2B]/60 transition-all appearance-none ${Icon ? "pl-9" : "pl-4"} pr-4`}
      >
        <option value="" className="bg-[#13162a]">Select…</option>
        {options.map(o => <option key={o.value} value={o.value} className="bg-[#13162a]">{o.label}</option>)}
      </select>
    </div>
  </div>
)

// ─── Terms & Conditions ───────────────────────────────────────────────────────

const TERMS_EFFECTIVE_DATE = "September 12, 2026"
const TERMS_VERSION = "1.0"

const TERMS_SECTIONS: { title: string; body: string }[] = [
  {
    title: "1. User Responsibilities & Account Security",
    body: "Business Pal provides management tools to assist with invoicing, scheduling, customer communications, and inventory organization. You acknowledge and agree that:\n\n• You are solely responsible for maintaining the security of your account credentials.\n• You are responsible for all activities and data entered or generated under your account.\n• You agree to use the App in compliance with all applicable local and international business regulations.",
  },
  {
    title: "2. Invoicing Disclaimer & User Inspection Obligation",
    body: "CRITICAL OBLIGATION: Business Pal is NOT liable or responsible for any incorrect, inaccurate, incomplete, or faulty invoices generated by or sent through the App.\n\nAs the user, you must review and verify all invoices for accuracy — including pricing, tax calculations, item descriptions, and customer billing details — before sending them out to your customers.\n\nBusiness Pal shall not be held liable for any financial loss, tax penalties, client disputes, or lost revenue resulting from errors on invoices issued by your business.",
  },
  {
    title: "3. Inventory & Stock Loss Disclaimer",
    body: "LIMITATION OF LIABILITY: Business Pal is NOT responsible or liable for any inventory discrepancies, stock loss, theft, spoilage, shrinkage, misplaced stock, or miscalculated inventory quantities within your business operations.\n\nOur inventory tools are provided strictly to assist with record-keeping and tracking. Physical auditing, stock reconciliation, and safeguarding physical inventory remain your exclusive operational responsibility.",
  },
  {
    title: "4. Automated Customer Enquiries & Messaging Disclaimer",
    body: "Business Pal offers automated response and enquiry features. You acknowledge that:\n\n• Automated customer responses rely on user-configured rules or integrated AI algorithms. Oversight of customer relations remains your responsibility.\n• Business Pal is not liable for miscommunications, missed messages, delayed responses, or lost customer transactions resulting from automated enquiry tools.",
  },
  {
    title: "5. Schedule, Calendar & Task Management",
    body: "While Business Pal is designed to keep your entire schedule organized, we do not guarantee uninterrupted delivery of calendar notifications or task alerts. Business Pal is not responsible for double bookings, missed client appointments, or operational downtime.",
  },
  {
    title: "6. Intellectual Property & License",
    body: "All software, brand elements, trade secrets, logos, and code powering Business Pal remain the sole property of Business Pal. You are granted a limited, non-exclusive, non-transferable license to access and use the App for your internal business management.",
  },
  {
    title: "7. Data Protection, Privacy & Backups",
    body: "We implement industry-standard security measures to safeguard your business data. However, you are strongly advised to maintain independent backups of critical business data, financial records, and client info. Please review our Privacy Policy to understand how data is collected and processed.",
  },
  {
    title: "8. Service Availability (\"As Is\" Basis)",
    body: "Business Pal is provided on an \"AS IS\" and \"AS AVAILABLE\" basis. We make no warranties that the service will be uninterrupted, error-free, or entirely secure. Maintenance or software updates may temporarily affect availability.",
  },
  {
    title: "9. Limitation of Liability",
    body: "To the maximum extent permitted by law, Business Pal shall not be liable for any indirect, incidental, consequential, special, or punitive damages — including loss of profits, data, revenue, or business reputation — arising out of your use of the App.",
  },
  {
    title: "10. Account Termination & Modifications",
    body: "We reserve the right to suspend or terminate accounts that violate these Terms. We may update these Terms periodically; continued use of Business Pal after updates indicates acceptance of the revised Terms.",
  },
  {
    title: "11. Governing Law",
    body: "These Terms shall be governed by and construed in accordance with the laws of South Africa, without regard to conflict of law principles.",
  },
]

function TermsModal({
  onClose, mode = "view", onAccept
}: {
  onClose: () => void
  mode?: "view" | "accept"
  onAccept?: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[85vh] bg-[#13162a] border border-white/10 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] shrink-0">
          <div>
            <div className="text-white font-display font-bold text-base">Terms and Conditions of Service</div>
            <div className="text-white/30 text-[11px] font-mono mt-0.5">Effective {TERMS_EFFECTIVE_DATE} · v{TERMS_VERSION}</div>
          </div>
          <button onClick={onClose} className="text-white/40 hover:text-white transition-colors shrink-0 ml-3">
            <X size={20} />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-4 text-white/70 text-xs leading-relaxed">
          <p>
            Welcome to Business Pal. Business Pal is an all-in-one business management application designed
            specifically to manage your entire business seamlessly — simplifying inventory management,
            automating customer enquiries, streamlining promotions, and keeping your entire schedule organized.
          </p>
          <p>
            By downloading, accessing, or using Business Pal ("the App", "We", "Us", or "Our"), you ("User",
            "You", or "Your") agree to be bound by these Terms and Conditions ("Terms"). If you do not agree to
            these Terms, please do not use the App.
          </p>
          {TERMS_SECTIONS.map(section => (
            <div key={section.title}>
              <div className="text-white font-semibold text-xs mb-1">{section.title}</div>
              <p className="whitespace-pre-line">{section.body}</p>
            </div>
          ))}
          <div className="pt-2 border-t border-dashed border-white/10 text-white/40 text-[11px]">
            Business Pal — Driven by innovation, engineered for your success.<br />
            For inquiries, contact legal@businesspal.app
          </div>
        </div>

        <div className="px-5 py-4 border-t border-white/[0.08] shrink-0">
          {mode === "accept" ? (
            <button
              onClick={() => { onAccept?.(); onClose() }}
              className="w-full bg-[#D92B2B] hover:bg-[#B01F1F] text-white font-bold py-3 rounded-xl text-sm transition-all"
            >
              I Agree
            </button>
          ) : (
            <button
              onClick={onClose}
              className="w-full bg-white/[0.06] hover:bg-white/[0.10] border border-white/10 text-white font-semibold py-3 rounded-xl text-sm transition-all"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Landing Screen ───────────────────────────────────────────────────────────

function LandingScreen({ onLogin, onSignup }: { onLogin: () => void; onSignup: () => void }) {
  const [showTerms, setShowTerms] = useState(false)
  const receiptLines: [string, string][] = [
    ["Cashflow forecasting", "LIVE"],
    ["Stock & invoice scanner", "AI"],
    ["Owner + customer chat", "24/7"],
  ]

  return (
    <div className="min-h-screen bg-[#0f111a] flex flex-col items-center justify-center p-6 relative overflow-hidden">
      <div className="absolute -top-32 -right-24 w-96 h-96 bg-[#D92B2B]/20 rounded-full blur-[100px] pointer-events-none orb-drift" />
      <div className="absolute -bottom-32 -left-24 w-96 h-96 bg-[#1B3FA0]/15 rounded-full blur-[100px] pointer-events-none orb-drift-slow" />
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-72 h-72 bg-[#D4A017]/[0.06] rounded-full blur-[110px] pointer-events-none" />

      <div className="w-full max-w-sm relative stagger-in flex flex-col gap-6">
        {/* Wordmark row */}
        <div className="flex items-center gap-3">
          <div className="relative shrink-0">
            <div className="absolute inset-0 bg-[#D92B2B]/40 blur-xl rounded-2xl scale-90" />
            <img src={logoImg} alt="Business Pal" className="w-12 h-12 rounded-2xl object-cover relative shadow-xl shadow-red-900/30 glow-ring" />
          </div>
          <div className="min-w-0">
            <div className="text-2xl font-display font-bold tracking-tight text-gradient-brand leading-none">Business Pal</div>
            <div className="inline-flex items-center gap-1.5 mt-1.5 px-2 py-0.5 rounded-full border border-white/10 bg-white/[0.04] glass-panel">
              <Sparkles size={9} className="text-[#D4A017]" />
              <span className="text-white/45 text-[9px] font-mono uppercase tracking-[0.16em]">Powered by Claude AI</span>
            </div>
          </div>
        </div>

        {/* Headline */}
        <div>
          <h1 className="text-3xl font-display font-bold text-white leading-[1.12] tracking-tight">
            Every sale, every <span className="text-gradient-brand">cent</span>, accounted for.
          </h1>
          <p className="text-white/40 text-sm leading-relaxed mt-3 max-w-[300px]">
            Cashflow forecasting, stock tracking and an AI that runs the books with you — built for owners who don't have time for spreadsheets.
          </p>
        </div>

        {/* Signature: a digital receipt, torn at the base — the paper ledger this app replaces */}
        <div className="relative">
          <div className="bg-[#13162a] bg-ledger rounded-t-2xl border border-white/[0.08] pt-5 px-5 pb-7 receipt-tear relative overflow-hidden card-premium">
            <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-[#D92B2B] via-[#D4A017] to-[#1B3FA0]" />
            <div className="flex items-center justify-between mb-4">
              <span className="font-mono text-[10px] text-white/35 uppercase tracking-[0.16em]">Your Business, Digitised</span>
              <span className="font-mono text-[10px] text-white/25">No. 001</span>
            </div>
            <div className="space-y-3 font-mono text-xs">
              {receiptLines.map(([label, tag]) => (
                <div key={label} className="flex items-center justify-between text-white/65">
                  <span className="flex items-center gap-2"><Check size={12} className="text-[#D92B2B] shrink-0" />{label}</span>
                  <span className="text-white/30 tracking-wide">{tag}</span>
                </div>
              ))}
            </div>
            <div className="mt-5 pt-3 border-t border-dashed border-white/15 flex items-center justify-between">
              <span className="font-mono text-[10px] text-white/30 uppercase tracking-[0.16em]">Total</span>
              <span className="font-display font-bold text-white text-sm">Peace of mind</span>
            </div>
          </div>
          <div className="barcode-rule -mt-px" />
        </div>

        {/* CTAs */}
        <div className="w-full space-y-3">
          <button
            onClick={onSignup}
            className="btn-shine w-full bg-gradient-to-b from-[#e6403f] to-[#B01F1F] hover:from-[#f04e4d] hover:to-[#c22323] text-white font-bold py-4 rounded-2xl text-base transition-all shadow-lg shadow-red-900/40 hover:shadow-red-900/60 hover:-translate-y-0.5 active:translate-y-0"
          >
            Get Started — Sign Up
          </button>
          <button
            onClick={onLogin}
            className="w-full bg-white/[0.06] hover:bg-white/[0.10] border border-white/10 text-white font-semibold py-4 rounded-2xl text-base transition-all glass-panel"
          >
            I already have an account
          </button>
        </div>

        <button
          onClick={() => setShowTerms(true)}
          className="flex items-center justify-center gap-1.5 text-white/25 hover:text-white/50 text-[11px] font-mono transition-colors"
        >
          <FileText size={11} /> Terms and Conditions
        </button>
      </div>

      {showTerms && <TermsModal mode="view" onClose={() => setShowTerms(false)} />}
    </div>
  )
}

// ─── Login Screen ─────────────────────────────────────────────────────────────

function LoginScreen({
  onBack, onOwnerLogin, onCustomerAccess, profiles
}: {
  onBack: () => void
  onOwnerLogin: (p: BusinessProfile) => void
  onCustomerAccess: (p: BusinessProfile) => void
  profiles: BusinessProfile[]
}) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPw, setShowPw] = useState(false)
  const [role, setRole] = useState<"owner" | "customer">("owner")
  const [error, setError] = useState("")

  const handleLogin = () => {
    setError("")
    if (role === "customer") {
      const profile = profiles.find(p => p.businessName.toLowerCase() === email.toLowerCase() || p.email.toLowerCase() === email.toLowerCase())
      if (!profile) { setError("Business not found. Check the business name or email."); return }
      onCustomerAccess(profile)
      return
    }
    const profile = profiles.find(p => (p.email.toLowerCase() === email.toLowerCase()) && p.password === password)
    if (!profile) { setError("Incorrect email or password."); return }
    onOwnerLogin(profile)
  }

  return (
    <div className="min-h-screen bg-[#0f111a] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <button onClick={onBack} className="flex items-center gap-2 text-white/40 hover:text-white text-sm mb-8 transition-colors">
          <ChevronLeft size={16} /> Back
        </button>

        <div className="flex items-center gap-3 mb-8">
          <img src={logoImg} alt="Business Pal" className="w-10 h-10 rounded-xl object-cover" />
          <div>
            <div className="text-white font-bold">Welcome back</div>
            <div className="text-white/30 text-xs">Sign in to continue</div>
          </div>
        </div>

        {/* Role toggle */}
        <div className="bg-white/[0.05] border border-white/[0.07] rounded-xl p-1 flex gap-1 mb-6">
          {(["owner", "customer"] as const).map(r => (
            <button
              key={r}
              onClick={() => { setRole(r); setError("") }}
              className={`flex-1 py-2.5 rounded-lg text-sm font-semibold transition-all flex items-center justify-center gap-2 ${
                role === r ? (r === "owner" ? "bg-[#D92B2B] text-white" : "bg-[#1B3FA0] text-white") : "text-white/35 hover:text-white/60"
              }`}
            >
              {r === "owner" ? <Wrench size={14} /> : <ShoppingCart size={14} />}
              {r === "owner" ? "Business Owner" : "Customer"}
            </button>
          ))}
        </div>

        <div className="space-y-4">
          <Input
            label={role === "customer" ? "Business Name or Email" : "Email Address"}
            value={email}
            onChange={setEmail}
            placeholder={role === "customer" ? "e.g. BS Auto Parts" : "owner@example.com"}
            icon={role === "customer" ? Building2 : UserCircle}
          />
          {role === "owner" && (
            <Input
              label="Password"
              type={showPw ? "text" : "password"}
              value={password}
              onChange={setPassword}
              placeholder="Your password"
              icon={Lock}
              right={
                <button onClick={() => setShowPw(!showPw)} className="text-white/30 hover:text-white/60 transition-colors">
                  {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              }
            />
          )}
          {role === "customer" && (
            <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-3 text-xs text-blue-300/70">
              As a customer, just enter the business name or email to access their AI assistant — no password needed.
            </div>
          )}
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <button
            onClick={handleLogin}
            className="w-full bg-[#D92B2B] hover:bg-[#B01F1F] text-white font-bold py-3.5 rounded-xl text-sm transition-all mt-2 hover:-translate-y-0.5 active:translate-y-0"
          >
            {role === "customer" ? "Find Business" : "Sign In"}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Signup Flow ──────────────────────────────────────────────────────────────

const TOTAL_STEPS = 4

function isValidEmail(raw: string): boolean {
  const email = raw.trim()
  // Basic shape: something@something.tld
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false

  const domain = email.split("@")[1]
  const labels = domain.split(".")
  const tld = labels[labels.length - 1].toLowerCase()

  // Every domain label must be valid (letters/digits/hyphens, no leading/trailing hyphen)
  const labelPattern = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/i
  if (labels.some(l => !labelPattern.test(l))) return false

  // The TLD must be a real one — this catches common typos like ".con", ".cim", ".comm"
  return COMMON_TLDS.has(tld)
}

const COMMON_TLDS = new Set([
  "com", "net", "org", "edu", "gov", "mil", "int", "co", "io", "ai", "app", "dev", "xyz",
  "info", "biz", "me", "tv", "cc", "online", "store", "shop", "tech", "cloud", "digital",
  "us", "uk", "ca", "au", "nz", "za", "in", "de", "fr", "es", "it", "nl", "se", "no", "dk",
  "fi", "pl", "ru", "cn", "jp", "kr", "br", "mx", "ar", "cl", "ie", "pt", "gr", "ch", "at",
  "be", "sg", "hk", "tw", "th", "vn", "ph", "id", "my", "ae", "sa", "eg", "ng", "ke", "gh",
])

function SignupFlow({
  onBack, onComplete, existingProfiles
}: {
  onBack: () => void
  onComplete: (profile: Omit<BusinessProfile, "inventory" | "events">) => void
  existingProfiles: BusinessProfile[]
}) {
  const [step, setStep] = useState(1)
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")
  const [country, setCountry] = useState("")
  const [currency, setCurrency] = useState("")
  const [currencySymbol, setCurrencySymbol] = useState("")
  const [businessName, setBusinessName] = useState("")
  const [businessType, setBusinessType] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPw, setConfirmPw] = useState("")
  const [showPw, setShowPw] = useState(false)
  const [error, setError] = useState("")
  const [agreedToTerms, setAgreedToTerms] = useState(false)
  const [showTerms, setShowTerms] = useState(false)

  const handleCountryChange = (name: string) => {
    const c = COUNTRIES.find(x => x.name === name)
    setCountry(name)
    if (c) { setCurrency(c.currency); setCurrencySymbol(c.symbol) }
  }

  const validate = () => {
    setError("")
    if (step === 1) {
      if (!firstName.trim() || !lastName.trim()) { setError("Please enter your full name."); return false }
    }
    if (step === 2) {
      if (!country || !businessName.trim() || !businessType) { setError("Please fill in all fields."); return false }
    }
    if (step === 3) {
      if (!email.trim()) { setError("Please enter your email."); return false }
      if (!isValidEmail(email)) { setError("Please enter a valid email address."); return false }
      if (existingProfiles.some(p => p.email.toLowerCase() === email.trim().toLowerCase())) {
        setError("An account with this email already exists. Try signing in instead.")
        return false
      }
      if (password.length < 6) { setError("Password must be at least 6 characters."); return false }
      if (password !== confirmPw) { setError("Passwords do not match."); return false }
      if (!agreedToTerms) { setError("You must accept the Terms and Conditions to create an account."); return false }
    }
    return true
  }

  const next = () => {
    if (!validate()) return
    if (step < TOTAL_STEPS - 1) { setStep(s => s + 1) }
    else {
      onComplete({ firstName, lastName, country, currency, currencySymbol, businessName, businessType, email, password, termsAcceptedAt: new Date().toISOString() })
    }
  }

  const stepTitles = ["About You", "Your Business", "Account Security"]

  return (
    <div className="min-h-screen bg-[#0f111a] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <button onClick={step === 1 ? onBack : () => setStep(s => s - 1)} className="flex items-center gap-2 text-white/40 hover:text-white text-sm mb-6 transition-colors">
          <ChevronLeft size={16} /> {step === 1 ? "Back" : "Previous"}
        </button>

        {/* Progress */}
        <div className="flex items-center gap-2 mb-6">
          {Array.from({ length: TOTAL_STEPS - 1 }, (_, i) => (
            <div key={i} className={`h-1 flex-1 rounded-full transition-all duration-500 ${i + 1 <= step ? "bg-[#D92B2B]" : "bg-white/10"}`} />
          ))}
        </div>

        <div className="mb-6">
          <div className="text-white/30 text-xs font-mono mb-1">Step {step} of {TOTAL_STEPS - 1}</div>
          <h2 className="text-xl font-display font-bold text-white tracking-tight">{stepTitles[step - 1]}</h2>
        </div>

        <div className="space-y-4">
          {step === 1 && (
            <>
              <Input label="First Name" value={firstName} onChange={setFirstName} placeholder="e.g. Sipho" icon={UserCircle} />
              <Input label="Last Name" value={lastName} onChange={setLastName} placeholder="e.g. Dlamini" icon={UserCircle} />
            </>
          )}

          {step === 2 && (
            <>
              <Select
                label="Country"
                value={country}
                onChange={handleCountryChange}
                icon={Globe}
                options={COUNTRIES.map(c => ({ value: c.name, label: `${c.name} (${c.currency})` }))}
              />
              <Input label="Business Name" value={businessName} onChange={setBusinessName} placeholder="e.g. BS Auto Parts" icon={Building2} />
              <Select
                label="Business Type"
                value={businessType}
                onChange={setBusinessType}
                icon={Building2}
                options={BUSINESS_TYPES.map(t => ({ value: t, label: t }))}
              />
            </>
          )}

          {step === 3 && (
            <>
              <Input label="Email Address" type="email" value={email} onChange={setEmail} placeholder="owner@yourbusiness.com" icon={UserCircle} />
              <Input
                label="Create Password"
                type={showPw ? "text" : "password"}
                value={password}
                onChange={setPassword}
                placeholder="Min 6 characters"
                icon={Lock}
                right={
                  <button onClick={() => setShowPw(!showPw)} className="text-white/30 hover:text-white/60 transition-colors">
                    {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                }
              />
              <Input
                label="Confirm Password"
                type="password"
                value={confirmPw}
                onChange={setConfirmPw}
                placeholder="Re-enter password"
                icon={Lock}
              />
              {password && confirmPw && password === confirmPw && (
                <div className="flex items-center gap-2 text-emerald-400 text-xs">
                  <CheckCircle size={13} /> Passwords match
                </div>
              )}

              <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={agreedToTerms}
                  onChange={e => setAgreedToTerms(e.target.checked)}
                  className="mt-0.5 w-4 h-4 shrink-0 rounded border-white/20 bg-white/[0.05] accent-[#D92B2B] cursor-pointer"
                />
                <span className="text-white/50 text-xs leading-snug">
                  I have read and agree to the{" "}
                  <button
                    type="button"
                    onClick={e => { e.preventDefault(); setShowTerms(true) }}
                    className="text-[#D92B2B] hover:text-[#f04e4d] font-medium underline underline-offset-2 transition-colors"
                  >
                    Terms and Conditions
                  </button>
                </span>
              </label>
            </>
          )}

          {error && <p className="text-red-400 text-xs">{error}</p>}

          <button
            onClick={next}
            disabled={step === 3 && !agreedToTerms}
            className="w-full bg-[#D92B2B] hover:bg-[#B01F1F] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-[#D92B2B] text-white font-bold py-3.5 rounded-xl text-sm transition-all hover:-translate-y-0.5 active:translate-y-0 disabled:hover:translate-y-0"
          >
            {step < TOTAL_STEPS - 1 ? "Continue" : "Create Account"}
          </button>
        </div>
      </div>

      {showTerms && (
        <TermsModal
          mode="accept"
          onClose={() => setShowTerms(false)}
          onAccept={() => setAgreedToTerms(true)}
        />
      )}
    </div>
  )
}

// ─── Inventory Upload + AI Setup ──────────────────────────────────────────────

const SETUP_STEPS_LABELS = [
  "Reading your inventory file…",
  "Mapping product categories…",
  "Calculating stock levels…",
  "Setting up cashflow model…",
  "Configuring your AI assistant…",
  "Personalising your dashboard…",
  "Almost ready…",
]

function SetupScreen({
  profile, onReady
}: {
  profile: Omit<BusinessProfile, "inventory" | "events">
  onReady: (fullProfile: BusinessProfile) => void
}) {
  const [phase, setPhase] = useState<"upload" | "processing" | "done">("upload")
  const [setupStep, setSetupStep] = useState(0)
  const [fileName, setFileName] = useState("")
  const [inventory, setInventory] = useState<StockItem[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)

  const startProcessing = (inv: StockItem[]) => {
    setInventory(inv)
    setPhase("processing")
    setSetupStep(0)
    let idx = 0
    const tick = setInterval(() => {
      idx++
      setSetupStep(idx)
      if (idx >= SETUP_STEPS_LABELS.length) {
        clearInterval(tick)
        setTimeout(() => setPhase("done"), 400)
      }
    }, 600)
  }

  const handleFile = (file: File) => {
    setFileName(file.name)
    const reader = new FileReader()
    reader.onload = (e) => {
      const text = e.target?.result as string
      const parsed = parseInventoryFile(text)
      const inv = buildTemplateInventory(parsed.length > 0 ? parsed : [])
      startProcessing(inv.length > 0 ? inv : defaultTemplateInventory)
    }
    reader.readAsText(file)
  }

  const handleSkip = () => {
    setFileName("Default template")
    startProcessing(defaultTemplateInventory)
  }

  if (phase === "processing") {
    return (
      <div className="min-h-screen bg-[#0f111a] flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm flex flex-col items-center gap-8">
          <div className="relative w-20 h-20">
            <div className="absolute inset-0 border-4 border-[#D92B2B]/20 rounded-full" />
            <div className="absolute inset-0 border-4 border-[#D92B2B] rounded-full animate-spin border-t-transparent border-r-transparent" />
            <div className="absolute inset-4 flex items-center justify-center">
              <Sparkles size={24} className="text-[#D92B2B] animate-pulse" />
            </div>
          </div>

          <div className="text-center">
            <div className="text-white font-bold text-lg mb-1">AI is setting up your store</div>
            <div className="text-white/40 text-sm">{SETUP_STEPS_LABELS[Math.min(setupStep, SETUP_STEPS_LABELS.length - 1)]}</div>
          </div>

          <div className="w-full space-y-2">
            {SETUP_STEPS_LABELS.map((label, i) => (
              <div key={i} className="flex items-center gap-3 text-sm">
                <div className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 transition-all ${
                  i < setupStep ? "bg-emerald-500" : i === setupStep ? "bg-[#D92B2B] animate-pulse" : "bg-white/10"
                }`}>
                  {i < setupStep && <Check size={10} className="text-white" />}
                </div>
                <span className={i < setupStep ? "text-white/50 line-through" : i === setupStep ? "text-white" : "text-white/20"}>
                  {label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  if (phase === "done") {
    return (
      <div className="min-h-screen bg-[#0f111a] flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm flex flex-col items-center gap-6 text-center">
          <div className="w-20 h-20 bg-emerald-500/20 border-2 border-emerald-500/40 rounded-full flex items-center justify-center">
            <CheckCircle size={36} className="text-emerald-400" />
          </div>
          <div>
            <h2 className="text-2xl font-display font-bold text-white tracking-tight mb-2">You're all set!</h2>
            <p className="text-white/50 text-sm">
              <span className="text-white font-semibold">{profile.businessName}</span> is ready on Business Pal.
              {inventory.length > 0 && ` ${inventory.length} inventory items loaded.`}
            </p>
          </div>
          <button
            onClick={() => onReady({ ...profile, inventory, events: [] })}
            className="w-full bg-[#D92B2B] hover:bg-[#B01F1F] text-white font-bold py-4 rounded-2xl text-base transition-all hover:-translate-y-0.5 active:translate-y-0"
          >
            Open My Dashboard
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#0f111a] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-3 mb-8">
          <img src={logoImg} alt="Business Pal" className="w-10 h-10 rounded-xl object-cover" />
          <div>
            <div className="text-white font-bold">Last step, {profile.firstName}!</div>
            <div className="text-white/30 text-xs">Upload your inventory to get started</div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-[#13162a] bg-ledger card-lift border border-white/[0.06] rounded-2xl p-5">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-9 h-9 bg-[#D92B2B]/15 rounded-xl flex items-center justify-center">
                <FileSpreadsheet size={18} className="text-[#D92B2B]" />
              </div>
              <div>
                <div className="text-white font-semibold text-sm">Business Inventory File</div>
                <div className="text-white/35 text-xs">CSV, Excel, or TSV format</div>
              </div>
            </div>

            <div className="text-white/30 text-xs mb-4 space-y-1">
              <p>Your file should have columns like:</p>
              <div className="font-mono bg-white/5 rounded-lg p-2 text-white/40">
                name, category, price, stock, sku
              </div>
            </div>

            <label
              className="block border-2 border-dashed border-white/10 rounded-xl p-8 text-center cursor-pointer hover:border-[#D92B2B]/40 hover:bg-[#D92B2B]/5 transition-all group"
              onDragOver={e => e.preventDefault()}
              onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleFile(f) }}
            >
              {fileName ? (
                <div className="flex flex-col items-center gap-2">
                  <CheckCircle size={28} className="text-emerald-400" />
                  <div className="text-white text-sm font-medium">{fileName}</div>
                  <div className="text-white/30 text-xs">File selected</div>
                </div>
              ) : (
                <>
                  <Upload size={28} className="text-white/20 mx-auto mb-3 group-hover:text-[#D92B2B]/50 transition-colors" />
                  <div className="text-white/40 text-sm">Drop your file here, or tap to browse</div>
                  <div className="text-white/20 text-xs mt-1">.csv · .tsv · .txt</div>
                </>
              )}
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept=".csv,.tsv,.txt,.xlsx"
                onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f) }}
              />
            </label>
          </div>

          <button
            onClick={handleSkip}
            className="w-full bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 text-white/50 hover:text-white font-medium py-3 rounded-xl text-sm transition-all"
          >
            Skip — use sample inventory for now
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Owner Sidebar ────────────────────────────────────────────────────────────

const ownerNavItems = [
  { id: "dashboard" as View, label: "Dashboard", icon: LayoutDashboard },
  { id: "cashflow" as View, label: "Cashflow AI", icon: TrendingUp },
  { id: "scanner" as View, label: "Invoice Scanner", icon: ScanLine },
  { id: "calendar" as View, label: "Calendar", icon: CalendarIcon },
  { id: "chat" as View, label: "AI Assistant", icon: MessageSquare },
]

function OwnerSidebar({ view, setView, open, setOpen, profile, onLogout }: {
  view: View; setView: (v: View) => void; open: boolean
  setOpen: (o: boolean) => void; profile: BusinessProfile; onLogout: () => void
}) {
  const sym = profile.currencySymbol || "R"
  const lowStock = profile.inventory.filter(i => i.stock <= i.minStock)
  const todaysEvents = (profile.events || [])
    .filter(e => e.date === dateKey(new Date()))
    .sort((a, b) => a.time.localeCompare(b.time))
  const sidebarChartData = profile.cashflowData && profile.cashflowData.length > 0 ? profile.cashflowData : cashflowData
  const sidebarStats = computeCashflowStats(sidebarChartData)
  const [showTerms, setShowTerms] = useState(false)

  return (
    <>
      {open && <div className="fixed inset-0 bg-black/60 z-20 md:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed top-0 left-0 h-full z-30 flex flex-col bg-[#0a0c14] border-r border-white/[0.06] transition-transform duration-300 w-64 ${open ? "translate-x-0" : "-translate-x-full"} md:translate-x-0 md:static md:z-auto`}>
        <div className="flex items-center gap-3 px-5 py-5 border-b border-white/[0.06]">
          <div className="relative shrink-0">
            <div className="absolute inset-0 bg-[#D92B2B]/30 blur-lg rounded-xl scale-90" />
            <img src={logoImg} alt="Business Pal Logo" className="w-11 h-11 rounded-xl object-cover relative shadow-lg shadow-black/40" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-white text-sm truncate">{profile.businessName}</div>
            <div className="text-[10px] text-white/30 font-mono mt-0.5 flex items-center gap-1">
              <Wrench size={9} className="text-[#D92B2B]" /> Owner · {profile.currency}
            </div>
          </div>
        </div>

        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
          <div>
            <div className="text-[10px] text-white/30 font-mono uppercase tracking-[0.14em] mb-1">Cash balance</div>
            <div className="text-white font-display font-bold text-lg tabular-nums leading-none">{sym}{sidebarStats.currentBalance.toLocaleString()}</div>
          </div>
          <div className={`text-[10px] font-mono px-2 py-1 rounded-full ring-1 ${sidebarStats.net >= 0 ? "text-emerald-400 bg-emerald-400/10 ring-emerald-400/20" : "text-red-400 bg-red-400/10 ring-red-400/20"}`}>
            {sidebarStats.net >= 0 ? "+" : "-"}{sym}{Math.abs(sidebarStats.net).toLocaleString()}
          </div>
        </div>

        <nav className="flex-1 py-5 px-3 space-y-1 overflow-y-auto">
          <div className="px-3 text-[10px] text-white/25 font-mono uppercase tracking-[0.14em] mb-2">Menu</div>
          {ownerNavItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => { setView(id); setOpen(false) }}
              className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all overflow-hidden ${view === id ? "btn-shine bg-gradient-to-r from-[#e6403f] to-[#B01F1F] text-white shadow-lg shadow-red-900/40" : "text-white/50 hover:text-white hover:bg-white/[0.06]"}`}
            >
              {view === id && <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-4 bg-white/80 rounded-full" />}
              <Icon size={18} />
              {label}
            </button>
          ))}
        </nav>

        <div className="px-4 py-4 border-t border-white/[0.06] space-y-3">
          {todaysEvents.length > 0 && (
            <div className="bg-[#1B3FA0]/10 border border-[#1B3FA0]/30 rounded-xl p-3">
              <div className="text-xs text-[#5B7FE8] font-semibold mb-1.5 flex items-center gap-1.5">
                <CalendarIcon size={12} /> Today's Schedule
              </div>
              {todaysEvents.slice(0, 2).map(e => (
                <div key={e.id} className="text-white/70 text-xs leading-snug truncate">
                  {formatTime12h(e.time)} — {e.title}
                </div>
              ))}
              {todaysEvents.length > 2 && (
                <div className="text-white/30 text-[10px] mt-1">+{todaysEvents.length - 2} more</div>
              )}
            </div>
          )}
          {sidebarStats.isShortfall && (
            <div className="bg-[#D92B2B]/10 border border-[#D92B2B]/30 rounded-xl p-3">
              <div className="text-xs text-[#D92B2B] font-semibold mb-1">Cash Alert</div>
              <div className="text-white/70 text-xs leading-snug">Short <span className="text-white font-semibold">{sym}{Math.abs(sidebarStats.minBalance).toLocaleString()}</span>{sidebarStats.minDate ? ` around ${sidebarStats.minDate}` : ""}</div>
              <div className="text-white/40 text-[10px] mt-1">→ Check the Cashflow tab</div>
            </div>
          )}
          <button
            onClick={() => setShowTerms(true)}
            className="w-full flex items-center gap-2 text-white/30 hover:text-white text-xs py-2 px-3 rounded-lg hover:bg-white/5 transition-all"
          >
            <FileText size={13} /> Terms & Conditions
          </button>
          <button
            onClick={onLogout}
            className="w-full flex items-center gap-2 text-white/30 hover:text-white text-xs py-2 px-3 rounded-lg hover:bg-white/5 transition-all"
          >
            <LogOut size={13} /> Sign Out
          </button>
        </div>
      </aside>

      {showTerms && <TermsModal mode="view" onClose={() => setShowTerms(false)} />}
    </>
  )
}

// ─── Dashboard ────────────────────────────────────────────────────────────────

function Dashboard({ setView, profile }: { setView: (v: View) => void; profile: BusinessProfile }) {
  const sym = profile.currencySymbol || "R"
  const inv = profile.inventory
  const lowStock = inv.filter(i => i.stock <= i.minStock)
  const totalValue = inv.reduce((s, i) => s + i.price * i.stock, 0)
  const chartData = profile.cashflowData && profile.cashflowData.length > 0 ? profile.cashflowData : cashflowData
  const stats = computeCashflowStats(chartData)
  const greeting = (() => {
    const h = new Date().getHours()
    return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"
  })()

  return (
    <div className="space-y-6 stagger-in">
      <div>
        <h1 className="text-2xl font-display font-bold text-white tracking-tight">{greeting}, {profile.firstName}</h1>
        <p className="text-white/40 text-sm mt-1">{profile.businessName} · {profile.businessType}</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Cash Balance", value: `${sym}${stats.currentBalance.toLocaleString()}`, change: stats.net >= 0 ? `+${sym}${stats.net.toLocaleString()} net` : `-${sym}${Math.abs(stats.net).toLocaleString()} net`, up: stats.net >= 0, color: stats.net >= 0 ? "emerald" : "red", icon: TrendingUp, hero: true },
          { label: "Stock Value", value: `${sym}${totalValue.toLocaleString()}`, change: `${inv.length} items`, up: true, color: "blue", icon: Package },
          { label: "Low Stock", value: `${lowStock.length} items`, change: lowStock.length > 0 ? "Need reorder" : "All healthy", up: lowStock.length === 0, color: lowStock.length > 0 ? "red" : "emerald", icon: AlertTriangle },
          { label: "Lowest Projected", value: `${sym}${stats.minBalance.toLocaleString()}`, change: stats.minBalance < 0 ? `Shortfall on ${stats.minDate}` : stats.minDate ? `On ${stats.minDate}` : "No data yet", up: stats.minBalance >= 0, color: stats.minBalance < 0 ? "red" : "amber", icon: CalendarIcon },
        ].map((kpi) => {
          const accent = kpi.color === "emerald" ? "text-emerald-400" : kpi.color === "blue" ? "text-blue-400" : kpi.color === "red" ? "text-red-400" : "text-amber-400"
          const accentBg = kpi.color === "emerald" ? "bg-emerald-400/10" : kpi.color === "blue" ? "bg-blue-400/10" : kpi.color === "red" ? "bg-red-400/10" : "bg-amber-400/10"
          const accentRing = kpi.color === "emerald" ? "ring-emerald-400/20" : kpi.color === "blue" ? "ring-blue-400/20" : kpi.color === "red" ? "ring-red-400/20" : "ring-amber-400/20"
          return (
            <div
              key={kpi.label}
              className={`bg-[#13162a] bg-ledger card-lift card-premium border border-white/[0.06] rounded-2xl p-4 relative overflow-hidden ${kpi.hero ? "col-span-2 flex flex-col justify-between" : ""}`}
            >
              <div className={`absolute top-0 left-0 right-0 h-0.5 ${accentBg.replace("/10", "/50")}`} />
              <div className="flex items-start justify-between mb-2">
                <div className="text-white/40 text-xs font-medium">{kpi.label}</div>
                <div className={`${kpi.hero ? "w-9 h-9" : "w-6 h-6"} rounded-lg ${accentBg} ring-1 ${accentRing} flex items-center justify-center shrink-0`}>
                  <kpi.icon size={kpi.hero ? 16 : 12} className={accent} />
                </div>
              </div>
              <div className={`text-white font-display font-bold tabular-nums ${kpi.hero ? "text-3xl" : "text-xl"}`}>{kpi.value}</div>
              <div className={`text-xs mt-1 flex items-center gap-1 ${accent}`}>
                {kpi.up ? <ArrowUp size={10} /> : <ArrowDown size={10} />}{kpi.change}
              </div>
            </div>
          )
        })}
      </div>

      <div className="bg-[#13162a] bg-ledger card-lift card-premium border border-white/[0.06] rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="text-white font-semibold">Cashflow Forecast</div>
            <div className="text-white/40 text-xs mt-0.5">Next 30 days projection</div>
          </div>
          <button onClick={() => setView("cashflow")} className="text-[#D92B2B] text-xs flex items-center gap-1 hover:text-red-400 transition-colors">
            Full report <ChevronRight size={12} />
          </button>
        </div>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={profile.cashflowData && profile.cashflowData.length > 0 ? profile.cashflowData : cashflowData}>
              <defs>
                <linearGradient id="balGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#D92B2B" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#D92B2B" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
              <XAxis dataKey="date" tick={{ fill: "rgba(255,255,255,0.3)", fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "rgba(255,255,255,0.3)", fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${sym}${(v/1000).toFixed(0)}k`} />
              <Tooltip contentStyle={{ background: "#0a0c14", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, color: "#fff", fontSize: 12 }} formatter={(v) => [`${sym}${Number(v).toLocaleString()}`, ""]} />
              <Area type="monotone" dataKey="balance" stroke="#D92B2B" strokeWidth={2} fill="url(#balGrad)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <div onClick={() => setView("scanner")} className="bg-[#13162a] bg-ledger card-lift card-premium border border-white/[0.06] rounded-2xl p-5 cursor-pointer hover:border-[#D92B2B]/40 transition-all group">
          <div className="w-10 h-10 bg-[#D92B2B]/15 rounded-xl ring-1 ring-[#D92B2B]/20 flex items-center justify-center mb-3 group-hover:bg-[#D92B2B]/25 transition-colors">
            <ScanLine size={20} className="text-[#D92B2B]" />
          </div>
          <div className="text-white font-semibold mb-1">Invoice &amp; Stock Scanner</div>
          <div className="text-white/40 text-sm">Snap a photo → AI creates digital invoice + updates stock</div>
          <div className="text-[#D92B2B] text-xs mt-3 flex items-center gap-1 group-hover:gap-2 transition-all">Open scanner <ChevronRight size={12} /></div>
        </div>
        <div onClick={() => setView("chat")} className="bg-[#13162a] bg-ledger card-lift card-premium border border-white/[0.06] rounded-2xl p-5 cursor-pointer hover:border-blue-500/40 transition-all group">
          <div className="w-10 h-10 bg-blue-500/15 rounded-xl ring-1 ring-blue-400/20 flex items-center justify-center mb-3 group-hover:bg-blue-500/25 transition-colors">
            <MessageSquare size={20} className="text-blue-400" />
          </div>
          <div className="text-white font-semibold mb-1">Owner AI Assistant</div>
          <div className="text-white/40 text-sm">Manage stock, change prices, and get business insights via chat</div>
          <div className="text-blue-400 text-xs mt-3 flex items-center gap-1 group-hover:gap-2 transition-all">Open AI chat <ChevronRight size={12} /></div>
        </div>
        <div onClick={() => setView("calendar")} className="bg-[#13162a] bg-ledger card-lift card-premium border border-white/[0.06] rounded-2xl p-5 cursor-pointer hover:border-amber-400/40 transition-all group">
          <div className="w-10 h-10 bg-amber-400/15 rounded-xl ring-1 ring-amber-400/20 flex items-center justify-center mb-3 group-hover:bg-amber-400/25 transition-colors">
            <CalendarIcon size={20} className="text-amber-400" />
          </div>
          <div className="text-white font-semibold mb-1">Calendar &amp; Reminders</div>
          <div className="text-white/40 text-sm">Schedule follow-ups, deliveries and restock reminders</div>
          <div className="text-amber-400 text-xs mt-3 flex items-center gap-1 group-hover:gap-2 transition-all">Open calendar <ChevronRight size={12} /></div>
        </div>
      </div>

      {lowStock.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle size={16} className="text-amber-400" />
            <span className="text-amber-400 font-semibold text-sm">{lowStock.length} items need restocking</span>
          </div>
          <div className="space-y-2">
            {lowStock.map(item => (
              <div key={item.id} className="flex items-center justify-between text-sm bg-white/[0.03] rounded-lg px-3 py-2">
                <span className="text-white/70 flex items-center gap-2 min-w-0">
                  <Package size={13} className="text-amber-400/70 shrink-0" />
                  <span className="truncate">{item.name}</span>
                </span>
                <span className="text-amber-400 font-mono text-xs shrink-0 ml-3">{item.stock} left (min {item.minStock})</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Cashflow View ────────────────────────────────────────────────────────────

function CashflowView({ profile, setProfile }: { profile: BusinessProfile; setProfile: (p: BusinessProfile) => void }) {
  const sym = profile.currencySymbol || "R"
  const [uploadState, setUploadState] = useState<"idle" | "reading" | "error">("idle")
  const [uploadError, setUploadError] = useState("")
  const chartData = profile.cashflowData && profile.cashflowData.length > 0 ? profile.cashflowData : cashflowData
  const stats = computeCashflowStats(chartData)
  const isUsingRealData = !!(profile.cashflowData && profile.cashflowData.length > 0)

  const handleStatementFile = (file: File) => {
    setUploadError("")
    const name = file.name.toLowerCase()
    if (name.endsWith(".pdf")) {
      setUploadState("error")
      setUploadError("PDF parsing isn't wired up yet in this prototype — export your statement as CSV from your bank's app and upload that instead.")
      return
    }
    setUploadState("reading")
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result || "")
      const points = parseBankStatementFile(text)
      if (points.length === 0) {
        setUploadState("error")
        setUploadError("Couldn't find any rows to read — check the file has date, and either credit/debit or amount columns.")
        return
      }
      setProfile({ ...profile, cashflowData: points })
      setUploadState("idle")
    }
    reader.onerror = () => {
      setUploadState("error")
      setUploadError("Couldn't read that file — try again or use a different export.")
    }
    reader.readAsText(file)
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-white tracking-tight">Cashflow Forecast AI</h1>
        <p className="text-white/40 text-sm mt-1">Bank statements + sales data analysed automatically</p>
      </div>
      {stats.minBalance < chartData[0]?.balance * 0.15 || stats.isShortfall ? (
        <div className="bg-[#D92B2B]/15 border border-[#D92B2B]/40 rounded-2xl p-5 flex items-start gap-4">
          <div className="w-10 h-10 bg-[#D92B2B] rounded-xl flex items-center justify-center shrink-0">
            <AlertTriangle size={20} className="text-white" />
          </div>
          <div>
            <div className="text-white font-bold mb-1">{stats.isShortfall ? "Cash Shortfall Predicted" : "Cash Getting Tight"}</div>
            <div className="text-white/70 text-sm">
              {stats.isShortfall
                ? <>You'll be <span className="text-[#D92B2B] font-semibold">short {sym}{Math.abs(stats.minBalance).toLocaleString()}</span> around {stats.minDate}.</>
                : <>Balance drops to <span className="text-[#D92B2B] font-semibold">{sym}{stats.minBalance.toLocaleString()}</span> around {stats.minDate} — worth watching.</>}
            </div>
            <div className="mt-3 bg-white/5 rounded-xl p-3 text-sm text-white/60 border border-white/[0.06]">
              <strong className="text-white">Suggestion:</strong> Review any large payments due around {stats.minDate} and consider delaying non-urgent ones until after your next income deposit.
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-5 flex items-start gap-4">
          <div className="w-10 h-10 bg-emerald-500 rounded-xl flex items-center justify-center shrink-0">
            <CheckCircle size={20} className="text-white" />
          </div>
          <div>
            <div className="text-white font-bold mb-1">Cashflow Looking Healthy</div>
            <div className="text-white/70 text-sm">Balance stays positive across this period, with a projected low of <span className="text-emerald-400 font-semibold">{sym}{stats.minBalance.toLocaleString()}</span> around {stats.minDate}.</div>
          </div>
        </div>
      )}
      <div className="bg-[#13162a] bg-ledger card-lift border border-white/[0.06] rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <div>
            <div className="text-white font-semibold">Balance Forecast</div>
            <div className="text-white/40 text-xs">Aug – Sep 2026</div>
          </div>
          <div className="flex items-center gap-4 text-xs text-white/40">
            <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-[#D92B2B] inline-block rounded" /> Balance</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-emerald-400 inline-block rounded" /> Income</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-amber-400 inline-block rounded" /> Expenses</span>
          </div>
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="grad1" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#D92B2B" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#D92B2B" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="grad2" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#34d399" stopOpacity={0.2} />
                  <stop offset="95%" stopColor="#34d399" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
              <XAxis dataKey="date" tick={{ fill: "rgba(255,255,255,0.3)", fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "rgba(255,255,255,0.3)", fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${sym}${(v/1000).toFixed(0)}k`} />
              <Tooltip contentStyle={{ background: "#0a0c14", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 10, color: "#fff", fontSize: 12 }} formatter={(v) => [`${sym}${Number(v).toLocaleString()}`, ""]} />
              <Area type="monotone" dataKey="balance" stroke="#D92B2B" strokeWidth={2.5} fill="url(#grad1)" name="Balance" />
              <Area type="monotone" dataKey="income" stroke="#34d399" strokeWidth={1.5} fill="url(#grad2)" name="Income" />
              <Area type="monotone" dataKey="expenses" stroke="#f59e0b" strokeWidth={1.5} fill="transparent" strokeDasharray="4 2" name="Expenses" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="bg-[#13162a] bg-ledger card-lift border border-white/[0.06] rounded-2xl p-5">
        <div className="text-white font-semibold mb-1">Upload Bank Statement</div>
        <div className="text-white/40 text-sm mb-4">Reads a CSV export and updates the forecast above automatically</div>
        <label
          className="block border-2 border-dashed border-white/10 rounded-xl p-8 text-center cursor-pointer hover:border-[#D92B2B]/40 transition-colors group"
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleStatementFile(f) }}
        >
          <Upload size={28} className="text-white/20 mx-auto mb-3 group-hover:text-[#D92B2B]/60 transition-colors" />
          <div className="text-white/40 text-sm">
            {uploadState === "reading" ? "Reading statement…" : "Drop PDF or CSV here, or click to browse"}
          </div>
          <div className="text-white/20 text-xs mt-1">CSV works today · PDF export coming soon</div>
          <input
            type="file"
            className="hidden"
            accept=".pdf,.csv,.xlsx"
            onChange={e => { const f = e.target.files?.[0]; if (f) handleStatementFile(f) }}
          />
        </label>
        {uploadState === "error" && (
          <div className="mt-3 text-xs text-[#D92B2B] bg-[#D92B2B]/10 border border-[#D92B2B]/30 rounded-lg px-3 py-2">
            {uploadError}
          </div>
        )}
        {profile.cashflowData && profile.cashflowData.length > 0 && uploadState === "idle" && (
          <div className="mt-3 text-xs text-emerald-400 bg-emerald-400/10 border border-emerald-400/30 rounded-lg px-3 py-2">
            Forecast updated from your uploaded statement ({profile.cashflowData.length} rows)
          </div>
        )}
      </div>
      <div className="bg-[#13162a] bg-ledger card-lift border border-white/[0.06] rounded-2xl p-5">
        <div className="text-white font-semibold mb-4">{isUsingRealData ? "Statement Summary" : "Demo Period Summary"}</div>
        <div className="grid grid-cols-3 gap-4">
          {[
            { label: "Total Income", value: `${sym}${stats.totalIncome.toLocaleString()}`, color: "text-emerald-400" },
            { label: "Total Expenses", value: `${sym}${stats.totalExpenses.toLocaleString()}`, color: "text-red-400" },
            { label: "Net Position", value: `${stats.net >= 0 ? "+" : "-"}${sym}${Math.abs(stats.net).toLocaleString()}`, color: stats.net >= 0 ? "text-emerald-400" : "text-amber-400" },
          ].map(s => (
            <div key={s.label} className="text-center">
              <div className={`text-xl font-display font-bold tabular-nums ${s.color}`}>{s.value}</div>
              <div className="text-white/40 text-xs mt-1">{s.label}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ─── Scanner View ─────────────────────────────────────────────────────────────

interface ScannedItem { name: string; qty: number; price: number; sku: string }

function generateScanInvoicePDF(profile: BusinessProfile, scanned: ScannedItem[]) {
  const sym = profile.currencySymbol || "R"
  const invoiceNumber = `INV-${Date.now().toString().slice(-6)}`
  const date = new Date().toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" })
  const total = scanned.reduce((s, i) => s + i.price * i.qty, 0)

  const doc = new jsPDF()
  doc.setFillColor(217, 43, 43)
  doc.rect(0, 0, 210, 32, "F")
  doc.setTextColor(255, 255, 255)
  doc.setFont("helvetica", "bold")
  doc.setFontSize(22)
  doc.text("INVOICE", 14, 20)
  doc.setFont("helvetica", "normal")
  doc.setFontSize(10)
  doc.text(profile.businessName, 196, 12, { align: "right" })
  doc.text(`Invoice #${invoiceNumber}`, 196, 18, { align: "right" })
  doc.text(date, 196, 24, { align: "right" })

  doc.setTextColor(30, 30, 30)
  doc.setFontSize(10)
  doc.setFont("helvetica", "bold")
  doc.text("Billed by", 14, 44)
  doc.setFont("helvetica", "normal")
  doc.text(profile.businessName, 14, 50)
  const sellerName = `${profile.firstName} ${profile.lastName}`.trim()
  if (sellerName) doc.text(sellerName, 14, 55)

  let y = 74
  doc.setFillColor(245, 245, 247)
  doc.rect(14, y - 6, 182, 9, "F")
  doc.setFont("helvetica", "bold")
  doc.setFontSize(9)
  doc.text("ITEM", 18, y)
  doc.text("QTY", 122, y)
  doc.text("UNIT PRICE", 145, y)
  doc.text("TOTAL", 192, y, { align: "right" })

  doc.setFont("helvetica", "normal")
  doc.setFontSize(10)
  scanned.forEach(item => {
    y += 10
    doc.text(item.name, 18, y)
    doc.text(String(item.qty), 122, y)
    doc.text(`${sym}${item.price.toFixed(2)}`, 145, y)
    doc.text(`${sym}${(item.price * item.qty).toFixed(2)}`, 192, y, { align: "right" })
  })

  y += 10
  doc.setDrawColor(225, 225, 225)
  doc.line(14, y, 196, y)

  y += 14
  doc.setFont("helvetica", "bold")
  doc.setFontSize(13)
  doc.setTextColor(217, 43, 43)
  doc.text(`Total Due: ${sym}${total.toFixed(2)}`, 196, y, { align: "right" })

  doc.setTextColor(150, 150, 150)
  doc.setFont("helvetica", "italic")
  doc.setFontSize(8.5)
  doc.text("Thank you for your business — generated by Business Pal", 14, 282)

  doc.save(`${invoiceNumber}.pdf`)
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve((reader.result as string).split(",")[1])
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

type ScanFileKind = "image" | "pdf" | "csv" | "unsupported"

function detectScanFileKind(file: File): ScanFileKind {
  const name = file.name.toLowerCase()
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return "pdf"
  if (file.type === "text/csv" || name.endsWith(".csv")) return "csv"
  if (file.type.startsWith("image/")) return "image"
  return "unsupported"
}

// ─── Business Calendar ──────────────────────────────────────────────────────

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function formatFriendlyDate(key: string): string {
  const [y, m, d] = key.split("-").map(Number)
  return new Date(y, m - 1, d).toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short" })
}

function formatTime12h(time: string): string {
  const [h, m] = time.split(":").map(Number)
  const period = h >= 12 ? "PM" : "AM"
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${String(m).padStart(2, "0")} ${period}`
}

const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"]

function CalendarView({ profile, setProfile }: {
  profile: BusinessProfile; setProfile: (p: BusinessProfile) => void
}) {
  const today = new Date()
  const [viewDate, setViewDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1))
  const [selectedDate, setSelectedDate] = useState<string>(dateKey(today))
  const [showForm, setShowForm] = useState(false)
  const [notifStatus, setNotifStatus] = useState<NotificationPermission | "unsupported">(
    typeof Notification !== "undefined" ? Notification.permission : "unsupported"
  )
  const [form, setForm] = useState({ title: "", time: "09:00", notes: "", reminder: true })

  const events = profile.events || []
  const year = viewDate.getFullYear()
  const month = viewDate.getMonth()

  const firstOfMonth = new Date(year, month, 1)
  const startOffset = firstOfMonth.getDay() // 0 = Sunday
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells: (Date | null)[] = [
    ...Array(startOffset).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(year, month, i + 1)),
  ]

  const eventsByDate: Record<string, CalendarEvent[]> = {}
  events.forEach(e => { (eventsByDate[e.date] ||= []).push(e) })

  const selectedEvents = (eventsByDate[selectedDate] || []).sort((a, b) => a.time.localeCompare(b.time))
  const upcoming = events
    .filter(e => e.date >= dateKey(today))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .slice(0, 6)

  const addEvent = () => {
    if (!form.title.trim()) return
    const newEvent: CalendarEvent = {
      id: `evt-${Date.now()}`,
      title: form.title.trim(),
      date: selectedDate,
      time: form.time,
      notes: form.notes.trim() || undefined,
      reminder: form.reminder,
    }
    setProfile({ ...profile, events: [...events, newEvent] })
    setForm({ title: "", time: "09:00", notes: "", reminder: true })
    setShowForm(false)
  }

  const deleteEvent = (id: string) => {
    setProfile({ ...profile, events: events.filter(e => e.id !== id) })
  }

  const requestReminders = async () => {
    if (typeof Notification === "undefined") return
    const perm = await Notification.requestPermission()
    setNotifStatus(perm)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold text-white tracking-tight">Business Calendar</h1>
          <p className="text-white/40 text-sm mt-1">Meetings, deliveries and reminders in one place</p>
        </div>
        {notifStatus !== "granted" && notifStatus !== "unsupported" && (
          <button
            onClick={requestReminders}
            className="flex items-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl px-3 py-2 text-xs text-white/60 transition-colors"
          >
            <Bell size={14} /> Enable browser reminders
          </button>
        )}
      </div>

      <div className="grid md:grid-cols-[1fr_280px] gap-6">
        {/* Month grid */}
        <div className="bg-[#13162a] bg-ledger card-lift border border-white/[0.06] rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <button onClick={() => setViewDate(new Date(year, month - 1, 1))} className="text-white/40 hover:text-white p-1.5 rounded-lg hover:bg-white/5 transition-colors">
              <ChevronLeft size={18} />
            </button>
            <div className="text-white font-semibold text-sm">{MONTH_NAMES[month]} {year}</div>
            <button onClick={() => setViewDate(new Date(year, month + 1, 1))} className="text-white/40 hover:text-white p-1.5 rounded-lg hover:bg-white/5 transition-colors">
              <ChevronRight size={18} />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-white/30 font-medium mb-2">
            {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(d => <div key={d}>{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((d, i) => {
              if (!d) return <div key={i} />
              const key = dateKey(d)
              const isToday = key === dateKey(today)
              const isSelected = key === selectedDate
              const dayEvents = eventsByDate[key] || []
              return (
                <button
                  key={i}
                  onClick={() => { setSelectedDate(key); setShowForm(false) }}
                  className={`aspect-square rounded-lg flex flex-col items-center justify-center gap-0.5 text-xs transition-colors relative ${
                    isSelected ? "bg-[#D92B2B] text-white" : isToday ? "bg-white/10 text-white" : "text-white/60 hover:bg-white/[0.06]"
                  }`}
                >
                  <span>{d.getDate()}</span>
                  {dayEvents.length > 0 && (
                    <span className={`w-1 h-1 rounded-full ${isSelected ? "bg-white" : "bg-[#D92B2B]"}`} />
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {/* Upcoming list */}
        <div className="bg-[#13162a] bg-ledger card-lift border border-white/[0.06] rounded-2xl p-5">
          <div className="text-white font-semibold text-sm mb-3">Upcoming</div>
          {upcoming.length === 0 ? (
            <div className="text-white/30 text-xs">Nothing on the calendar yet — add an event on any day to see it here.</div>
          ) : (
            <div className="space-y-3">
              {upcoming.map(e => (
                <div key={e.id} className="text-xs">
                  <div className="text-white/40">{formatFriendlyDate(e.date)} · {formatTime12h(e.time)}</div>
                  <div className="text-white font-medium truncate">{e.title}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Selected day panel */}
      <div className="bg-[#13162a] bg-ledger card-lift border border-white/[0.06] rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="text-white font-semibold text-sm">{formatFriendlyDate(selectedDate)}</div>
          <button
            onClick={() => setShowForm(v => !v)}
            className="flex items-center gap-1.5 bg-[#D92B2B] hover:bg-[#B01F1F] text-white text-xs font-semibold rounded-lg px-3 py-2 transition-colors"
          >
            {showForm ? <X size={13} /> : <CalendarIcon size={13} />} {showForm ? "Cancel" : "Add event"}
          </button>
        </div>

        {showForm && (
          <div className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-4 mb-4 space-y-3">
            <input
              value={form.title}
              onChange={e => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Meeting with supplier"
              className="w-full bg-[#0f111a] border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-white placeholder-white/25 outline-none focus:border-[#D92B2B]/50"
            />
            <div className="flex gap-3">
              <div className="flex items-center gap-2 flex-1">
                <Clock size={14} className="text-white/30" />
                <input
                  type="time"
                  value={form.time}
                  onChange={e => setForm({ ...form, time: e.target.value })}
                  className="w-full bg-[#0f111a] border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-[#D92B2B]/50"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-white/50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.reminder}
                  onChange={e => setForm({ ...form, reminder: e.target.checked })}
                  className="accent-[#D92B2B]"
                />
                Remind me
              </label>
            </div>
            <textarea
              value={form.notes}
              onChange={e => setForm({ ...form, notes: e.target.value })}
              placeholder="Notes (optional)"
              rows={2}
              className="w-full bg-[#0f111a] border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-white placeholder-white/25 outline-none focus:border-[#D92B2B]/50 resize-none"
            />
            <button
              onClick={addEvent}
              disabled={!form.title.trim()}
              className="w-full bg-[#D92B2B] hover:bg-[#B01F1F] disabled:opacity-40 text-white text-sm font-semibold rounded-lg py-2.5 transition-colors"
            >
              Save event
            </button>
          </div>
        )}

        {selectedEvents.length === 0 ? (
          <div className="text-white/30 text-sm">No events on this day — tap "Add event" to schedule one.</div>
        ) : (
          <div className="space-y-2">
            {selectedEvents.map(e => (
              <div key={e.id} className="flex items-start justify-between gap-3 bg-white/[0.03] border border-white/[0.06] rounded-xl p-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-white/40 text-xs mb-0.5">
                    <Clock size={11} /> {formatTime12h(e.time)}
                    {e.reminder && <Bell size={11} className="text-[#D92B2B]" />}
                  </div>
                  <div className="text-white text-sm font-medium truncate">{e.title}</div>
                  {e.notes && <div className="text-white/40 text-xs mt-0.5">{e.notes}</div>}
                </div>
                <button onClick={() => deleteEvent(e.id)} className="text-white/20 hover:text-red-400 transition-colors shrink-0 p-1">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function ScannerView({ profile, setProfile }: {
  profile: BusinessProfile; setProfile: (p: BusinessProfile) => void
}) {
  const sym = profile.currencySymbol || "R"
  const [scanning, setScanning] = useState(false)
  const [scanned, setScanned] = useState<ScannedItem[] | null>(null)
  const [saved, setSaved] = useState(false)
  const [scanError, setScanError] = useState<string | null>(null)

  const mockScan = () => {
    setScanning(true); setScanned(null); setSaved(false); setScanError(null)
    setTimeout(() => {
      const sample = profile.inventory.slice(0, 3).map(i => ({ name: i.name, qty: Math.ceil(Math.random() * 5 + 1), price: i.price, sku: i.sku }))
      setScanned(sample); setScanning(false)
    }, 2200)
  }

  // Real AI read of an uploaded invoice — PDF, CSV, or photo — via Claude,
  // proxied through /api/scan-invoice so the API key never reaches the browser.
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return

    const kind = detectScanFileKind(file)
    if (kind === "unsupported") {
      setScanError("Please upload a PDF, CSV, or image file.")
      return
    }

    setScanning(true); setScanned(null); setSaved(false); setScanError(null)
    try {
      const body =
        kind === "csv"
          ? { kind, data: await file.text() }
          : { kind, data: await fileToBase64(file), mediaType: file.type || (kind === "pdf" ? "application/pdf" : "image/jpeg") }

      const res = await fetch("/api/scan-invoice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Scan failed")

      const parsed: { name: string; qty: number; unitPrice: number }[] = data.items || []
      if (parsed.length === 0) throw new Error("Couldn't find any line items in that file — check the format and try again.")

      const result: ScannedItem[] = parsed.map((p, i) => {
        const existing = profile.inventory.find(inv =>
          inv.name.toLowerCase().includes(p.name.toLowerCase()) || p.name.toLowerCase().includes(inv.name.toLowerCase())
        )
        return {
          name: p.name,
          qty: p.qty && p.qty > 0 ? p.qty : 1,
          price: p.unitPrice ?? existing?.price ?? 0,
          sku: existing?.sku || `NEW-${String(i + 1).padStart(3, "0")}-${Date.now().toString().slice(-4)}`,
        }
      })
      setScanned(result)
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Something went wrong reading that invoice.")
    } finally {
      setScanning(false)
    }
  }

  const saveToStock = () => {
    if (!scanned) return
    const updated = [...profile.inventory]
    scanned.forEach(s => {
      const idx = updated.findIndex(i => i.sku === s.sku)
      if (idx !== -1) {
        updated[idx] = { ...updated[idx], stock: updated[idx].stock + s.qty }
      } else {
        // Item wasn't in inventory yet — the scan found something new, so add it.
        updated.push({
          id: String(updated.length + 1),
          name: s.name,
          category: "General",
          price: s.price,
          stock: s.qty,
          minStock: Math.max(2, Math.floor(s.qty * 0.2)),
          sku: s.sku,
          compatible: [],
        })
      }
    })
    setProfile({ ...profile, inventory: updated }); setSaved(true)
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-white tracking-tight">Invoice &amp; Stock Scanner AI</h1>
        <p className="text-white/40 text-sm mt-1">Snap a photo → AI digitizes invoice + updates stock in 10 seconds</p>
      </div>
      <div className="bg-[#13162a] bg-ledger card-lift border border-white/[0.06] rounded-2xl p-6">
        <div className="flex flex-col items-center gap-4">
          <div
            onClick={mockScan}
            className={`w-full max-w-sm aspect-video rounded-2xl border-2 border-dashed flex flex-col items-center justify-center cursor-pointer transition-all ${scanning ? "border-[#D92B2B] bg-[#D92B2B]/5" : "border-white/10 hover:border-[#D92B2B]/50 hover:bg-[#D92B2B]/5"}`}
          >
            {scanning ? (
              <div className="flex flex-col items-center gap-3">
                <div className="relative w-16 h-16">
                  <div className="absolute inset-0 border-4 border-[#D92B2B]/30 rounded-full animate-ping" />
                  <div className="absolute inset-2 border-4 border-[#D92B2B] rounded-full animate-spin border-t-transparent" />
                </div>
                <div className="text-[#D92B2B] text-sm font-medium">AI is reading invoice…</div>
              </div>
            ) : (
              <>
                <Camera size={36} className="text-white/20 mb-3" />
                <div className="text-white/50 text-sm font-medium">Tap to simulate camera scan</div>
                <div className="text-white/25 text-xs mt-1">or drag &amp; drop invoice image</div>
              </>
            )}
          </div>
          <label className="flex items-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl px-4 py-2.5 cursor-pointer transition-colors text-sm text-white/60">
            <Upload size={16} /> Upload real invoice (PDF, CSV, or photo — AI-read)
            <input type="file" className="hidden" accept=".pdf,.csv,image/*" onChange={handleFileUpload} />
          </label>
        </div>
      </div>

      {scanError && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 text-sm text-red-400">
          {scanError}
        </div>
      )}

      {scanned && (
        <div className="bg-[#13162a] bg-ledger card-lift border border-white/[0.06] rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <CheckCircle size={18} className="text-emerald-400" />
            <span className="text-white font-semibold">AI Scan Complete</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-white/30 text-xs">
                  <th className="text-left pb-3 font-medium">Item</th>
                  <th className="text-center pb-3 font-medium">Qty</th>
                  <th className="text-right pb-3 font-medium">Unit Price</th>
                  <th className="text-right pb-3 font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {scanned.map((item, i) => (
                  <tr key={i}>
                    <td className="py-3 text-white">{item.name}</td>
                    <td className="py-3 text-center text-white/60 font-mono">{item.qty}</td>
                    <td className="py-3 text-right text-white/60 font-mono">{sym}{item.price}</td>
                    <td className="py-3 text-right text-white font-mono font-semibold">{sym}{item.price * item.qty}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="text-white border-t border-white/10">
                  <td colSpan={3} className="pt-3 font-semibold text-right pr-4">Total</td>
                  <td className="pt-3 text-right font-bold font-mono text-[#D92B2B]">{sym}{scanned.reduce((s, i) => s + i.price * i.qty, 0).toLocaleString()}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="mt-4 flex flex-col sm:flex-row gap-3">
            {!saved ? (
              <button onClick={saveToStock} className="flex-1 bg-[#D92B2B] hover:bg-[#B01F1F] text-white rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors flex items-center justify-center gap-2">
                <Package size={16} /> Update Stock &amp; Save Invoice
              </button>
            ) : (
              <div className="flex-1 bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 rounded-xl px-4 py-2.5 text-sm font-semibold flex items-center justify-center gap-2">
                <CheckCircle size={16} /> Stock updated!
              </div>
            )}
            <button onClick={() => generateScanInvoicePDF(profile, scanned)} className="bg-white/5 hover:bg-white/10 border border-white/10 text-white/60 rounded-xl px-4 py-2.5 text-sm transition-colors">Download PDF</button>
          </div>
        </div>
      )}

      <div className="bg-[#13162a] bg-ledger card-lift border border-white/[0.06] rounded-2xl p-5">
        <div className="text-white font-semibold mb-4 flex items-center gap-2">
          <Package size={18} className="text-white/40" /> Current Inventory ({profile.inventory.length} items)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-white/30 text-xs">
                <th className="text-left pb-3 font-medium">Item</th>
                <th className="text-left pb-3 font-medium hidden sm:table-cell">Category</th>
                <th className="text-center pb-3 font-medium">Stock</th>
                <th className="text-right pb-3 font-medium">Price</th>
                <th className="text-center pb-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {profile.inventory.map(item => (
                <tr key={item.id}>
                  <td className="py-2.5 text-white/80">{item.name}</td>
                  <td className="py-2.5 text-white/40 hidden sm:table-cell">{item.category}</td>
                  <td className="py-2.5 text-center font-mono text-white/60">{item.stock}</td>
                  <td className="py-2.5 text-right font-mono text-white">{sym}{item.price}</td>
                  <td className="py-2.5 text-center">
                    {item.stock <= item.minStock
                      ? <span className="bg-red-500/20 text-red-400 text-[10px] px-2 py-0.5 rounded-full font-semibold">LOW</span>
                      : <span className="bg-emerald-500/20 text-emerald-400 text-[10px] px-2 py-0.5 rounded-full font-semibold">OK</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ─── AI Chat Logic ────────────────────────────────────────────────────────────

function processOwnerMessage(input: string, profile: BusinessProfile): { text: string; items?: StockItem[]; priceUpdate?: { sku: string; newPrice: number }; invoice?: InvoiceData; stockDeduction?: { sku: string; qty: number } } {
  const lower = input.toLowerCase()
  const sym = profile.currencySymbol || "R"
  const inv = profile.inventory

  const priceMatch = lower.match(/change (?:the )?price of (.+?) to [a-z$₦₹£]*\s*(\d+)/i) ||
                     lower.match(/set (.+?) (?:price )?to [a-z$₦₹£]*\s*(\d+)/i) ||
                     lower.match(/update (.+?) price.*?(\d+)/i)
  if (priceMatch) {
    const itemName = priceMatch[1].trim()
    const newPrice = parseInt(priceMatch[2])
    const item = inv.find(i => i.name.toLowerCase().includes(itemName.toLowerCase()) || i.sku.toLowerCase().includes(itemName.toLowerCase()))
    if (item) return { text: `Done! I've updated **${item.name}** from ${sym}${item.price} to ${sym}${newPrice}.`, priceUpdate: { sku: item.sku, newPrice } }
    return { text: `I couldn't find "${itemName}" in your inventory. Check the exact name and try again.` }
  }

  const saleItem = parseInvoiceCommand(input)
  if (saleItem) {
    const invoice = buildInvoice(profile, saleItem)
    const matched = inv.find(i => i.name.toLowerCase() === saleItem.name.toLowerCase() || i.name.toLowerCase().includes(saleItem.name.toLowerCase()) || saleItem.name.toLowerCase().includes(i.name.toLowerCase()))
    if (matched) {
      const newStock = Math.max(0, matched.stock - saleItem.qty)
      const stockNote = newStock <= matched.minStock ? ` Stock is now low (${newStock} left).` : ` Stock updated to ${newStock} left.`
      return {
        text: `Invoice **${invoice.invoiceNumber}** created for **${saleItem.qty} × ${saleItem.name}** — total **${sym}${invoice.total.toFixed(2)}**.${stockNote} Tap below to download it.`,
        invoice,
        stockDeduction: { sku: matched.sku, qty: saleItem.qty },
      }
    }
    return {
      text: `Invoice **${invoice.invoiceNumber}** created for **${saleItem.qty} × ${saleItem.name}** — total **${sym}${invoice.total.toFixed(2)}**. I couldn't match this to an existing inventory item, so stock wasn't adjusted. Tap below to download it.`,
      invoice,
    }
  }

  if (lower.includes("low stock") || lower.includes("restock") || lower.includes("running low")) {
    const low = inv.filter(i => i.stock <= i.minStock)
    if (low.length === 0) return { text: "Great news! All stock levels are healthy right now." }
    return { text: `You have **${low.length} items** running low:`, items: low }
  }

  if (lower.includes("cash") || lower.includes("forecast") || lower.includes("shortfall") || lower.includes("money")) {
    const chartData = profile.cashflowData && profile.cashflowData.length > 0 ? profile.cashflowData : cashflowData
    const stats = computeCashflowStats(chartData)
    const lines = [
      `**Cashflow Summary for ${profile.businessName}:**`,
      "",
      `- Current balance: **${sym}${stats.currentBalance.toLocaleString()}**`,
      `- Lowest projected balance: **${sym}${stats.minBalance.toLocaleString()}**${stats.minDate ? ` around ${stats.minDate}` : ""}`,
      stats.isShortfall
        ? `- Predicted shortfall: **${sym}${Math.abs(stats.minBalance).toLocaleString()}**`
        : `- No shortfall predicted — balance stays positive.`,
    ]
    return { text: lines.join("\n") }
  }

  if (lower.includes("all stock") || lower.includes("inventory") || lower.includes("full list") || lower.includes("everything")) {
    return { text: `Here's your full inventory (${inv.length} items):`, items: inv }
  }

  const words = lower.split(/\s+/).filter(w => w.length > 2)
  const matches = inv.filter(item =>
    words.some(w => item.name.toLowerCase().includes(w) || item.category.toLowerCase().includes(w) || item.sku.toLowerCase().includes(w))
  )
  if (matches.length > 0) return { text: `Found **${matches.length} match${matches.length > 1 ? "es" : ""}** in your inventory:`, items: matches.slice(0, 8) }

  if (lower.includes("hello") || lower.includes("hi")) {
    return { text: `Hello Boss! I'm your Business Pal assistant for **${profile.businessName}**. I can:\n- Check stock levels\n- Change prices (*change price of [item] to ${sym}[amount]*)\n- View cashflow forecast\n- Find any item in your inventory\n\nWhat do you need?` }
  }

  return { text: `I'm here to help manage **${profile.businessName}**! Try:\n• *What's running low?*\n• *Change price of [item] to ${sym}[amount]*\n• *Show me the cashflow*\n• *Search for [product name]*` }
}

function processCustomerMessage(input: string, profile: BusinessProfile): { text: string; items?: StockItem[] } {
  const lower = input.toLowerCase()
  const sym = profile.currencySymbol || "R"
  const inv = profile.inventory

  if (lower.includes("hello") || lower.includes("hi") || lower.includes("hallo") || lower.includes("hey")) {
    return { text: `Hello! Welcome to **${profile.businessName}**. I'm your AI shopping assistant. Tell me what you're looking for and I'll check our stock for you!\n\nFor example: *Do you have [product name]?*` }
  }

  if (lower.includes("what do you have") || lower.includes("what do you sell") || lower.includes("show me everything") || lower.includes("what's available")) {
    const cats = [...new Set(inv.map(i => i.category))]
    return { text: `We stock items across **${cats.length} categories**:\n${cats.map(c => `- ${c}`).join("\n")}\n\nAsk me about any specific item or category to check availability and pricing!` }
  }

  const words = lower.split(/\s+/).filter(w => w.length > 2 && !["what", "have", "for", "the", "and", "with", "are", "you", "can", "does", "how", "much", "any"].includes(w))
  const matches = inv.filter(item =>
    words.some(w =>
      item.name.toLowerCase().includes(w) ||
      item.category.toLowerCase().includes(w) ||
      item.sku.toLowerCase().includes(w) ||
      (item.compatible && item.compatible.some(c => c.toLowerCase().includes(w)))
    )
  )

  if (matches.length > 0) {
    const inStock = matches.filter(m => m.stock > 0)
    const outOfStock = matches.filter(m => m.stock === 0)
    let text = `Found **${matches.length} item${matches.length > 1 ? "s" : ""}** matching your search`
    if (inStock.length > 0 && outOfStock.length > 0) text += ` (${outOfStock.length} out of stock)`
    text += ":"
    if (outOfStock.length === matches.length) text = `Sorry, the item(s) you're looking for are currently **out of stock**. Please check back soon or ask about alternatives.`
    return { text, items: inStock }
  }

  return { text: `Sorry, I couldn't find **"${input}"** in our inventory at **${profile.businessName}**.\n\nThis item is currently **not available**. You can:\n- Ask about a similar product\n- Check back later\n- Contact us directly for a special order` }
}

// ─── Owner Chat View ──────────────────────────────────────────────────────────

interface Message { id: string; role: "user" | "ai"; text: string; items?: StockItem[]; invoice?: InvoiceData }

function OwnerChatView({ profile, setProfile }: {
  profile: BusinessProfile; setProfile: (p: BusinessProfile) => void
}) {
  const sym = profile.currencySymbol || "R"
  const [messages, setMessages] = useState<Message[]>([{
    id: "1", role: "ai",
    text: `Hello Boss! I'm your Business Pal assistant for **${profile.businessName}**. I can:\n- Check stock levels\n- Change prices (*change price of [item] to ${sym}[amount]*)\n- Create a downloadable invoice (*[item] sold for ${sym}[amount]*)\n- View cashflow forecast\n- Find any item in your inventory\n\nWhat do you need?`
  }])
  const [input, setInput] = useState("")
  const [typing, setTyping] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }) }, [messages, typing])

  const send = () => {
    if (!input.trim()) return
    const userMsg: Message = { id: Date.now().toString(), role: "user", text: input }
    setMessages(p => [...p, userMsg])
    setInput("")
    setTyping(true)
    setTimeout(() => {
      const result = processOwnerMessage(userMsg.text, profile)
      if (result.priceUpdate) {
        const updated = profile.inventory.map(i => i.sku === result.priceUpdate!.sku ? { ...i, price: result.priceUpdate!.newPrice } : i)
        setProfile({ ...profile, inventory: updated })
      }
      if (result.stockDeduction) {
        const updated = profile.inventory.map(i => i.sku === result.stockDeduction!.sku ? { ...i, stock: Math.max(0, i.stock - result.stockDeduction!.qty) } : i)
        setProfile({ ...profile, inventory: updated })
      }
      setTyping(false)
      setMessages(p => [...p, { id: (Date.now() + 1).toString(), role: "ai", text: result.text, items: result.items, invoice: result.invoice }])
    }, 800 + Math.random() * 500)
  }

  const quickPrompts = ["What's running low?", "Show me cashflow", "Full inventory list", `${profile.inventory[0]?.name || "Nike Shoes"} sold for ${sym}500`]

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)] md:h-[calc(100vh-6rem)]">
      <div className="mb-4">
        <h1 className="text-2xl font-display font-bold text-white tracking-tight">Owner AI Assistant</h1>
        <p className="text-white/40 text-sm mt-1">Manage {profile.businessName} — stock, prices, cashflow</p>
      </div>
      <div className="flex gap-2 flex-wrap mb-3">
        {quickPrompts.map(q => (
          <button key={q} onClick={() => setInput(q)} className="bg-white/5 hover:bg-white/10 border border-white/10 text-white/50 hover:text-white text-xs px-3 py-1.5 rounded-full transition-all">{q}</button>
        ))}
      </div>
      <ChatMessages messages={messages} typing={typing} bottomRef={bottomRef} sym={sym} />
      <ChatInput input={input} setInput={setInput} onSend={send} placeholder="Manage stock, prices, or ask anything…" />
    </div>
  )
}

// ─── Customer Chat View ───────────────────────────────────────────────────────

function CustomerChatView({ profile, onLogout }: { profile: BusinessProfile; onLogout: () => void }) {
  const sym = profile.currencySymbol || "R"
  const [messages, setMessages] = useState<Message[]>([{
    id: "1", role: "ai",
    text: `Hello! Welcome to **${profile.businessName}**. I'm your AI shopping assistant. Tell me what you're looking for and I'll check our stock for you!\n\nFor example: *Do you have [product name]?*`
  }])
  const [input, setInput] = useState("")
  const [typing, setTyping] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }) }, [messages, typing])

  const cats = [...new Set(profile.inventory.map(i => i.category))].slice(0, 4)
  const quickPrompts = ["What do you have?", ...cats.map(c => `Show me ${c}`)]

  const send = () => {
    if (!input.trim()) return
    const userMsg: Message = { id: Date.now().toString(), role: "user", text: input }
    setMessages(p => [...p, userMsg])
    setInput("")
    setTyping(true)
    setTimeout(() => {
      const result = processCustomerMessage(userMsg.text, profile)
      setTyping(false)
      setMessages(p => [...p, { id: (Date.now() + 1).toString(), role: "ai", text: result.text, items: result.items }])
    }, 800 + Math.random() * 500)
  }

  return (
    <div className="min-h-screen bg-[#0f111a] flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-white/[0.06] bg-[#0a0c14]">
        <div className="flex items-center gap-3">
          <img src={logoImg} alt="Business Pal" className="w-9 h-9 rounded-xl object-cover" />
          <div>
            <div className="text-white font-bold text-sm">{profile.businessName}</div>
            <div className="text-white/30 text-xs flex items-center gap-1">
              <ShoppingCart size={10} className="text-blue-400" /> Customer Assistant
            </div>
          </div>
        </div>
        <button onClick={onLogout} className="text-white/30 hover:text-white/60 text-xs flex items-center gap-1.5 transition-colors">
          <LogOut size={13} /> Leave
        </button>
      </div>

      <div className="flex-1 flex flex-col max-w-2xl w-full mx-auto px-4 py-4 overflow-hidden">
        <div className="flex gap-2 flex-wrap mb-3">
          {quickPrompts.map(q => (
            <button key={q} onClick={() => setInput(q)} className="bg-white/5 hover:bg-white/10 border border-white/10 text-white/50 hover:text-white text-xs px-3 py-1.5 rounded-full transition-all">{q}</button>
          ))}
        </div>
        <ChatMessages messages={messages} typing={typing} bottomRef={bottomRef} sym={sym} />
        <ChatInput input={input} setInput={setInput} onSend={send} placeholder="Ask about products, availability, prices…" />
      </div>
    </div>
  )
}

// ─── Shared Chat Components ───────────────────────────────────────────────────

function ChatMessages({ messages, typing, bottomRef, sym }: {
  messages: Message[]; typing: boolean
  bottomRef: React.RefObject<HTMLDivElement | null>; sym: string
}) {
  const formatText = (text: string) =>
    text.split("\n").map((line, i, arr) => (
      <span key={i}>
        {line.split(/\*\*(.+?)\*\*/g).map((part, j) =>
          j % 2 === 1 ? <strong key={j} className="text-white font-semibold">{part}</strong> : <span key={j}>{part}</span>
        )}
        {i < arr.length - 1 && <br />}
      </span>
    ))

  return (
    <div className="flex-1 overflow-y-auto space-y-4 pr-1 pb-2">
      {messages.map(msg => (
        <div key={msg.id} className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
          {msg.role === "ai" && (
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#e6403f] to-[#B01F1F] flex items-center justify-center shrink-0 mt-0.5 shadow-md shadow-red-900/30">
              <Bot size={16} className="text-white" />
            </div>
          )}
          <div className={`max-w-[85%] ${msg.role === "user" ? "order-first" : ""}`}>
            <div className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${msg.role === "user" ? "bg-gradient-to-br from-[#e6403f] to-[#B01F1F] text-white rounded-tr-sm shadow-lg shadow-red-900/20" : "bg-[#13162a] border border-white/[0.06] text-white/70 rounded-tl-sm"}`}>
              {formatText(msg.text)}
            </div>
            {msg.items && msg.items.length > 0 && (
              <div className="mt-2 space-y-2">
                {msg.items.map(item => (
                  <div key={item.id} className="bg-[#13162a] border border-white/[0.06] rounded-xl p-3 text-sm flex items-center justify-between">
                    <div>
                      <div className="text-white font-medium">{item.name}</div>
                      <div className="text-white/40 text-xs mt-0.5 font-mono">{item.sku} · {item.category}</div>
                      {item.stock <= item.minStock && item.stock > 0 && (
                        <div className="text-amber-400 text-[10px] mt-1">Low stock: {item.stock} left</div>
                      )}
                    </div>
                    <div className="text-right shrink-0 ml-4">
                      <div className="text-white font-bold font-mono">{sym}{item.price}</div>
                      <div className="text-white/30 text-xs mt-0.5">{item.stock > 0 ? `${item.stock} in stock` : "Out of stock"}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {msg.invoice && (
              <div className="mt-2 bg-[#13162a] border border-[#D92B2B]/30 rounded-xl p-4 text-sm">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <div className="text-white font-semibold">Invoice {msg.invoice.invoiceNumber}</div>
                    <div className="text-white/40 text-xs mt-0.5">{msg.invoice.date}</div>
                  </div>
                  <div className="text-[#D92B2B] font-bold font-mono">{msg.invoice.sym}{msg.invoice.total.toFixed(2)}</div>
                </div>
                <div className="text-white/60 text-xs mb-3 flex items-center justify-between border-t border-white/[0.06] pt-3">
                  <span>{msg.invoice.lineItem.qty} × {msg.invoice.lineItem.name}</span>
                  <span className="font-mono">{msg.invoice.sym}{msg.invoice.lineItem.unitPrice.toFixed(2)} each</span>
                </div>
                <button
                  onClick={() => downloadInvoicePDF(msg.invoice!)}
                  className="w-full bg-[#D92B2B] hover:bg-[#B01F1F] text-white rounded-lg px-4 py-2 text-xs font-semibold transition-colors flex items-center justify-center gap-2"
                >
                  <FileSpreadsheet size={14} /> Download Invoice PDF
                </button>
              </div>
            )}
          </div>
          {msg.role === "user" && (
            <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
              <User size={16} className="text-white/60" />
            </div>
          )}
        </div>
      ))}
      {typing && (
        <div className="flex gap-3">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#e6403f] to-[#B01F1F] flex items-center justify-center shrink-0 shadow-md shadow-red-900/30">
            <Bot size={16} className="text-white" />
          </div>
          <div className="bg-[#13162a] bg-ledger card-lift border border-white/[0.06] rounded-2xl rounded-tl-sm px-4 py-3">
            <div className="flex gap-1.5 items-center h-4">
              {[0, 1, 2].map(i => <div key={i} className="w-1.5 h-1.5 bg-white/40 rounded-full animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />)}
            </div>
          </div>
        </div>
      )}
      <div ref={bottomRef} />
    </div>
  )
}

function ChatInput({ input, setInput, onSend, placeholder }: {
  input: string; setInput: (v: string) => void; onSend: () => void; placeholder: string
}) {
  return (
    <div className="mt-3 flex gap-2">
      <input
        value={input}
        onChange={e => setInput(e.target.value)}
        onKeyDown={e => e.key === "Enter" && onSend()}
        placeholder={placeholder}
        className="flex-1 bg-[#13162a] border border-white/[0.08] rounded-xl px-4 py-3 text-sm text-white placeholder-white/25 outline-none focus:border-[#D92B2B]/50 transition-colors"
      />
      <button
        onClick={onSend}
        disabled={!input.trim()}
        className="w-12 h-12 bg-[#D92B2B] hover:bg-[#B01F1F] disabled:opacity-40 disabled:cursor-not-allowed rounded-xl flex items-center justify-center transition-colors shrink-0"
      >
        <Send size={18} className="text-white" />
      </button>
    </div>
  )
}

// ─── Owner App Shell ──────────────────────────────────────────────────────────

function OwnerApp({ profile: initialProfile, onLogout, onProfileChange }: {
  profile: BusinessProfile; onLogout: () => void; onProfileChange: (p: BusinessProfile) => void
}) {
  const [profile, setProfile] = useState(initialProfile)
  const [view, setView] = useState<View>("dashboard")
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const notifiedRef = useRef<Set<string>>(new Set())

  // Push every edit (inventory, cashflow, calendar, prices) back up to the
  // master profile list so it survives logout and page reloads.
  useEffect(() => { onProfileChange(profile) }, [profile, onProfileChange])

  // Best-effort in-browser reminders: checks every 20s while this tab is open.
  // There's no backend/push service, so this only fires while Business Pal is open in a browser tab.
  useEffect(() => {
    const check = () => {
      if (typeof Notification === "undefined" || Notification.permission !== "granted") return
      const now = new Date()
      const todayKey = dateKey(now)
      const nowMinutes = now.getHours() * 60 + now.getMinutes()
      profile.events.forEach(e => {
        if (!e.reminder || e.date !== todayKey || notifiedRef.current.has(e.id)) return
        const [h, m] = e.time.split(":").map(Number)
        const eventMinutes = h * 60 + m
        if (nowMinutes >= eventMinutes && nowMinutes - eventMinutes < 2) {
          notifiedRef.current.add(e.id)
          new Notification(`Business Pal — ${e.title}`, {
            body: e.notes || `Scheduled for ${formatTime12h(e.time)}`,
          })
        }
      })
    }
    const interval = setInterval(check, 20000)
    check()
    return () => clearInterval(interval)
  }, [profile.events])

  return (
    <div className="flex h-screen bg-[#0f111a] overflow-hidden">
      <OwnerSidebar view={view} setView={setView} open={sidebarOpen} setOpen={setSidebarOpen} profile={profile} onLogout={onLogout} />
      <main className="flex-1 overflow-y-auto">
        <div className="md:hidden flex items-center gap-3 px-4 py-4 border-b border-white/[0.06] sticky top-0 bg-[#0f111a]/95 backdrop-blur z-10">
          <button onClick={() => setSidebarOpen(true)} className="text-white/60 hover:text-white transition-colors">
            <Menu size={22} />
          </button>
          <img src={logoImg} alt="Business Pal" className="w-8 h-8 rounded-lg object-cover" />
          <span className="text-white font-bold text-sm truncate">{profile.businessName}</span>
        </div>
        <div className="p-5 md:p-8 max-w-5xl mx-auto">
          {view === "dashboard" && <Dashboard setView={setView} profile={profile} />}
          {view === "cashflow" && <CashflowView profile={profile} setProfile={setProfile} />}
          {view === "scanner" && <ScannerView profile={profile} setProfile={setProfile} />}
          {view === "calendar" && <CalendarView profile={profile} setProfile={setProfile} />}
          {view === "chat" && <OwnerChatView profile={profile} setProfile={setProfile} />}
        </div>
      </main>
    </div>
  )
}

// ─── Persistence ────────────────────────────────────────────────────────────

const PROFILES_KEY = "bspal_profiles"
const SESSION_KEY = "bspal_session"

function loadProfiles(): BusinessProfile[] {
  try {
    const raw = localStorage.getItem(PROFILES_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function loadSession(): { email: string; mode: "owner" | "customer" } | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

// ─── Root ─────────────────────────────────────────────────────────────────────

export default function App() {
  const [mode, setMode] = useState<AppMode>("landing")
  const [profiles, setProfiles] = useState<BusinessProfile[]>(() => loadProfiles())
  const [pendingProfile, setPendingProfile] = useState<Omit<BusinessProfile, "inventory" | "events"> | null>(null)
  const [activeProfile, setActiveProfile] = useState<BusinessProfile | null>(null)

  // On first load, resume a previous session (if any) so refreshing the page
  // doesn't sign the owner or customer out.
  useEffect(() => {
    const session = loadSession()
    if (!session) return
    const found = loadProfiles().find(p => p.email.toLowerCase() === session.email.toLowerCase())
    if (found) {
      setActiveProfile(found)
      setMode(session.mode)
    }
  }, [])

  // Every signed-up business profile is saved to localStorage so it survives
  // page reloads and browser restarts.
  useEffect(() => {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles))
  }, [profiles])

  // Remember who's currently logged in (and as which mode) so a refresh
  // resumes the session instead of dropping back to the landing page.
  useEffect(() => {
    if (activeProfile && (mode === "owner" || mode === "customer")) {
      localStorage.setItem(SESSION_KEY, JSON.stringify({ email: activeProfile.email, mode }))
    } else {
      localStorage.removeItem(SESSION_KEY)
    }
  }, [activeProfile, mode])

  // Keeps the active profile and the master profiles list in sync whenever
  // the owner edits inventory, cashflow, calendar events, etc.
  const updateActiveProfile = useCallback((updated: BusinessProfile) => {
    setActiveProfile(prevActive => (prevActive === updated ? prevActive : updated))
    setProfiles(prev => {
      const match = prev.find(p => p.email.toLowerCase() === updated.email.toLowerCase())
      if (match === updated) return prev
      return prev.map(p => p.email.toLowerCase() === updated.email.toLowerCase() ? updated : p)
    })
  }, [])

  if (mode === "landing") {
    return <LandingScreen onLogin={() => setMode("login")} onSignup={() => setMode("signup")} />
  }

  if (mode === "login") {
    return (
      <LoginScreen
        onBack={() => setMode("landing")}
        profiles={profiles}
        onOwnerLogin={(p) => { setActiveProfile(p); setMode("owner") }}
        onCustomerAccess={(p) => { setActiveProfile(p); setMode("customer") }}
      />
    )
  }

  if (mode === "signup") {
    return (
      <SignupFlow
        onBack={() => setMode("landing")}
        onComplete={(partial) => { setPendingProfile(partial); setMode("setup") }}
        existingProfiles={profiles}
      />
    )
  }

  if (mode === "setup" && pendingProfile) {
    return (
      <SetupScreen
        profile={pendingProfile}
        onReady={(full) => {
          setProfiles(p => [...p, full])
          setActiveProfile(full)
          setPendingProfile(null)
          setMode("owner")
        }}
      />
    )
  }

  if (mode === "customer" && activeProfile) {
    return (
      <CustomerChatView
        profile={activeProfile}
        onLogout={() => { setActiveProfile(null); setMode("landing") }}
      />
    )
  }

  if (mode === "owner" && activeProfile) {
    return (
      <OwnerApp
        profile={activeProfile}
        onLogout={() => { setActiveProfile(null); setMode("landing") }}
        onProfileChange={updateActiveProfile}
      />
    )
  }

  return null
}
