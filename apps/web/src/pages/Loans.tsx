import { useState, useEffect, useCallback } from "react"
import { useGridFilter } from 'ag-grid-react'
import axios from "axios"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Plus, Search, Loader2 } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AgGridReact } from 'ag-grid-react'
import { ModuleRegistry, AllCommunityModule } from 'ag-grid-community'
import type { ColDef, CellValueChangedEvent } from 'ag-grid-community'
import "ag-grid-community/styles/ag-grid.css"
import "ag-grid-community/styles/ag-theme-quartz.css"

ModuleRegistry.registerModules([AllCommunityModule])

import { API_URL } from "@/lib/config"

type ProductType = 'DAILY' | 'MONTHLY' | 'RENTAL' | 'CHITFUND' | 'INTEREST_ONLY'

// ─── Custom Select Filter — AG-Grid v35 React API ───────────────────────────
// v35 uses props.onModelChange + useGridFilter() instead of forwardRef
const SelectFilter = (props: any) => {
    const { model, onModelChange, colDef, api } = props;
    const selected: string = model?.value ?? ''

    const setSelected = (val: string) => {
        onModelChange(val ? { value: val } : null)
        
        // Wait a tick for AG-Grid to process the model before destroying the popup UI
        setTimeout(() => {
            if (typeof props.hidePopup === 'function') {
                props.hidePopup();
            } else if (api && typeof api.hidePopupMenu === 'function') {
                api.hidePopupMenu();
            }
        }, 50)
    }

    const doesFilterPass = useCallback(({ node }: any) => {
        if (!selected) return true
        const raw = node.data?.[colDef?.field] ?? ''
        return String(raw) === selected
    }, [selected, colDef])

    useGridFilter({ doesFilterPass })

    // AG-Grid puts filterParams inside colDef
    const values: string[] = colDef?.filterParams?.values || props.values || []

    return (
        <div style={{ minWidth: 160, padding: '4px 0', userSelect: 'none' }}>
            {/* "All" option */}
            <div
                onMouseDown={() => setSelected('')}
                style={{
                    padding: '8px 14px',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: selected === '' ? 700 : 400,
                    color:      selected === '' ? '#4f46e5' : '#374151',
                    background: selected === '' ? '#eef2ff' : 'transparent',
                    borderBottom: '1px solid #e5e7eb',
                }}
            >
                — All —
            </div>
            {values.map((v: string) => (
                <div
                    key={v}
                    onMouseDown={() => setSelected(v)}
                    style={{
                        padding:    '8px 14px',
                        cursor:     'pointer',
                        fontSize:   13,
                        fontWeight: selected === v ? 700 : 400,
                        color:      selected === v ? '#4f46e5' : '#374151',
                        background: selected === v ? '#eef2ff' : 'transparent',
                    }}
                    onMouseEnter={e => { if (selected !== v) (e.currentTarget as HTMLElement).style.background = '#f3f4f6' }}
                    onMouseLeave={e => { if (selected !== v) (e.currentTarget as HTMLElement).style.background = 'transparent' }}
                >
                    {v}
                </div>
            ))}
        </div>
    )
}
// ────────────────────────────────────────────────────────────────────────────

export default function Loans() {
    const [loans, setLoans] = useState<any[]>([])
    const [customers, setCustomers] = useState<any[]>([])
    const [collectionMonths, setCollectionMonths] = useState<any[]>([])
    const [isDialogOpen, setIsDialogOpen] = useState(false)
    const [creating, setCreating] = useState(false)

    // Filter State
    const [typeFilter, setTypeFilter] = useState<'ALL' | 'LOANS' | ProductType>('ALL')
    const [monthFilter, setMonthFilter] = useState<string>('')
    const [manualCategory, setManualCategory] = useState<string>('')

    // Common form state
    const [loanType, setLoanType] = useState<ProductType>('DAILY')
    const [selectedCustomer, setSelectedCustomer] = useState("")
    const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0])

    // Daily/Monthly form state
    const [amount, setAmount] = useState("")
    const [interestRate, setInterestRate] = useState("10")
    const [tenureDays, setTenureDays] = useState("100")
    const [tenureMonths, setTenureMonths] = useState("12")
    const [emiDueDate, setEmiDueDate] = useState("1")
    const [collectionStartDate, setCollectionStartDate] = useState("")
    const [followUpDays, setFollowUpDays] = useState("")

    // Rental form state
    const [rentalAmount, setRentalAmount] = useState("")
    const [rentalDueDate, setRentalDueDate] = useState("1")
    const [propertyReference, setPropertyReference] = useState("")
    const [leaseStartDate, setLeaseStartDate] = useState("")
    const [leaseEndDate, setLeaseEndDate] = useState("")
    const [rentalAdvanceDeposit, setRentalAdvanceDeposit] = useState("")

    // Chit Fund form state
    const [chitValue, setChitValue] = useState("")
    const [monthlyContribution, setMonthlyContribution] = useState("")
    const [chitDueDate, setChitDueDate] = useState("1")
    const [chitGroupId, setChitGroupId] = useState("")

    // Search State
    const [search, setSearch] = useState("")

    const token = localStorage.getItem("token")

    useEffect(() => {
        fetchData()
        fetchCollectionMonths()
    }, [])

    // Re-fetch loans when month filter changes
    useEffect(() => {
        fetchLoans()
    }, [monthFilter])

    const fetchCollectionMonths = async () => {
        try {
            const config = { headers: { Authorization: `Bearer ${token}` } }
            const res = await axios.get(`${API_URL}/collections/months`, config)
            setCollectionMonths(res.data || [])
        } catch (e) {
            console.error('Failed to fetch collection months', e)
        }
    }

    const fetchLoans = useCallback(async () => {
        try {
            const config = { headers: { Authorization: `Bearer ${token}` } }
            const url = monthFilter
                ? `${API_URL}/loans?limit=2000&month=${monthFilter}`
                : `${API_URL}/loans?limit=2000`
            const loansRes = await axios.get(url, config)
            const loansData = loansRes.data.data || loansRes.data || []
            setLoans(loansData)
        } catch (e) {
            console.error(e)
        }
    }, [token, monthFilter])

    const fetchData = async () => {
        try {
            const config = { headers: { Authorization: `Bearer ${token}` } }
            const custRes = await axios.get(`${API_URL}/customers?limit=1000`, config)
            setCustomers(custRes.data.data || custRes.data || [])
            if ((custRes.data.data || custRes.data)?.length > 0) {
                setSelectedCustomer((custRes.data.data || custRes.data)[0].id)
            }
        } catch (e) {
            console.error(e)
        }
    }

    const resetForm = () => {
        setAmount("")
        setInterestRate("10")
        setTenureDays("100")
        setTenureMonths("12")
        setEmiDueDate("1")
        setRentalAmount("")
        setRentalDueDate("1")
        setPropertyReference("")
        setLeaseStartDate("")
        setLeaseEndDate("")
        setRentalAdvanceDeposit("")
        setChitValue("")
        setMonthlyContribution("")
        setChitDueDate("1")
        setChitGroupId("")
        setStartDate(new Date().toISOString().split('T')[0])
        setCollectionStartDate("")
        setFollowUpDays("")
        setManualCategory("")
    }

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!selectedCustomer) return

        try {
            setCreating(true)
            const config = { headers: { Authorization: `Bearer ${token}` } }

            const payload: any = {
                customerId: selectedCustomer,
                loanType,
                startDate,
            }

            // Add collection schedule fields (for Monthly/Rental/ChitFund)
            if (collectionStartDate) payload.collectionStartDate = Number(collectionStartDate)
            if (followUpDays) payload.followUpDays = Number(followUpDays)

            if (loanType === 'DAILY') {
                payload.principal = Number(amount)
                payload.interestRate = Number(interestRate)
                payload.tenureDays = Number(tenureDays)
            } else if (loanType === 'MONTHLY') {
                payload.principal = Number(amount)
                payload.interestRate = Number(interestRate)
                payload.tenureMonths = Number(tenureMonths)
                payload.emiDueDate = Number(emiDueDate)
            } else if (loanType === 'INTEREST_ONLY') {
                payload.principal = Number(amount)
                payload.interestRate = Number(interestRate)
                if (emiDueDate) payload.emiDueDate = Number(emiDueDate)
            } else if (loanType === 'RENTAL') {
                payload.rentalAmount = Number(rentalAmount)
                payload.rentalDueDate = Number(rentalDueDate)
                payload.propertyReference = propertyReference
                payload.leaseStartDate = leaseStartDate
                payload.leaseEndDate = leaseEndDate
                if (rentalAdvanceDeposit) payload.rentalAdvanceDeposit = Number(rentalAdvanceDeposit)
            } else if (loanType === 'CHITFUND') {
                payload.chitValue = Number(chitValue)
                payload.monthlyContribution = Number(monthlyContribution)
                payload.chitDueDate = Number(chitDueDate)
                payload.chitGroupId = chitGroupId
            }

            await axios.post(`${API_URL}/loans`, payload, config)

            setIsDialogOpen(false)
            resetForm()
            fetchData()
        } catch (e) {
            console.error(e)
            alert("Failed to create loan")
        } finally {
            setCreating(false)
        }
    }

    const onCellValueChanged = useCallback(async (event: CellValueChangedEvent) => {
        const field = event.colDef.field
        if (field === "editableEmi" || field === "status" || field === "loanCategory" || field === "collectionStartDate" || field === "followUpDays") {
            try {
                const config = { headers: { Authorization: `Bearer ${token}` } }
                const updateData: any = {}

                if (field === "editableEmi") {
                    updateData.emiAmount = Number(event.newValue)
                } else if (field === "status") {
                    updateData.status = event.newValue
                } else if (field === "loanCategory") {
                    updateData.loanCategory = event.newValue
                } else if (field === "collectionStartDate") {
                    updateData.collectionStartDate = Number(event.newValue)
                } else if (field === "followUpDays") {
                    updateData.followUpDays = Number(event.newValue)
                }

                await axios.put(`${API_URL}/loans/${event.data.id}`, updateData, config)
                fetchLoans()
            } catch (e) {
                console.error(e)
                alert("Failed to update loan")
                fetchLoans()
            }
        }
    }, [token, fetchLoans])

    const fmt2 = (val: number) => Number(val).toFixed(2)

    // Calculate preview amounts (Daily/Monthly only)
    const previewAmounts = () => {
        const principal = Number(amount) || 0
        const rate = Number(interestRate) || 0

        if (loanType === 'DAILY') {
            const days = Number(tenureDays) || 100
            const interest = (principal * rate) / 100
            const disbursed = principal - interest
            const daily = principal / days
            return { disbursed, total: principal, daily, monthly: null, interest }
        } else if (loanType === 'MONTHLY') {
            const months = Number(tenureMonths) || 12
            const totalInterest = (principal * rate / 100) * (months / 12)
            const total = principal + totalInterest
            const monthly = total / months
            return { disbursed: principal, total, daily: null, monthly, interest: totalInterest }
        }
        return null
    }

    const preview = (loanType === 'DAILY' || loanType === 'MONTHLY') ? previewAmounts() : null

    // Auto-category preview
    const getAutoCategory = () => {
        if (loanType === 'RENTAL') return 'R'
        if (loanType === 'CHITFUND') return 'C'
        if (manualCategory === 'III') return 'III'
        return Number(amount) >= 500000 ? 'II' : 'I'
    }

    // Junk-name guard: never show GRAND TOTAL rows imported from Excel
    const JUNK_PATTERNS = ['GRAND TOTAL', 'GRAND', 'TOTAL']
    const isJunkName = (name: string | undefined) => {
        if (!name) return false
        const u = name.trim().toUpperCase()
        return JUNK_PATTERNS.some(p => u === p || u.startsWith(p + ' ') || u.startsWith(p + '-'))
    }

    // Filter and format data (month filtering is done server-side via API)
    const filteredLoans = loans.filter(l => {
        // Always remove GRAND TOTAL / junk rows
        if (isJunkName(l.customer?.name)) return false

        if (typeFilter === 'LOANS') {
            if (!['I', 'II', 'III'].includes(l.loanCategory || '')) return false
        } else if (typeFilter !== 'ALL' && l.loanType !== typeFilter) {
            return false
        }

        const searchLower = search.toLowerCase().trim()
        if (!searchLower) return true

        // Helpers: formatted date strings for matching
        const dateObj  = l.startDate ? new Date(l.startDate) : null
        const isoDate  = dateObj ? dateObj.toISOString().slice(0, 10) : ''      // 2026-01-21
        const inDate   = dateObj ? dateObj.toLocaleDateString('en-IN') : ''     // 21/1/2026
        const monthStr = dateObj ? dateObj.toLocaleString('en-IN', { month: 'long', year: 'numeric' }).toLowerCase() : ''

        return (
            l.customer?.name.toLowerCase().includes(searchLower) ||
            (l.accountCode || '').toLowerCase().includes(searchLower) ||
            l.id.includes(searchLower) ||
            isoDate.includes(searchLower) ||
            inDate.includes(searchLower) ||
            monthStr.includes(searchLower)
        )
    })

    // Summary stats for the selected period
    const grandTotalPrincipal  = filteredLoans.reduce((s, l) => s + Number(l.principal || 0), 0)
    const grandTotalBalance    = filteredLoans.reduce((s, l) => s + Number(l.balance   || 0), 0)
    const selectedMonthMeta    = collectionMonths.find(m => m.month === monthFilter)
    const selectedMonthLabel   = monthFilter
        ? new Date(Number(monthFilter.split('-')[0]), Number(monthFilter.split('-')[1]) - 1, 1)
            .toLocaleString('en-IN', { month: 'long', year: 'numeric' })
        : 'All Months'
    // Use API-provided collection total when a month is selected, else sum from loans
    const collectionTotal = selectedMonthMeta?.totalAmount ?? null

    const gridData = filteredLoans.map((l, idx) => ({
        ...l,
        sno: idx + 1,
        displayName: l.customer?.name,
        customerReference: l.customer?.reference,
        editableEmi: Number(l.loanType === 'MONTHLY' || l.loanType === 'RENTAL' || l.loanType === 'CHITFUND'
            ? l.emiAmount : l.dailyCollection).toFixed(2),
        interestAmount: Number(l.totalAmount) - Number(l.disbursedAmount)
    }))

    const categoryColors: Record<string, string> = {
        'I': 'bg-blue-50 text-blue-700 border-blue-200',
        'II': 'bg-emerald-50 text-emerald-700 border-emerald-200',
        'III': 'bg-amber-50 text-amber-700 border-amber-200',
        'R': 'bg-orange-50 text-orange-700 border-orange-200',
        'C': 'bg-pink-50 text-pink-700 border-pink-200',
    }

    const typeColors: Record<string, string> = {
        'DAILY': 'bg-blue-50 text-blue-700 border-blue-200',
        'MONTHLY': 'bg-indigo-50 text-indigo-700 border-indigo-200',
        'RENTAL': 'bg-orange-50 text-orange-700 border-orange-200',
        'CHITFUND': 'bg-pink-50 text-pink-700 border-pink-200',
    }

    const colDefs: ColDef[] = [
        {
            field: "sno", headerName: "S.No", width: 70,
            filter: false, sortable: true,
        },
        {
            field: "accountCode", headerName: "AID", width: 90,
            filter: 'agTextColumnFilter',
            cellStyle: { fontWeight: 'bold', color: '#6366f1' },
        },
        {
            field: "displayName", headerName: "Customer", flex: 1,
            filter: 'agTextColumnFilter',
            filterParams: { filterOptions: ['contains', 'startsWith', 'equals'], maxNumConditions: 1 },
        },
        {
            field: "customerReference", headerName: "Description", flex: 1,
            filter: 'agTextColumnFilter',
        },
        {
            field: "loanType",
            headerName: "Type",
            width: 115,
            filter: SelectFilter,
            filterParams: { values: ['DAILY', 'MONTHLY', 'INTEREST_ONLY', 'RENTAL', 'CHITFUND'] },
            cellRenderer: (p: any) => (
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${typeColors[p.value] || 'bg-gray-100'}`}>
                    {p.value}
                </span>
            ),
        },
        {
            field: "loanCategory",
            headerName: "Cat.",
            width: 85,
            editable: true,
            filter: SelectFilter,
            filterParams: { values: ['I', 'II', 'III', 'R', 'C'] },
            cellEditor: 'agSelectCellEditor',
            cellEditorParams: { values: ['I', 'II', 'III', 'R', 'C'] },
            cellRenderer: (p: any) => (
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${categoryColors[p.value] || 'bg-gray-100'}`}>
                    {p.value || '-'}
                </span>
            ),
        },
        {
            field: "startDate",
            headerName: "Issue Date",
            width: 115,
            filter: 'agDateColumnFilter',
            filterParams: { filterOptions: ['equals', 'lessThan', 'greaterThan', 'inRange'], maxNumConditions: 1 },
            valueFormatter: (p: any) => p.value ? new Date(p.value).toLocaleDateString('en-IN') : '-',
        },
        {
            field: "endDate",
            headerName: "Closing Date",
            width: 115,
            filter: 'agDateColumnFilter',
            filterParams: { filterOptions: ['equals', 'lessThan', 'greaterThan', 'inRange'], maxNumConditions: 1 },
            valueFormatter: (p: any) => p.value ? new Date(p.value).toLocaleDateString('en-IN') : '-',
        },
        {
            field: "collectionStartDate",
            headerName: "Coll. Day",
            width: 90,
            editable: true,
            filter: 'agNumberColumnFilter',
            cellEditor: 'agNumberCellEditor',
            cellStyle: { backgroundColor: '#ecfdf5', color: '#047857' },
            valueFormatter: (p: any) => p.value ? `Day ${p.value}` : '-',
        },
        {
            field: "followUpDays",
            headerName: "F/U Days",
            width: 90,
            editable: true,
            filter: 'agNumberColumnFilter',
            cellEditor: 'agNumberCellEditor',
            cellStyle: { backgroundColor: '#fef3c7', color: '#92400e' },
            valueFormatter: (p: any) => p.value ? `${p.value}d` : '-',
        },
        {
            field: "principal",
            headerName: "Principal",
            width: 130,
            filter: 'agNumberColumnFilter',
            filterParams: { filterOptions: ['equals', 'lessThan', 'greaterThan', 'inRange'], maxNumConditions: 1 },
            valueFormatter: (p: any) => `₹${Number(p.value).toFixed(2)}`,
        },
        {
            field: "interestAmount",
            headerName: "Interest",
            width: 120,
            filter: 'agNumberColumnFilter',
            valueFormatter: (p: any) => `₹${Number(p.value).toFixed(2)}`,
        },
        {
            field: "editableEmi",
            headerName: "EMI",
            width: 120,
            editable: true,
            filter: 'agNumberColumnFilter',
            cellEditor: 'agNumberCellEditor',
            valueFormatter: (p: any) => `₹${Number(p.value).toFixed(2)}`,
            cellStyle: { backgroundColor: '#fef3c7', fontWeight: 'bold', color: '#b45309' },
        },
        {
            field: "balance",
            headerName: "Balance",
            width: 130,
            filter: 'agNumberColumnFilter',
            filterParams: { filterOptions: ['equals', 'lessThan', 'greaterThan', 'inRange'], maxNumConditions: 1 },
            valueFormatter: (p: any) => `₹${Number(p.value).toFixed(2)}`,
        },
        {
            field: "status",
            headerName: "Status",
            width: 115,
            editable: true,
            filter: SelectFilter,
            filterParams: { values: ['ACTIVE', 'CLOSED', 'INACTIVE', 'OVERDUE'] },
            cellEditor: 'agSelectCellEditor',
            cellEditorParams: { values: ['ACTIVE', 'CLOSED', 'INACTIVE', 'OVERDUE'] },
            cellRenderer: (p: any) => {
                const colors: any = {
                    'ACTIVE':   'bg-green-100 text-green-700 border-green-200',
                    'CLOSED':   'bg-slate-100 text-slate-700 border-slate-200',
                    'INACTIVE': 'bg-amber-100 text-amber-700 border-amber-200',
                    'OVERDUE':  'bg-red-100 text-red-700 border-red-200',
                }
                return (
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${colors[p.value] || 'bg-gray-100'}`}>
                        {p.value}
                    </span>
                )
            },
        },
    ]

    // Product type selector buttons
    const productTypes: { value: ProductType; label: string; desc: string; color: string }[] = [
        { value: 'DAILY', label: 'Daily', desc: 'Daily payment loan', color: 'blue' },
        { value: 'MONTHLY', label: 'Monthly', desc: 'Monthly EMI loan', color: 'indigo' },
        { value: 'INTEREST_ONLY', label: 'Interest Only', desc: 'Open-ended, interest monthly', color: 'teal' },
        { value: 'RENTAL', label: 'Rental', desc: 'Rental collection', color: 'orange' },
        { value: 'CHITFUND', label: 'Chit Fund', desc: 'Chit fund subscription', color: 'pink' },
    ]

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">Loans</h2>
                    <p className="text-muted-foreground">Manage loans, rentals, and chit funds.</p>
                </div>
                <Dialog open={isDialogOpen} onOpenChange={(open) => { setIsDialogOpen(open); if (!open) resetForm(); }}>
                    <DialogTrigger asChild>
                        <Button>
                            <Plus className="mr-2 h-4 w-4" /> New Loan
                        </Button>
                    </DialogTrigger>
                    <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
                        <DialogHeader>
                            <DialogTitle>Create New Entry</DialogTitle>
                            <DialogDescription>Select product type and fill in details.</DialogDescription>
                        </DialogHeader>
                        <form onSubmit={handleCreate} className="space-y-4 py-4">
                            {/* Product Type Selector */}
                            <div className="space-y-2">
                                <Label>Product Type</Label>
                                <div className="grid grid-cols-4 gap-2">
                                    {productTypes.map(pt => (
                                        <button
                                            key={pt.value}
                                            type="button"
                                            onClick={() => setLoanType(pt.value)}
                                            className={`px-3 py-2 rounded-lg border-2 text-xs font-semibold transition-all ${loanType === pt.value
                                                ? `border-${pt.color}-500 bg-${pt.color}-50 text-${pt.color}-700 shadow-md`
                                                : 'border-gray-200 bg-white text-gray-500 hover:border-gray-300'
                                                }`}
                                        >
                                            {pt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Customer Selector (Common) */}
                            <div className="space-y-2">
                                <Label>Select Customer</Label>
                                <select
                                    className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm"
                                    value={selectedCustomer}
                                    onChange={e => setSelectedCustomer(e.target.value)}
                                >
                                    {customers.map((c: any) => (
                                        <option key={c.id} value={c.id}>{c.name} ({c.customerCode})</option>
                                    ))}
                                </select>
                            </div>

                            {/* ═══════ INTEREST ONLY FIELDS ═══════ */}
                            {loanType === 'INTEREST_ONLY' && (
                                <>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label>Principal Amount (₹)</Label>
                                            <Input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="100000" required />
                                        </div>
                                        <div className="space-y-2">
                                            <Label>Annual Interest Rate (%)</Label>
                                            <Input type="number" step="0.5" value={interestRate} onChange={e => setInterestRate(e.target.value)} placeholder="12" required />
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label>Start Date</Label>
                                            <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} required />
                                        </div>
                                        <div className="space-y-2">
                                            <Label>EMI Due Date (Day of Month)</Label>
                                            <Input type="number" min="1" max="28" value={emiDueDate} onChange={e => setEmiDueDate(e.target.value)} placeholder="1" />
                                        </div>
                                    </div>
                                    {amount && interestRate && (
                                        <div className="rounded-lg bg-teal-50 border border-teal-200 p-4 space-y-2 text-sm">
                                            <div className="font-semibold text-teal-800 text-base mb-2">Interest-Only Loan Preview</div>
                                            <div className="flex justify-between">
                                                <span className="text-teal-700">Principal Disbursed:</span>
                                                <span className="font-bold text-green-700">₹{fmt2(Number(amount))}</span>
                                            </div>
                                            <div className="flex justify-between text-orange-600">
                                                <span>Monthly Interest ({interestRate}% p.a.):</span>
                                                <span className="font-bold">₹{fmt2(Number(amount) * Number(interestRate) / 100 / 12)}</span>
                                            </div>
                                            <div className="flex justify-between text-xs text-teal-600 border-t border-teal-200 pt-2">
                                                <span>Balance only reduces when customer makes a principal repayment.</span>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}

                            {/* ═══════ DAILY / MONTHLY FIELDS ═══════ */}
                            {(loanType === 'DAILY' || loanType === 'MONTHLY') && (
                                <>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label>Principal Amount (₹)</Label>
                                            <Input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="10000" required />
                                        </div>
                                        <div className="space-y-2">
                                            <Label>Interest Rate (%)</Label>
                                            <Input type="number" step="0.5" value={interestRate} onChange={e => setInterestRate(e.target.value)} placeholder="10" required />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label>Start Date</Label>
                                            <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} required />
                                        </div>
                                        <div className="space-y-2">
                                            <Label>{loanType === 'DAILY' ? 'Tenure (Days)' : 'Tenure (Months)'}</Label>
                                            {loanType === 'DAILY' ? (
                                                <Input type="number" value={tenureDays} onChange={e => setTenureDays(e.target.value)} placeholder="100" required />
                                            ) : (
                                                <Input type="number" value={tenureMonths} onChange={e => setTenureMonths(e.target.value)} placeholder="12" required />
                                            )}
                                        </div>
                                    </div>

                                    {loanType === 'MONTHLY' && (
                                        <div className="space-y-2">
                                            <Label>EMI Due Date (Day of Month)</Label>
                                            <Input type="number" min="1" max="28" value={emiDueDate} onChange={e => setEmiDueDate(e.target.value)} placeholder="1" required />
                                        </div>
                                    )}

                                    {/* Collection Schedule (Monthly only) */}
                                    {loanType === 'MONTHLY' && (
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-2">
                                                <Label>Collection Start Day</Label>
                                                <Input type="number" min="1" max="28" value={collectionStartDate} onChange={e => setCollectionStartDate(e.target.value)} placeholder="Day of month" />
                                            </div>
                                            <div className="space-y-2">
                                                <Label>Follow-up Days</Label>
                                                <Input type="number" min="0" max="30" value={followUpDays} onChange={e => setFollowUpDays(e.target.value)} placeholder="Days after due" />
                                            </div>
                                        </div>
                                    )}



                                    {/* Preview Box */}
                                    {amount && preview && (
                                        <div className="rounded-lg bg-muted p-4 space-y-2 text-sm">
                                            <div className="font-medium text-base mb-2">Loan Preview</div>
                                            <div className="flex justify-between">
                                                <span>Principal:</span>
                                                <span className="font-bold">₹{fmt2(Number(amount))}</span>
                                            </div>
                                            <div className="flex justify-between text-orange-600">
                                                <span>Interest ({interestRate}%):</span>
                                                <span className="font-bold">₹{fmt2(preview.interest)}</span>
                                            </div>
                                            <div className="flex justify-between border-t pt-2">
                                                <span>Disbursed to Customer:</span>
                                                <span className="font-bold text-green-600">₹{fmt2(preview.disbursed)}</span>
                                            </div>
                                            <div className="flex justify-between">
                                                <span>Total Repayment:</span>
                                                <span className="font-bold">₹{fmt2(preview.total)}</span>
                                            </div>
                                            <div className="flex justify-between text-blue-600">
                                                <span>{loanType === 'DAILY' ? 'Daily Collection:' : 'Monthly EMI:'}</span>
                                                <span className="font-bold">
                                                    ₹{fmt2(preview.daily || preview.monthly || 0)}
                                                </span>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}

                            {/* ═══════ RENTAL FIELDS ═══════ */}
                            {loanType === 'RENTAL' && (
                                <>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label>Monthly Rent (₹)</Label>
                                            <Input type="number" value={rentalAmount} onChange={e => setRentalAmount(e.target.value)} placeholder="5000" required />
                                        </div>
                                        <div className="space-y-2">
                                            <Label>Due Date (Day of Month)</Label>
                                            <Input type="number" min="1" max="28" value={rentalDueDate} onChange={e => setRentalDueDate(e.target.value)} required />
                                        </div>
                                    </div>

                                    <div className="space-y-2">
                                        <Label>Property Reference</Label>
                                        <Input value={propertyReference} onChange={e => setPropertyReference(e.target.value)} placeholder="e.g. Shop No. 12, Anna Nagar" />
                                    </div>

                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label>Lease Start</Label>
                                            <Input type="date" value={leaseStartDate} onChange={e => setLeaseStartDate(e.target.value)} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label>Lease End</Label>
                                            <Input type="date" value={leaseEndDate} onChange={e => setLeaseEndDate(e.target.value)} />
                                        </div>
                                    </div>

                                    <div className="space-y-2">
                                        <Label>Advance Deposit (₹)</Label>
                                        <Input type="number" value={rentalAdvanceDeposit} onChange={e => setRentalAdvanceDeposit(e.target.value)} placeholder="Optional" />
                                    </div>

                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label>Collection Start Day</Label>
                                            <Input type="number" min="1" max="28" value={collectionStartDate} onChange={e => setCollectionStartDate(e.target.value)} placeholder="Day of month" />
                                        </div>
                                        <div className="space-y-2">
                                            <Label>Follow-up Days</Label>
                                            <Input type="number" min="0" max="30" value={followUpDays} onChange={e => setFollowUpDays(e.target.value)} placeholder="Days after due" />
                                        </div>
                                    </div>

                                    <div className="rounded-lg bg-orange-50 border border-orange-200 p-3 text-sm">
                                        <div className="font-semibold text-orange-700 mb-1">Rental Summary</div>
                                        <div className="flex justify-between">
                                            <span>Monthly Rent:</span>
                                            <span className="font-bold">₹{fmt2(Number(rentalAmount) || 0)}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span>Category:</span>
                                            <span className="font-bold text-orange-600">R (Rental)</span>
                                        </div>
                                    </div>
                                </>
                            )}

                            {/* ═══════ CHIT FUND FIELDS ═══════ */}
                            {loanType === 'CHITFUND' && (
                                <>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label>Chit Value (₹)</Label>
                                            <Input type="number" value={chitValue} onChange={e => setChitValue(e.target.value)} placeholder="100000" required />
                                        </div>
                                        <div className="space-y-2">
                                            <Label>Monthly Contribution (₹)</Label>
                                            <Input type="number" value={monthlyContribution} onChange={e => setMonthlyContribution(e.target.value)} placeholder="5000" required />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label>Due Date (Day of Month)</Label>
                                            <Input type="number" min="1" max="28" value={chitDueDate} onChange={e => setChitDueDate(e.target.value)} required />
                                        </div>
                                        <div className="space-y-2">
                                            <Label>Chit Group ID</Label>
                                            <Input value={chitGroupId} onChange={e => setChitGroupId(e.target.value)} placeholder="e.g. CG-001" />
                                        </div>
                                    </div>

                                    <div className="space-y-2">
                                        <Label>Start Date</Label>
                                        <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} required />
                                    </div>

                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label>Collection Start Day</Label>
                                            <Input type="number" min="1" max="28" value={collectionStartDate} onChange={e => setCollectionStartDate(e.target.value)} placeholder="Day of month" />
                                        </div>
                                        <div className="space-y-2">
                                            <Label>Follow-up Days</Label>
                                            <Input type="number" min="0" max="30" value={followUpDays} onChange={e => setFollowUpDays(e.target.value)} placeholder="Days after due" />
                                        </div>
                                    </div>

                                    <div className="rounded-lg bg-pink-50 border border-pink-200 p-3 text-sm">
                                        <div className="font-semibold text-pink-700 mb-1">Chit Fund Summary</div>
                                        <div className="flex justify-between">
                                            <span>Chit Value:</span>
                                            <span className="font-bold">₹{fmt2(Number(chitValue) || 0)}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span>Monthly Contribution:</span>
                                            <span className="font-bold">₹{fmt2(Number(monthlyContribution) || 0)}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span>Category:</span>
                                            <span className="font-bold text-pink-600">C (Chit Fund)</span>
                                        </div>
                                    </div>
                                </>
                            )}

                            <DialogFooter>
                                <Button type="submit" disabled={creating}>
                                    {creating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : loanType === 'RENTAL' ? 'Add Rental' : loanType === 'CHITFUND' ? 'Add Chit Fund' : 'Disburse Loan'}
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>
            </div>

            <style>{`
                .ag-theme-quartz .ag-cell { 
                    border-right: 1px solid #cbd5e1 !important; 
                }
                .ag-theme-quartz .ag-row { 
                    border-bottom: 1px solid #94a3b8 !important; 
                }
                .ag-theme-quartz .ag-header-cell { 
                    border-right: 1px solid #cbd5e1 !important; 
                }
                .ag-theme-quartz .ag-header { 
                    border-bottom: 2px solid #64748b !important; 
                }
                .ag-theme-quartz .ag-row-even { 
                    background-color: #f8fafc !important; 
                }
                .ag-theme-quartz .ag-row:hover { 
                    background-color: #e2e8f0 !important; 
                }
            `}</style>

            <Card>
                <CardHeader className="pb-3">
                    {/* Toolbar Row */}
                    <div className="flex items-center justify-between flex-wrap gap-3">
                        <div className="flex items-center gap-4">
                            <CardTitle>All Loans</CardTitle>
                            <Tabs value={typeFilter} onValueChange={(v) => setTypeFilter(v as any)}>
                                <TabsList>
                                    <TabsTrigger value="ALL">All</TabsTrigger>
                                    <TabsTrigger value="LOANS">Loans</TabsTrigger>
                                    <TabsTrigger value="RENTAL">Rental</TabsTrigger>
                                    <TabsTrigger value="CHITFUND">Chit Fund</TabsTrigger>
                                </TabsList>
                            </Tabs>
                        </div>
                        <div className="flex items-center gap-2">
                            {/* Month Filter Dropdown — based on actual collection months */}
                            <select
                                className="h-9 rounded-md border border-input bg-background px-3 py-1 text-sm font-medium shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 min-w-[180px]"
                                value={monthFilter}
                                onChange={e => setMonthFilter(e.target.value)}
                            >
                                <option value="">All Months</option>
                                {collectionMonths.map(m => {
                                    const [yr, mn] = m.month.split('-')
                                    const label = new Date(Number(yr), Number(mn) - 1, 1)
                                        .toLocaleString('en-IN', { month: 'long', year: 'numeric' })
                                    return (
                                        <option key={m.month} value={m.month}>
                                            {label} ({m.loanCount} loans)
                                        </option>
                                    )
                                })}
                            </select>
                            {/* Search */}
                            <div className="relative w-60">
                                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                                <Input placeholder="Search name, date, account..." className="pl-8" value={search} onChange={e => setSearch(e.target.value)} />
                            </div>
                        </div>
                    </div>

                    {/* Grand Total Summary Bar */}
                    <div className="mt-3 flex flex-wrap items-center gap-4 rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-violet-50 px-5 py-3">
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-widest text-indigo-400">Period</span>
                            <span className="text-sm font-bold text-indigo-800">{selectedMonthLabel}</span>
                        </div>
                        <div className="h-5 w-px bg-indigo-200" />
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-widest text-indigo-400">Loans</span>
                            <span className="text-sm font-bold text-indigo-800">{filteredLoans.length}</span>
                        </div>
                        <div className="h-5 w-px bg-indigo-200" />
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-widest text-indigo-400">Total Principal</span>
                            <span className="text-base font-extrabold text-emerald-700">
                                ₹{grandTotalPrincipal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </span>
                        </div>
                        <div className="h-5 w-px bg-indigo-200" />
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-widest text-indigo-400">Collections Total</span>
                            <span className="text-base font-extrabold text-violet-700">
                                {collectionTotal !== null
                                    ? `₹${Number(collectionTotal).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
                                    : '—'}
                            </span>
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="ag-theme-quartz" style={{ height: 600, width: '100%' }}>
                        <AgGridReact
                            rowData={gridData}
                            columnDefs={colDefs}
                            pagination={true}
                            paginationPageSize={50}
                            onCellValueChanged={onCellValueChanged}
                            defaultColDef={{
                                filter: true,
                                sortable: true,
                                resizable: true,
                                minWidth: 100,
                            }}
                            rowHeight={48}
                            headerHeight={50}
                        />
                    </div>
                </CardContent>
            </Card>
        </div>
    )
}
