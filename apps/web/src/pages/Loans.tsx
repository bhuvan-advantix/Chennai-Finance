import { useState, useEffect, useCallback, useMemo, useRef } from "react"
import { useNavigate } from "react-router-dom"
import axios from "axios"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { ChevronsUpDown, Plus, Search, Loader2, Trash2, UserPlus } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AgGridReact } from 'ag-grid-react'
import { ModuleRegistry, AllCommunityModule } from 'ag-grid-community'
import type { ColDef, CellValueChangedEvent } from 'ag-grid-community'
import "ag-grid-community/styles/ag-grid.css"
import "ag-grid-community/styles/ag-theme-quartz.css"

ModuleRegistry.registerModules([AllCommunityModule])

import { API_URL } from "@/lib/config"
import { SelectFilter } from "@/components/grid/SelectFilter"
import { AmountFilter } from "@/components/grid/AmountFilter"
import { fitGridColumns } from "@/components/grid/fitGridColumns"
import { CategorySummary } from "@/components/CategorySummary"
import { buildCategorySummaryStats, type CategoryFilter } from "@/lib/categorySummary"
import { displayCustomerName } from "@/lib/displayCustomerName"

type ProductType = 'DAILY' | 'MONTHLY' | 'RENTAL' | 'CHITFUND' | 'INTEREST_ONLY'
type LoanStatusFilter = 'ALL' | 'ACTIVE' | 'CLOSED'
type LoansProps = {
    initialStatusFilter?: LoanStatusFilter
}

const isActiveLoanStatus = (status: unknown) => ['ACTIVE', 'OVERDUE'].includes(String(status || '').toUpperCase())

const matchesStatusFilter = (loan: any, filter: LoanStatusFilter) => {
    if (filter === 'ALL') return true
    if (filter === 'ACTIVE') return isActiveLoanStatus(loan.status)
    return loan.status === filter
}

export default function Loans({ initialStatusFilter = 'ALL' }: LoansProps = {}) {
    const navigate = useNavigate()
    const [loans, setLoans] = useState<any[]>([])
    const [customers, setCustomers] = useState<any[]>([])
    const [collectionMonths, setCollectionMonths] = useState<any[]>([])
    const [isDialogOpen, setIsDialogOpen] = useState(false)
    const [creating, setCreating] = useState(false)

    // Selection
    const [selectedRows, setSelectedRows] = useState<any[]>([])
    const [gridApi, setGridApi] = useState<any>(null)
    const [batchCategory, setBatchCategory] = useState("")
    const [batchType, setBatchType] = useState<ProductType | "">("")
    const [isBatchUpdating, setIsBatchUpdating] = useState(false)
    const [exactDateFilter, setExactDateFilter] = useState<string>('')
    const [pageTotals, setPageTotals] = useState({ principal: 0, balance: 0 })

    // Filter State
    const [typeFilter, setTypeFilter] = useState<'ALL' | 'LOANS' | ProductType>('ALL')
    const [statusFilter, setStatusFilter] = useState<LoanStatusFilter>(initialStatusFilter)
    const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL')
    const [monthFilter, setMonthFilter] = useState<string>('')

    // Common form state
    const [loanType, setLoanType] = useState<ProductType>('DAILY')
    const [loanCategory, setLoanCategory] = useState("I")
    const [selectedCustomer, setSelectedCustomer] = useState("")
    const [customerSearch, setCustomerSearch] = useState("")
    const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false)
    const customerPickerRef = useRef<HTMLDivElement | null>(null)
    const lastGridSaveRef = useRef<{ key: string; at: number } | null>(null)
    const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0])

    // Unified form state
    const [amount, setAmount] = useState("")
    const [interestInputMode, setInterestInputMode] = useState<"PERCENT" | "RUPEES">("PERCENT")
    const [interestRate, setInterestRate] = useState("10")
    const [interestAmount, setInterestAmount] = useState("")
    const [tenureValue, setTenureValue] = useState("100")
    const [tenureUnit, setTenureUnit] = useState<"DAYS" | "MONTHS" | "YEARS">("DAYS")

    // Overrides & Auto-calcs
    const [overrideTotal, setOverrideTotal] = useState("")
    const [overrideEmi, setOverrideEmi] = useState("")
    const [isOverrideActive, setIsOverrideActive] = useState(false)

    // Derived interest amount in ₹
    const tenureDaysValue = useMemo(() => {
        const tenure = Number(tenureValue) || 0
        if (tenureUnit === 'MONTHS') return tenure * 30
        if (tenureUnit === 'YEARS') return tenure * 365
        return tenure
    }, [tenureValue, tenureUnit])

    const tenureMonthsValue = useMemo(() => {
        const tenure = Number(tenureValue) || 0
        if (tenureUnit === 'YEARS') return tenure * 12
        if (tenureUnit === 'DAYS') return Math.ceil(tenure / 30)
        return tenure
    }, [tenureValue, tenureUnit])

    const calculateInterestFromRate = useCallback((principal: number, rate: number) => {
        if (loanType === 'DAILY') return (principal * rate) / 100
        if (loanType === 'MONTHLY') return (principal * rate / 100) * ((tenureMonthsValue || 0) / 12)
        if (loanType === 'INTEREST_ONLY') return (principal * rate / 100 / 12)
        return 0
    }, [loanType, tenureMonthsValue])

    const calculateRateFromInterest = useCallback((principal: number, interest: number) => {
        if (principal <= 0) return 0
        if (loanType === 'DAILY') return (interest / principal) * 100
        if (loanType === 'MONTHLY') {
            const months = tenureMonthsValue || 0
            return months > 0 ? (interest * 100 * 12) / (principal * months) : 0
        }
        if (loanType === 'INTEREST_ONLY') return (interest * 100 * 12) / principal
        return 0
    }, [loanType, tenureMonthsValue])

    const interestAmountRupees = useMemo(() => {
        const principal = Number(amount) || 0;
        const rate = Number(interestRate) || 0;
        return calculateInterestFromRate(principal, rate);
    }, [amount, interestRate, calculateInterestFromRate]);

    useEffect(() => {
        if (interestInputMode === 'RUPEES') return
        setInterestAmount(interestAmountRupees > 0 ? interestAmountRupees.toFixed(2) : "")
    }, [interestAmountRupees, interestInputMode])

    useEffect(() => {
        if (interestInputMode !== 'RUPEES') return
        const principal = Number(amount) || 0
        const interest = Number(interestAmount) || 0
        const nextRate = calculateRateFromInterest(principal, interest)
        setInterestRate(Number.isFinite(nextRate) && nextRate > 0 ? nextRate.toFixed(2) : "0")
    }, [amount, interestAmount, interestInputMode, calculateRateFromInterest])

    useEffect(() => {
        if (isOverrideActive) return;
        if (loanType === 'DAILY' || loanType === 'MONTHLY') {
            const principal = Number(amount) || 0;
            const rate = Number(interestRate) || 0;
            let total = 0, emi = 0;
            if (loanType === 'DAILY') {
                const days = tenureDaysValue;
                total = principal; 
                emi = days > 0 ? principal / days : 0;
            } else {
                const months = tenureMonthsValue;
                const totalInterest = (principal * rate / 100) * (months / 12);
                total = principal + totalInterest;
                emi = months > 0 ? total / months : 0;
            }
            setOverrideTotal(total > 0 ? total.toFixed(2) : "");
            setOverrideEmi(emi > 0 ? emi.toFixed(2) : "");
        } else if (loanType === 'INTEREST_ONLY') {
            const principal = Number(amount) || 0;
            const rate = Number(interestRate) || 0;
            const emi = (principal * rate / 100 / 12);
            setOverrideTotal(principal > 0 ? principal.toFixed(2) : "");
            setOverrideEmi(emi > 0 ? emi.toFixed(2) : "");
        }
    }, [amount, interestRate, tenureDaysValue, tenureMonthsValue, loanType, isOverrideActive]);

    const handleInterestRateChange = (val: string) => {
        setInterestInputMode("PERCENT");
        setIsOverrideActive(false);
        setInterestRate(val);
    }

    const handleInterestAmountChange = (val: string) => {
        setInterestInputMode("RUPEES");
        setIsOverrideActive(false);
        setInterestAmount(val);
        const principal = Number(amount) || 0
        const nextRate = calculateRateFromInterest(principal, Number(val) || 0)
        setInterestRate(Number.isFinite(nextRate) && nextRate > 0 ? nextRate.toFixed(2) : "0")
    }

    const handleInterestInputModeChange = (mode: "PERCENT" | "RUPEES") => {
        setInterestInputMode(mode)
        if (mode === 'RUPEES') {
            setInterestAmount(interestAmountRupees > 0 ? interestAmountRupees.toFixed(2) : "")
        }
    }

    const formatSmartNumber = (value: number) => {
        if (!Number.isFinite(value) || value <= 0) return ""
        return Number.isInteger(value) ? String(value) : value.toFixed(2)
    }

    const daysFromTenure = (value = tenureValue, unit = tenureUnit) => {
        const tenure = Number(value) || 0
        if (unit === 'MONTHS') return tenure * 30
        if (unit === 'YEARS') return tenure * 365
        return tenure
    }

    const monthsFromTenure = (value = tenureValue, unit = tenureUnit) => {
        const tenure = Number(value) || 0
        if (unit === 'YEARS') return tenure * 12
        if (unit === 'DAYS') return tenure / 30
        return tenure
    }

    const collectionPeriodsFromTenure = (value = tenureValue, unit = tenureUnit) => {
        if (loanType === 'DAILY') return daysFromTenure(value, unit)
        if (loanType === 'MONTHLY') return monthsFromTenure(value, unit)
        return 0
    }

    const handlePrincipalChange = (val: string) => {
        setAmount(val)
        if (loanType === 'DAILY') {
            const periods = collectionPeriodsFromTenure()
            const total = val || ""
            setOverrideTotal(total)
            if (isOverrideActive && periods > 0) {
                setOverrideEmi(formatSmartNumber((Number(total) || 0) / periods))
            }
        }
    }

    const handleTenureValueChange = (val: string) => {
        setTenureValue(val)
        const periods = collectionPeriodsFromTenure(val)
        const total = Number(overrideTotal) || Number(amount) || 0
        if ((loanType === 'DAILY' || loanType === 'MONTHLY') && total > 0 && periods > 0) {
            setIsOverrideActive(true)
            setOverrideEmi(formatSmartNumber(total / periods))
        } else {
            setIsOverrideActive(false)
        }
    }

    const handleTenureUnitChange = (unit: "DAYS" | "MONTHS" | "YEARS") => {
        const days = tenureDaysValue
        setIsOverrideActive(false)
        setTenureUnit(unit)
        if (days > 0) {
            if (unit === 'MONTHS') setTenureValue(formatSmartNumber(days / 30))
            else if (unit === 'YEARS') setTenureValue(formatSmartNumber(days / 365))
            else setTenureValue(formatSmartNumber(days))
        }
    }

    const handleOverrideTotal = (val: string) => {
        setIsOverrideActive(true);
        setOverrideTotal(val);
        const periods = collectionPeriodsFromTenure()
        const total = Number(val) || 0
        if (periods > 0 && total > 0) {
            setOverrideEmi(formatSmartNumber(total / periods))
        }
    }

    const handleOverrideEmi = (val: string) => {
        setIsOverrideActive(true);
        setOverrideEmi(val);
        const periods = collectionPeriodsFromTenure()
        const collection = Number(val) || 0
        if ((loanType === 'DAILY' || loanType === 'MONTHLY') && periods > 0 && collection > 0) {
            setOverrideTotal(formatSmartNumber(periods * collection))
        }
    }

    // Schedule / Extras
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

    // Inline New Customer State
    const [isNewCustomer, setIsNewCustomer] = useState(false)
    const [newCustomerName, setNewCustomerName] = useState("")
    const [newCustomerPhone, setNewCustomerPhone] = useState("")
    
    // Search State
    const [search, setSearch] = useState("")

    const token = localStorage.getItem("token")

    useEffect(() => {
        fetchData()
        fetchCollectionMonths()
    }, [])

    useEffect(() => {
        setStatusFilter(initialStatusFilter)
    }, [initialStatusFilter])

    useEffect(() => {
        if (!customerDropdownOpen) return
        const handleOutsideClick = (event: MouseEvent) => {
            if (!customerPickerRef.current?.contains(event.target as Node)) {
                setCustomerDropdownOpen(false)
            }
        }
        document.addEventListener('mousedown', handleOutsideClick)
        return () => document.removeEventListener('mousedown', handleOutsideClick)
    }, [customerDropdownOpen])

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
            const custRes = await axios.get(`${API_URL}/customers?limit=5000`, config)
            const rawCustomers = custRes.data.data || custRes.data || []
            const sorted = [...rawCustomers].sort((a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
            setCustomers(sorted)
            if (sorted.length > 0) {
                setSelectedCustomer(sorted[0].id)
            }
        } catch (e) {
            console.error(e)
        }
    }

    const resetForm = () => {
        setAmount("")
        setInterestInputMode("PERCENT")
        setInterestRate("10")
        setInterestAmount("")
        setTenureValue("100")
        setTenureUnit("DAYS")
        setOverrideTotal("")
        setOverrideEmi("")
        setIsOverrideActive(false)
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
        setCustomerSearch("")
        setCustomerDropdownOpen(false)
        setCollectionStartDate("")
        setFollowUpDays("")
        setIsNewCustomer(false)
        setNewCustomerName("")
        setNewCustomerPhone("")
        setLoanType("DAILY")
        setLoanCategory("I")
    }

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!isNewCustomer && !selectedCustomer) return
        if (isNewCustomer && !newCustomerName) return

        try {
            setCreating(true)
            const config = { headers: { Authorization: `Bearer ${token}` } }

            let targetCustomerId = selectedCustomer

            if (isNewCustomer) {
                const custRes = await axios.post(`${API_URL}/customers`, {
                    name: newCustomerName,
                    phone: newCustomerPhone || undefined,
                    status: 'ACTIVE'
                }, config)
                targetCustomerId = custRes.data.id
            }

            const payload: any = {
                customerId: targetCustomerId,
                loanType,
                startDate,
            }
            if (loanType !== 'RENTAL' && loanType !== 'CHITFUND') {
                payload.loanCategory = loanCategory
            }

            if (collectionStartDate) payload.collectionStartDate = Number(collectionStartDate)
            if (followUpDays) payload.followUpDays = Number(followUpDays)

            if (loanType === 'DAILY' || loanType === 'MONTHLY') {
                payload.principal = Number(amount)
                payload.interestRate = Number(interestRate)
                if (loanType === 'DAILY') {
                    payload.tenureDays = tenureDaysValue;
                } else {
                    payload.tenureMonths = tenureMonthsValue;
                    payload.emiDueDate = Number(emiDueDate)
                }
                if (isOverrideActive) {
                    if (overrideTotal) payload.overrideTotalAmount = Number(overrideTotal);
                    if (overrideEmi) payload.overrideEmiAmount = Number(overrideEmi);
                }
            } else if (loanType === 'INTEREST_ONLY') {
                payload.principal = Number(amount)
                payload.interestRate = Number(interestRate)
                if (emiDueDate) payload.emiDueDate = Number(emiDueDate)
                if (isOverrideActive && overrideEmi) payload.overrideEmiAmount = Number(overrideEmi);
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
            fetchLoans()
            fetchCollectionMonths()
        } catch (e) {
            console.error(e)
            alert("Failed to create loan")
        } finally {
            setCreating(false)
        }
    }

    const saveGridEdit = useCallback(async (event: any, rawValue?: any) => {
        const field = event.colDef.field
        if (!field) return;

        try {
            const config = { headers: { Authorization: `Bearer ${token}` } }
            const updateData: any = {}

            const val = rawValue === undefined || rawValue === null
                ? (event.newValue === undefined || event.newValue === null ? "" : event.newValue)
                : rawValue;
            const parseNumber = (raw: any) => {
                if (raw === "") return null
                const parsed = Number(String(raw).replace(/[^\d.-]/g, ""))
                return Number.isFinite(parsed) ? parsed : null
            }

            const financeFields = [
                "principal",
                "interestRate",
                "interestAmount",
                "totalAmount",
                "disbursedAmount",
                "tenureDays",
                "tenureMonths",
            ]
            const buildFinanceUpdate = (row: any, editedField: string, editedAmount: number) => {
                const type = row.loanType
                const principal = editedField === "principal" ? editedAmount : Number(row.principal || 0)
                let rate = editedField === "interestRate" ? editedAmount : Number(row.interestRate || 0)
                let days = editedField === "tenureDays" ? editedAmount : Number(row.tenureDays || 0)
                let months = editedField === "tenureMonths" ? editedAmount : Number(row.tenureMonths || 0)
                let total = editedField === "totalAmount" ? editedAmount : Number(row.totalAmount || row.principal || 0)
                let disbursed = editedField === "disbursedAmount" ? editedAmount : Number(row.disbursedAmount || row.principal || 0)
                let collect = editedField === "editableEmi"
                    ? editedAmount
                    : Number(type === "DAILY" ? row.dailyCollection : row.emiAmount) || 0
                let interest = editedField === "interestAmount"
                    ? editedAmount
                    : type === "INTEREST_ONLY"
                        ? collect
                        : Math.max(0, Number(row.totalAmount || 0) - Number(row.disbursedAmount || 0))

                if (type === "DAILY") {
                    if (editedField === "interestRate") {
                        interest = (principal * rate) / 100
                    } else if (editedField === "disbursedAmount") {
                        interest = Math.max(0, principal - disbursed)
                        rate = principal > 0 ? (interest / principal) * 100 : 0
                    } else if (editedField === "interestAmount") {
                        rate = principal > 0 ? (interest / principal) * 100 : 0
                    }
                    total = principal
                    disbursed = Math.max(0, principal - interest)
                    collect = days > 0 ? total / days : collect
                    return {
                        principal,
                        interestRate: rate,
                        interestAmount: interest,
                        totalAmount: total,
                        disbursedAmount: disbursed,
                        tenureDays: days,
                        emiAmount: collect,
                    }
                }

                if (type === "MONTHLY") {
                    if (editedField === "totalAmount") {
                        interest = Math.max(0, total - principal)
                        rate = principal > 0 && months > 0 ? (interest * 100 * 12) / (principal * months) : 0
                        collect = months > 0 ? total / months : collect
                    } else if (editedField === "interestAmount") {
                        rate = principal > 0 && months > 0 ? (interest * 100 * 12) / (principal * months) : 0
                        total = principal + interest
                        collect = months > 0 ? total / months : collect
                    } else {
                        interest = (principal * rate / 100) * (months / 12)
                        total = principal + interest
                        collect = months > 0 ? total / months : collect
                    }
                    return {
                        principal,
                        interestRate: rate,
                        interestAmount: interest,
                        totalAmount: total,
                        disbursedAmount: principal,
                        tenureMonths: months,
                        emiAmount: collect,
                    }
                }

                if (type === "INTEREST_ONLY") {
                    if (editedField === "interestAmount" || editedField === "editableEmi") {
                        interest = editedAmount
                        collect = editedAmount
                        rate = principal > 0 ? (interest * 100 * 12) / principal : 0
                    } else {
                        interest = (principal * rate / 100 / 12)
                        collect = interest
                    }
                    return {
                        principal,
                        interestRate: rate,
                        interestAmount: interest,
                        totalAmount: principal,
                        disbursedAmount: principal,
                        emiAmount: collect,
                    }
                }

                return null
            }

            if (field === "editableEmi") {
                const amount = parseNumber(val)
                if (typeof amount !== "number" || amount < 0) {
                    alert("Enter a valid To Collect amount.")
                    fetchLoans()
                    return
                }
                updateData.emiAmount = amount
            }
            else if (field === "status") updateData.status = val
            else if (field === "loanCategory") updateData.loanCategory = val === "-" ? "" : val
            else if (field === "loanType") updateData.loanType = val
            else if (field === "collectionStartDate") updateData.collectionStartDate = val === "" ? "" : Number(val)
            else if (field === "followUpDays") updateData.followUpDays = val === "" ? "" : Number(val)
            else if (field === "accountCode") updateData.accountCode = val
            else if (field === "startDate") updateData.startDate = val
            else if (field === "endDate") updateData.endDate = val
            else if (field === "remarks") updateData.remarks = val
            else if (field === "displayName" || field === "customerReference") {
                const customerId = event.data.customerId || event.data.customer?.id
                if (!customerId) {
                    alert("Customer record not found for this loan.")
                    fetchLoans()
                    return
                }
                const textValue = String(val || "").trim()
                if (field === "displayName" && !textValue) {
                    alert("Customer name cannot be empty.")
                    fetchLoans()
                    return
                }
                const customerPayload = field === "displayName"
                    ? { name: textValue }
                    : { reference: textValue || null }
                await axios.put(`${API_URL}/customers/${customerId}`, customerPayload, config)
                fetchData()
                fetchLoans()
                return
            }
            else if (financeFields.includes(field) || ["balance", "emiDueDate"].includes(field)) {
                const amount = parseNumber(val)
                if (typeof amount !== "number" || amount < 0) {
                    alert("Enter a valid positive number.")
                    fetchLoans()
                    return
                }
                const financeUpdate = financeFields.includes(field) ? buildFinanceUpdate(event.data, field, amount) : null
                if (financeUpdate) Object.assign(updateData, financeUpdate)
                else updateData[field] = amount
            }
            else return; // unmapped field

            if (Object.keys(updateData).length > 0) {
                const saveKey = `${event.data.id}:${field}:${JSON.stringify(updateData)}`
                const now = Date.now()
                if (lastGridSaveRef.current?.key === saveKey && now - lastGridSaveRef.current.at < 1500) return
                lastGridSaveRef.current = { key: saveKey, at: now }

                setLoans(prev => prev.map((loan: any) => {
                    if (loan.id !== event.data.id) return loan
                    const nextLoan = { ...loan, ...updateData }
                    if (updateData.emiAmount !== undefined && nextLoan.loanType === "DAILY") {
                        nextLoan.dailyCollection = updateData.emiAmount
                    }
                    return nextLoan
                }))
                await axios.put(`${API_URL}/loans/${event.data.id}`, updateData, config)
                fetchLoans()
                fetchCollectionMonths()
            }
        } catch (e) {
            console.error(e)
            alert("Failed to update loan")
            fetchLoans()
            fetchCollectionMonths()
        }
    }, [token, fetchData, fetchLoans])

    const onCellValueChanged = useCallback((event: CellValueChangedEvent) => {
        void saveGridEdit(event, event.newValue)
    }, [saveGridEdit])

    const onCellEditingStopped = useCallback((event: any) => {
        const field = event.colDef?.field
        if (!field) return
        void saveGridEdit(event, event.newValue ?? event.value ?? event.data?.[field])
    }, [saveGridEdit])

    const onCellClicked = useCallback((event: any) => {
        if (event.colDef.field === "sno" && event.node) {
            const target = event.event?.target as HTMLElement;
            if (target && !target.closest('.ag-checkbox') && !target.closest('input')) {
                event.node.setSelected(!event.node.isSelected());
            }
        }
    }, []);

    const onSelectionChanged = useCallback((event: any) => {
        setSelectedRows(event.api.getSelectedRows())
    }, []);

    const handleDeleteSelected = async () => {
        if (!window.confirm(`Are you sure you want to delete ${selectedRows.length} selected loan(s)?`)) return
        try {
            const config = { headers: { Authorization: `Bearer ${token}` } }
            await Promise.all(selectedRows.map((row: any) => 
                axios.delete(`${API_URL}/loans/${row.id}`, config)
            ))
            setSelectedRows([])
            if (gridApi) gridApi.deselectAll()
            fetchLoans()
        } catch (e) {
            console.error(e)
            alert("Failed to delete selected loans")
        }
    }

    const handleBatchAssign = async () => {
        if (!batchCategory && !batchType) return
        if (!window.confirm(`Are you sure you want to update ${selectedRows.length} selected loan(s)?`)) return
        try {
            setIsBatchUpdating(true)
            const config = { headers: { Authorization: `Bearer ${token}` } }
            await Promise.all(selectedRows.map((row: any) => {
                const updatePayload: any = {}
                if (batchCategory) updatePayload.loanCategory = batchCategory
                if (batchType) updatePayload.loanType = batchType
                return axios.put(`${API_URL}/loans/${row.id}`, updatePayload, config)
            }))
            setSelectedRows([])
            if (gridApi) gridApi.deselectAll()
            setBatchCategory("")
            setBatchType("")
            fetchLoans()
        } catch (e) {
            console.error(e)
            alert("Failed to update loans")
        } finally {
            setIsBatchUpdating(false)
        }
    }

    const updatePageTotals = useCallback((api: any) => {
        if (!api) return;
        let pagePrincipal = 0;
        let pageBalance = 0;

        const pageSize = api.paginationGetPageSize();
        const currentPage = api.paginationGetCurrentPage();
        const startRowIndex = currentPage * pageSize;
        const endRowIndex = startRowIndex + pageSize;

        let currentIndex = 0;
        api.forEachNodeAfterFilterAndSort((rowNode: any) => {
            if (rowNode.data && currentIndex >= startRowIndex && currentIndex < endRowIndex) {
                pagePrincipal += parseFloat(rowNode.data.principal) || 0;
                pageBalance += parseFloat(rowNode.data.balance) || 0;
            }
            currentIndex++;
        });

        setPageTotals({ principal: pagePrincipal, balance: pageBalance });
    }, []);

    const dateFilterParams = useMemo(() => ({
        comparator: (filterLocalDateAtMidnight: Date, cellValue: string) => {
            if (!cellValue) return -1;
            const cellDate = new Date(cellValue);
            cellDate.setHours(0,0,0,0);
            if (filterLocalDateAtMidnight.getTime() === cellDate.getTime()) return 0;
            if (cellDate < filterLocalDateAtMidnight) return -1;
            return 1;
        }
    }), []);



    const filteredCustomersForLoan = useMemo(() => {
        const query = customerSearch.trim().toLowerCase()
        const list = query
            ? customers.filter((customer: any) => {
                const text = [
                    customer.name,
                    customer.customerCode,
                    customer.reference,
                    customer.phone,
                    customer.agent?.username,
                ].filter(Boolean).join(" ").toLowerCase()
                return text.includes(query)
            })
            : customers

        return list.slice(0, 80)
    }, [customers, customerSearch])

    const selectedCustomerRecord = useMemo(
        () => customers.find((customer: any) => customer.id === selectedCustomer),
        [customers, selectedCustomer]
    )

    useEffect(() => {
        if (!isDialogOpen || isNewCustomer || filteredCustomersForLoan.length === 0) return
        if (!filteredCustomersForLoan.some((customer: any) => customer.id === selectedCustomer)) {
            setSelectedCustomer(filteredCustomersForLoan[0].id)
        }
    }, [isDialogOpen, isNewCustomer, filteredCustomersForLoan, selectedCustomer])

    // Junk-name guard: never show GRAND TOTAL rows imported from Excel
    const JUNK_PATTERNS = ['GRAND TOTAL', 'GRAND', 'TOTAL']
    const isJunkName = (name: string | undefined) => {
        if (!name) return false
        const u = name.trim().toUpperCase()
        return JUNK_PATTERNS.some(p => u === p || u.startsWith(p + ' ') || u.startsWith(p + '-'))
    }

    // Filter and format data (month filtering is done server-side via API)
    const displayFilteredLoans = loans.filter(l => {
        // Always remove GRAND TOTAL / junk rows
        if (isJunkName(l.customer?.name)) return false

        // Hide SUPERSEDED loans in "All Months" view — they are old records from
        // before a category transfer. When a month filter is active, they ARE shown
        // so the historically correct row (e.g. Cat III) appears for that period.
        if (!monthFilter && l.status === 'SUPERSEDED') return false

        if (typeFilter === 'LOANS') {
            if (!['I', 'II', 'III'].includes(l.loanCategory || '')) return false
        } else if (typeFilter !== 'ALL' && l.loanType !== typeFilter) {
            return false
        }

        // Helpers: formatted date strings for matching
        const dateObj  = l.startDate ? new Date(l.startDate) : null
        
        let localIsoDate = '';
        if (dateObj) {
            const yr = dateObj.getFullYear();
            const mo = String(dateObj.getMonth() + 1).padStart(2, '0');
            const da = String(dateObj.getDate()).padStart(2, '0');
            localIsoDate = `${yr}-${mo}-${da}`;
        }
        
        // Exact issue date filter relies on YYYY-MM-DD from HTML date input
        if (exactDateFilter && localIsoDate !== exactDateFilter) return false;

        return true
    })
    const statusFilteredLoans = displayFilteredLoans.filter(l => {
        return matchesStatusFilter(l, statusFilter)
    })
    const categoryButtonStats = buildCategorySummaryStats(statusFilteredLoans, {
        category: (loan: any) => loan.loanCategory,
        customerId: (loan: any) => loan.customerId || loan.customer?.id,
        status: (loan: any) => loan.status,
        amount: (loan: any) => loan.principal,
        balance: (loan: any) => loan.balance,
    })
    const baseFilteredLoans = displayFilteredLoans.filter((l: any) => {
        if (categoryFilter === 'ALL') return true
        return l.loanCategory === categoryFilter
    })

    // When a month is selected, "Closed" means the loan was actually CLOSED during that month.
    // We determine this by the last payment date, not endDate:
    //   - If endDate falls in this month → closed on schedule, count as closed this month
    //   - If endDate is BEFORE this month → loan was late, but backend included it because
    //     it has a collection payment in this month → count as closed this month
    //   - If endDate is AFTER this month end → loan was still active in this month (not closed yet)
    const isClosedInSelectedMonth = (loan: any): boolean => {
        if (loan.status !== 'CLOSED') return false
        if (!monthFilter) return true // no month filter: just use DB status
        const [yr, mn] = monthFilter.split('-').map(Number)
        const end = new Date(yr, mn, 1)
        if (!loan.endDate) return true // no endDate — backend included it via collection match
        const d = new Date(loan.endDate)
        // endDate is after this month's end: loan closes in a future month, not this one
        if (d >= end) return false
        // endDate falls in or before this month: closed in this month (on-time, early, or late payer)
        return true
    }
    const isActiveInSelectedMonth = (loan: any): boolean => !isClosedInSelectedMonth(loan)

    const statusCounts = {
        all: baseFilteredLoans.length,
        active: monthFilter
            ? baseFilteredLoans.filter(l => isActiveInSelectedMonth(l)).length
            : baseFilteredLoans.filter(l => isActiveLoanStatus(l.status)).length,
        closed: monthFilter
            ? baseFilteredLoans.filter(l => isClosedInSelectedMonth(l)).length
            : baseFilteredLoans.filter(l => l.status === 'CLOSED').length,
    }
    const showStatusFilter = initialStatusFilter === 'ALL'
    const pageTitle = statusFilter === 'ACTIVE' ? 'Active Loans' : statusFilter === 'CLOSED' ? 'Closed Loans' : 'All Loans'
    const handleStatusFilterChange = (value: LoanStatusFilter) => {
        setStatusFilter(value)
        navigate(value === 'ACTIVE' ? '/loans/active' : value === 'CLOSED' ? '/loans/closed' : '/loans')
    }
    const filteredLoans = baseFilteredLoans.filter(l => {
        // When a month is selected, use month-aware logic:
        //   CLOSED = closed DURING that month (endDate falls within month range)
        //   ACTIVE = everything else (was still active in that month)
        if (monthFilter && statusFilter === 'CLOSED') return isClosedInSelectedMonth(l);
        if (monthFilter && statusFilter === 'ACTIVE') return isActiveInSelectedMonth(l);
        return matchesStatusFilter(l, statusFilter);
    })
    // Pass month-aware status to category summary so top cards show correct Active/Closed/Customer counts
    const categorySummaryStats = buildCategorySummaryStats(filteredLoans, {
        category: loan => loan.loanCategory,
        // Count loans, not unique customers — matches Excel row count
        customerId: loan => loan.id,
        status: loan => monthFilter
            ? (isClosedInSelectedMonth(loan) ? 'CLOSED' : 'ACTIVE')
            : loan.status,
        amount: loan => loan.principal,
        balance: loan => loan.balance,
    })
    // Summary stats — balance = CLOSING balance (BALANCE AMOUNT RECEIVABLE in Excel)
    // openingBalance from API = OPENING balance (BALANCE carry-forward column in Excel)
    const grandTotalPrincipal = filteredLoans.reduce((sum, loan) => sum + (Number(loan.principal) || 0), 0);
    const grandTotalBalance = filteredLoans.reduce((sum, loan) => sum + (Number(loan.balance) || 0), 0);
    const grandTotalOpeningBalance = monthFilter
        ? filteredLoans.reduce((sum, loan) => sum + (Number((loan as any).openingBalance ?? loan.balance) || 0), 0)
        : grandTotalBalance;
    const grandTotalLoanCount = filteredLoans.length;

    const selectedMonthLabel = monthFilter
        ? new Date(Number(monthFilter.split('-')[0]), Number(monthFilter.split('-')[1]) - 1, 1)
            .toLocaleString('en-IN', { month: 'long', year: 'numeric' })
        : 'All Months';

    // Collection total from monthly stats (only meaningful when a specific month is selected)
    const selectedMonthMeta = collectionMonths.find(m => m.month === monthFilter);
    const isSearching = search.trim().length > 0;
    const collectionTotal = monthFilter
        // When month active: always show Opening Balance - Closing Balance (even when searching)
        ? (grandTotalOpeningBalance - grandTotalBalance)
        // No month: hide when searching (totals would be partial/misleading)
        : isSearching
            ? null
            : (selectedMonthMeta?.totalAmount ?? null);


    const gridData = filteredLoans.map((l, idx) => ({
        ...l,
        sno: idx + 1,
        displayName: displayCustomerName(l.customer?.name),
        customerReference: l.customer?.reference,
        editableEmi: Number(l.loanType === 'DAILY'
            ? l.dailyCollection
            : l.emiAmount) || 0,
        // Clamp to 0 — prevents negative display from data corrections or RENTAL/CHITFUND loans
        interestAmount: l.loanType === 'INTEREST_ONLY'
            ? Math.max(0, Number(l.emiAmount) || 0)
            : Math.max(0, Number(l.totalAmount) - Number(l.disbursedAmount))
    }))

    const categoryColors: Record<string, string> = useMemo(() => ({
        'I': 'bg-blue-50 text-blue-700 border-blue-200',
        'II': 'bg-emerald-50 text-emerald-700 border-emerald-200',
        'III': 'bg-amber-50 text-amber-700 border-amber-200',
        'R': 'bg-orange-50 text-orange-700 border-orange-200',
        'C': 'bg-pink-50 text-pink-700 border-pink-200',
    }), [])

    const typeColors: Record<string, string> = useMemo(() => ({
        'DAILY': 'bg-blue-50 text-blue-700 border-blue-200',
        'MONTHLY': 'bg-indigo-50 text-indigo-700 border-indigo-200',
        'RENTAL': 'bg-orange-50 text-orange-700 border-orange-200',
        'CHITFUND': 'bg-pink-50 text-pink-700 border-pink-200',
    }), [])

    const colDefs: ColDef[] = useMemo(() => [
        {
            field: "sno", headerName: "S.No", width: 75,
            checkboxSelection: true,
            headerCheckboxSelection: true,
            headerCheckboxSelectionFilteredOnly: true,
            pinned: 'left',
            filter: false, sortable: true, editable: false,
            valueGetter: (p: any) => p.node?.rowIndex != null ? p.node.rowIndex + 1 : '',
            cellRenderer: (p: any) => {
                if (p.data?.sno === '') return ''; // total row safety
                const num = p.node?.rowIndex != null ? p.node.rowIndex + 1 : '';
                return <span style={{ color: '#94a3b8', fontSize: '11px', fontWeight: 600, marginLeft: '2px' }}>{num}</span>;
            },
            cellStyle: { borderRight: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '2px' }
        },
        {
            field: "accountCode", headerName: "AID", width: 110,
            filter: 'agTextColumnFilter',
            cellStyle: { fontWeight: 'bold', color: '#6366f1', borderRight: '1px solid #e2e8f0' },
            editable: true,
        },
        {
            field: "displayName", headerName: "Customer", width: 220, minWidth: 150,
            filter: 'agTextColumnFilter', editable: true,
            valueFormatter: (p: any) => displayCustomerName(p.value),
            cellStyle: { fontWeight: '600', color: '#1e293b', borderRight: '1px solid #e2e8f0' },
        },
        {
            field: "customerReference", headerName: "Description", width: 200, minWidth: 150,
            filter: 'agTextColumnFilter', editable: true,
            cellStyle: { color: '#64748b', borderRight: '1px solid #e2e8f0' },
        },
        {
            field: "loanType",
            headerName: "Type",
            width: 140,
            filter: SelectFilter,
            editable: true,
            cellEditor: 'agSelectCellEditor',
            cellEditorParams: { values: ['DAILY', 'MONTHLY', 'INTEREST_ONLY', 'RENTAL', 'CHITFUND'] },
            filterParams: { values: ['DAILY', 'MONTHLY', 'INTEREST_ONLY', 'RENTAL', 'CHITFUND'] },
            cellStyle: { borderRight: '1px solid #e2e8f0' },
            cellRenderer: (p: any) => (
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${typeColors[p.value] || 'bg-gray-100'}`}>
                    {p.value}
                </span>
            ),
        },
        {
            field: "loanCategory",
            headerName: "Cat.",
            width: 80,
            editable: true,
            filter: SelectFilter,
            filterParams: { values: ['-', 'I', 'II', 'III', 'R', 'C'] },
            cellEditor: 'agSelectCellEditor',
            cellEditorParams: { values: ['-', 'I', 'II', 'III', 'R', 'C'] },
            cellStyle: { textAlign: 'center', borderRight: '1px solid #e2e8f0' },
            cellRenderer: (p: any) => (
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${categoryColors[p.value] || 'bg-gray-100'}`}>
                    {p.value || '-'}
                </span>
            ),
        },
        {
            field: "startDate",
            headerName: "Issue Date",
            width: 120,
            editable: true,
            filter: 'agDateColumnFilter',
            filterParams: dateFilterParams,
            cellStyle: { borderRight: '1px solid #e2e8f0' },
            valueFormatter: (p: any) => p.value ? new Date(p.value).toLocaleDateString('en-IN') : '-',
        },
        {
            field: "endDate",
            headerName: "Closing Date",
            width: 120,
            editable: true,
            filter: 'agDateColumnFilter',
            filterParams: dateFilterParams,
            cellStyle: { borderRight: '1px solid #e2e8f0' },
            valueFormatter: (p: any) => p.value ? new Date(p.value).toLocaleDateString('en-IN') : '-',
        },
        
        
        {
            field: "principal",
            headerName: "Principal",
            width: 120,
            editable: (p: any) => !p.node?.rowPinned,
            filter: AmountFilter,
            type: 'numericColumn',
            cellEditor: 'agNumberCellEditor',
            singleClickEdit: true,
            valueParser: (p: any) => {
                const parsed = Number(String(p.newValue ?? '').replace(/[^\d.-]/g, ""))
                return Number.isFinite(parsed) ? parsed : p.oldValue
            },
            cellStyle: { fontWeight: 600, borderRight: '1px solid #e2e8f0', backgroundColor: '#f0fdf4' },
            valueFormatter: (p: any) => `₹${Number(p.value).toFixed(2)}`,
        },
        {
            field: "interestRate",
            headerName: "Rate %",
            width: 95,
            editable: true,
            filter: 'agNumberColumnFilter',
            type: 'numericColumn',
            cellEditor: 'agNumberCellEditor',
            cellStyle: { color: '#7c3aed', fontWeight: 700, borderRight: '1px solid #e2e8f0' },
            valueFormatter: (p: any) => `${Number(p.value || 0).toFixed(2)}%`,
        },
        {
            field: "interestAmount",
            headerName: "Interest ₹",
            width: 110,
            editable: true,
            filter: 'agNumberColumnFilter',
            type: 'numericColumn',
            cellEditor: 'agNumberCellEditor',
            cellStyle: { color: '#c2410c', borderRight: '1px solid #e2e8f0' },
            valueFormatter: (p: any) => `₹${Number(p.value).toFixed(2)}`,
        },

        {
            field: "tenureDays",
            headerName: "Days",
            width: 85,
            editable: true,
            filter: 'agNumberColumnFilter',
            type: 'numericColumn',
            cellEditor: 'agNumberCellEditor',
            cellStyle: { borderRight: '1px solid #e2e8f0' },
        },

        {
            field: "editableEmi",
            headerName: "To Collect (₹)",
            width: 130,
            editable: true,
            filter: 'agNumberColumnFilter',
            type: 'numericColumn',
            cellEditor: 'agNumberCellEditor',
            valueFormatter: (p: any) => `₹${Number(p.value).toFixed(2)}`,
            valueParser: (p: any) => {
                const parsed = Number(String(p.newValue ?? '').replace(/[^\d.-]/g, ""))
                return Number.isFinite(parsed) ? parsed : p.oldValue
            },
            cellStyle: { backgroundColor: '#fdf8f6', fontWeight: 'bold', color: '#b45309', borderRight: '1px solid #e2e8f0' },
        },
        {
            field: "balance",
            headerName: "Balance",
            width: 120,
            editable: true,
            filter: AmountFilter,
            type: 'numericColumn',
            cellStyle: { fontWeight: 600, color: '#0369a1', borderRight: '1px solid #e2e8f0' },
            valueFormatter: (p: any) => `₹${Number(p.value).toFixed(2)}`,
        },
        {
            field: "status",
            headerName: "Status",
            width: 115,
            editable: true,
            filter: SelectFilter,
            filterParams: { values: ['Active & Overdue', 'ACTIVE', 'CLOSED', 'INACTIVE', 'OVERDUE', 'SUPERSEDED'] },
            cellEditor: 'agSelectCellEditor',
            cellEditorParams: { values: ['ACTIVE', 'CLOSED', 'INACTIVE', 'OVERDUE', 'SUPERSEDED'] },
            cellRenderer: (p: any) => {
                const colors: any = {
                    'ACTIVE':   'bg-green-100 text-green-700 border-green-200',
                    'CLOSED':   'bg-slate-100 text-slate-700 border-slate-200',
                    'INACTIVE': 'bg-amber-100 text-amber-700 border-amber-200',
                    'OVERDUE':  'bg-red-100 text-red-700 border-red-200',
                    'SUPERSEDED':'bg-purple-100 text-purple-700 border-purple-200',
                }
                return (
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${colors[p.value] || 'bg-gray-100'}`}>
                        {p.value}
                    </span>
                )
            },
            cellStyle: { borderRight: '1px solid #e2e8f0' }
        },
        {
            field: "remarks",
            headerName: "Remarks",
            width: 200,
            editable: true,
            filter: 'agTextColumnFilter',
            cellStyle: { color: '#6b7280', fontStyle: 'italic', borderRight: '1px solid #e2e8f0' },
        }
    ] as ColDef[], [categoryColors, typeColors, dateFilterParams])

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">{pageTitle}</h2>
                    <p className="text-muted-foreground">Manage loans, rentals, and chit funds.</p>
                </div>
                <div className="flex items-center gap-3">
                    {selectedRows.length > 0 && (
                        <Button variant="destructive" onClick={handleDeleteSelected}>
                            <Trash2 className="mr-2 h-4 w-4" /> Delete ({selectedRows.length})
                        </Button>
                    )}
                    <Dialog open={isDialogOpen} onOpenChange={(open) => { 
                        setIsDialogOpen(open); 
                        if (!open) {
                            resetForm(); 
                        } else {
                            fetchData(); // Fetch fresh customers exactly when opening
                        }
                    }}>
                        <DialogTrigger asChild>
                            <Button className="h-11 rounded-xl bg-indigo-600 px-5 font-bold shadow-lg shadow-indigo-200 hover:bg-indigo-700">
                                <Plus className="mr-2 h-4 w-4" /> Create New Customer
                            </Button>
                        </DialogTrigger>
                        <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
                            <DialogHeader>
                                <DialogTitle>Create Loan Entry</DialogTitle>
                                <DialogDescription>Choose a customer, tune the interest, and review the collection amount before saving.</DialogDescription>
                            </DialogHeader>
                            <form onSubmit={handleCreate} className="space-y-5 py-4">
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Product Type</Label>
                                        <select
                                            className="flex h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 transition-colors"
                                            value={loanType}
                                            onChange={e => {
                                                setLoanType(e.target.value as any);
                                                setIsOverrideActive(false);
                                                setInterestInputMode("PERCENT");
                                            }}
                                        >
                                            <option value="DAILY">Daily</option>
                                            <option value="MONTHLY">Monthly</option>
                                            <option value="INTEREST_ONLY">Interest Only</option>
                                            <option value="RENTAL">Rental</option>
                                            <option value="CHITFUND">Chit Fund</option>
                                        </select>
                                    </div>
                                    {loanType !== 'RENTAL' && loanType !== 'CHITFUND' && (
                                        <div className="space-y-2">
                                            <Label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Category</Label>
                                            <select
                                                className="flex h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 transition-colors"
                                                value={loanCategory}
                                                onChange={e => setLoanCategory(e.target.value)}
                                            >
                                                <option value="I">I (Standard)</option>
                                                <option value="II">II (Large)</option>
                                                <option value="III">III (Premium)</option>
                                            </select>
                                        </div>
                                    )}
                                </div>

                                <div className="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/50 p-4 shadow-sm">
                                    <div className="flex items-center justify-between">
                                        <Label className="text-xs font-bold text-indigo-800 uppercase tracking-wider">Customer Details</Label>
                                        <Button
                                            type="button"
                                            variant={isNewCustomer ? "outline" : "default"}
                                            size="sm"
                                            className={isNewCustomer ? "h-8 border-indigo-200 text-indigo-700" : "h-8 bg-indigo-600 text-white hover:bg-indigo-700"}
                                            onClick={() => {
                                                setIsNewCustomer(!isNewCustomer)
                                                setCustomerDropdownOpen(false)
                                            }}
                                        >
                                            {isNewCustomer ? (
                                                <>
                                                    <ChevronsUpDown className="mr-2 h-3.5 w-3.5" /> Select Existing
                                                </>
                                            ) : (
                                                <>
                                                    <UserPlus className="mr-2 h-3.5 w-3.5" /> Create New Customer
                                                </>
                                            )}
                                        </Button>
                                    </div>
                                    
                                    {isNewCustomer ? (
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-1">
                                                <Label className="text-xs font-semibold text-slate-600">Full Name *</Label>
                                                <Input className="bg-white border-slate-200" value={newCustomerName} onChange={e => setNewCustomerName(e.target.value)} placeholder="e.g. Kumar Vel" required={isNewCustomer} />
                                            </div>
                                            <div className="space-y-1">
                                                <Label className="text-xs font-semibold text-slate-600">Phone Number</Label>
                                                <Input className="bg-white border-slate-200" value={newCustomerPhone} onChange={e => setNewCustomerPhone(e.target.value)} placeholder="9876543210" />
                                            </div>
                                        </div>
                                    ) : (
                                        <div ref={customerPickerRef} className="space-y-3">
                                            <div className="relative">
                                                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                                <Input
                                                    className="pl-9 pr-10 bg-white border-slate-200"
                                                    value={customerSearch}
                                                    onFocus={() => setCustomerDropdownOpen(true)}
                                                    onChange={e => {
                                                        setCustomerSearch(e.target.value)
                                                        setCustomerDropdownOpen(true)
                                                    }}
                                                    placeholder="Search existing customer by name, CID, phone..."
                                                />
                                                <ChevronsUpDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                                {customerDropdownOpen && (
                                                    <div className="absolute z-50 mt-2 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
                                                        {filteredCustomersForLoan.length ? filteredCustomersForLoan.map((c: any) => (
                                                            <button
                                                                key={c.id}
                                                                type="button"
                                                                className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-indigo-50 ${selectedCustomer === c.id ? 'bg-indigo-50 text-indigo-800' : 'text-slate-700'}`}
                                                                onMouseDown={(event) => {
                                                                    event.preventDefault()
                                                                    setSelectedCustomer(c.id)
                                                                    setCustomerSearch(`${displayCustomerName(c.name)}${c.customerCode ? ` (${c.customerCode})` : ''}`)
                                                                    setCustomerDropdownOpen(false)
                                                                }}
                                                            >
                                                                <span className="min-w-0">
                                                                    <span className="block truncate font-semibold">{displayCustomerName(c.name)}</span>
                                                                    <span className="block truncate text-xs text-slate-500">{c.customerCode || 'No CID'}{c.phone ? ` - ${c.phone}` : ''}</span>
                                                                </span>
                                                                {c.agent?.username && <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">{c.agent.username}</span>}
                                                            </button>
                                                        )) : (
                                                            <div className="px-3 py-6 text-center text-sm text-slate-500">No matching customer</div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                            <input className="sr-only" value={selectedCustomer} onChange={() => {}} required={!isNewCustomer} />
                                            {selectedCustomerRecord && (
                                                <div className="rounded-xl border border-indigo-100 bg-white px-4 py-3 shadow-sm">
                                                    <div className="text-sm font-bold text-slate-900">{displayCustomerName(selectedCustomerRecord.name)}</div>
                                                    <div className="mt-1 text-xs font-medium text-slate-500">
                                                        {selectedCustomerRecord.customerCode || 'No CID'}{selectedCustomerRecord.phone ? ` - ${selectedCustomerRecord.phone}` : ''}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {loanType !== 'RENTAL' && loanType !== 'CHITFUND' && (
                                    <>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div className="space-y-2">
                                                <Label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Principal Amount (₹)</Label>
                                                <Input type="number" value={amount} onChange={e => handlePrincipalChange(e.target.value)} placeholder="10000" className="text-lg font-bold text-slate-800" required />
                                            </div>
                                            <div className="space-y-2">
                                                <Label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Start Date</Label>
                                                <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} required />
                                            </div>
                                        </div>

                                        <div className="flex w-full max-w-sm rounded-xl border border-slate-200 bg-slate-100 p-1">
                                            <button type="button" className={`h-10 flex-1 rounded-lg text-sm font-bold transition-colors ${interestInputMode === 'PERCENT' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`} onClick={() => handleInterestInputModeChange('PERCENT')}>
                                                Interest %
                                            </button>
                                            <button type="button" className={`h-10 flex-1 rounded-lg text-sm font-bold transition-colors ${interestInputMode === 'RUPEES' ? 'bg-white text-orange-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`} onClick={() => handleInterestInputModeChange('RUPEES')}>
                                                Interest Rupees
                                            </button>
                                        </div>

                                        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                                            <div className={`space-y-2 ${interestInputMode === 'RUPEES' ? 'hidden' : ''}`}>
                                                <Label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Interest Rate (%)</Label>
                                                <div className="flex items-center gap-2">
                                                    <Input type="number" step="0.01" value={interestRate} onChange={e => handleInterestRateChange(e.target.value)} placeholder="10" className="w-20 font-bold" required />
                                                    <span className="text-sm font-bold text-orange-700">
                                                        = ₹{interestAmountRupees.toFixed(2)} {loanType === 'INTEREST_ONLY' ? '/mo' : 'tot'}
                                                    </span>
                                                </div>
                                            </div>
                                            <div className={`space-y-2 ${interestInputMode === 'PERCENT' ? 'hidden' : ''}`}>
                                                <Label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Interest Rupees</Label>
                                                <Input
                                                    type="number"
                                                    step="0.01"
                                                    value={interestAmount}
                                                    onChange={e => handleInterestAmountChange(e.target.value)}
                                                    placeholder="0.00"
                                                    className="font-bold text-orange-700"
                                                />
                                                <div className="text-sm font-bold text-indigo-700">
                                                    = {Number(interestRate || 0).toFixed(2)}%
                                                </div>
                                            </div>
                                            {loanType !== 'INTEREST_ONLY' && (
                                                <div className="space-y-2">
                                                    <Label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Tenure</Label>
                                                    <div className="flex gap-2">
                                                        <Input type="number" value={tenureValue} onChange={e => handleTenureValueChange(e.target.value)} placeholder="100" className="flex-1 font-bold" required />
                                                        <select
                                                            className="rounded-md border border-slate-300 bg-slate-50 px-2 py-2 text-xs font-semibold shadow-sm focus:border-indigo-500"
                                                            value={tenureUnit}
                                                            onChange={e => handleTenureUnitChange(e.target.value as any)}
                                                        >
                                                            <option value="DAYS">Days</option>
                                                            <option value="MONTHS">Months</option>
                                                            <option value="YEARS">Years</option>
                                                        </select>
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-4">
                                            <div className="flex items-center justify-between mb-2 border-b border-emerald-100 pb-2">
                                                <Label className="text-xs font-bold text-emerald-800 uppercase tracking-wider">Collection Details</Label>
                                                {isOverrideActive && (
                                                    <Button type="button" variant="ghost" size="sm" className="h-6 text-[10px] text-emerald-600 hover:text-emerald-800 p-0" onClick={() => setIsOverrideActive(false)}>
                                                        Reset to Auto-Calc
                                                    </Button>
                                                )}
                                            </div>
                                            
                                            <div className="grid grid-cols-2 gap-4">
                                                <div className="space-y-2">
                                                    <Label className="text-xs font-semibold text-emerald-700">Total Collect (₹)</Label>
                                                    <Input 
                                                        type="number" 
                                                        value={overrideTotal} 
                                                        onChange={e => handleOverrideTotal(e.target.value)} 
                                                        className="font-bold text-emerald-900 border-emerald-300 focus-visible:ring-emerald-500" 
                                                        required 
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className="text-xs font-semibold text-emerald-700">{loanType === 'DAILY' ? 'Daily Col. (₹)' : 'Monthly EMI (₹)'}</Label>
                                                    <Input 
                                                        type="number" 
                                                        value={overrideEmi} 
                                                        onChange={e => handleOverrideEmi(e.target.value)} 
                                                        className="font-bold text-emerald-900 border-emerald-300 focus-visible:ring-emerald-500" 
                                                        required 
                                                    />
                                                </div>
                                            </div>
                                            
                                            {loanType !== 'DAILY' && (
                                                <div className="flex items-center gap-4 pt-2">
                                                    <div className="flex items-center gap-2">
                                                        <Label className="text-[11px] font-semibold text-emerald-700 whitespace-nowrap">EMI Due Date:</Label>
                                                        <Input type="number" min="1" max="28" value={emiDueDate} onChange={e => setEmiDueDate(e.target.value)} className="h-8 text-xs px-2 w-16 border-emerald-200" placeholder="1" required />
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </>
                                )}

                                {/* RENTAL FIELDS */}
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
                                    </>
                                )}

                                {/* CHIT FUND FIELDS */}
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
                                    </>
                                )}

                                <DialogFooter className="pt-4 border-t border-slate-100">
                                    <Button type="submit" disabled={creating} className="w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-8 shadow-md transition-all">
                                        {creating
                                            ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            : isNewCustomer
                                                ? 'Create Customer & Save'
                                                : loanType === 'RENTAL' ? 'Add Rental' : loanType === 'CHITFUND' ? 'Add Chit Fund' : 'Disburse Loan'
                                        }
                                    </Button>
                                </DialogFooter>
                            </form>
                    </DialogContent>
                </Dialog>
                </div>
            </div>

            <style>{`
                .ag-theme-quartz {
                    --ag-header-background-color: #f1f5f9;
                    --ag-header-foreground-color: #334155;
                    --ag-row-border-color: #e2e8f0;
                    --ag-border-color: #cbd5e1;
                    --ag-font-size: 13px;
                    --ag-font-family: 'Inter', sans-serif;
                    --ag-header-column-separator-display: block;
                    --ag-header-column-separator-color: #cbd5e1;
                    --ag-row-hover-color: #f8fafc;
                    --ag-selected-row-background-color: #eef2ff;
                    border-radius: 8px;
                    overflow: hidden;
                    border: 1px solid #cbd5e1;
                    box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.05);
                }
                .ag-theme-quartz .ag-header {
                    border-bottom: 2px solid #cbd5e1 !important;
                    font-weight: 600;
                }
                .ag-theme-quartz .ag-cell {
                    border-right: 1px solid #e2e8f0;
                    border-bottom: 1px solid #e2e8f0;
                }
                .ag-theme-quartz .ag-header-cell {
                    border-right: 1px solid #cbd5e1;
                }
                .ag-theme-quartz .ag-selection-checkbox {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    height: 100%;
                }
            `}</style>

            <CategorySummary
                value={categoryFilter}
                onChange={setCategoryFilter}
                stats={categorySummaryStats}
                countStats={categoryButtonStats}
                title={`${pageTitle} Category Filter`}
            />

            <Card>
                <CardHeader className="pb-3">
                    {/* Toolbar Row */}
                    <div className="flex items-center justify-between flex-wrap gap-3">
                        <div className="flex items-center gap-4">
                            <CardTitle>{pageTitle}</CardTitle>
                            <Tabs value={typeFilter} onValueChange={(v) => setTypeFilter(v as any)}>
                                <TabsList>
                                    <TabsTrigger value="ALL">All</TabsTrigger>
                                    <TabsTrigger value="LOANS">Loans</TabsTrigger>
                                    <TabsTrigger value="RENTAL">Rental</TabsTrigger>
                                    <TabsTrigger value="CHITFUND">Chit Fund</TabsTrigger>
                                </TabsList>
                            </Tabs>
                        </div>
                        <div className="flex items-center bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden h-10">
                            {/* Date Filter */}
                            <div className="flex items-center px-4 border-r border-slate-200 h-full bg-slate-50 relative group">
                                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-2">Locate Date</span>
                                <input 
                                    type="date" 
                                    className="border-none bg-transparent text-sm font-medium outline-none text-indigo-700 cursor-pointer w-[120px]"
                                    value={exactDateFilter}
                                    onChange={e => setExactDateFilter(e.target.value)}
                                    title="Specific Issue Date"
                                />
                            </div>
                            {/* Month Filter Dropdown — based on actual collection months */}
                            <div className="flex items-center px-2 border-r border-slate-200 h-full hover:bg-slate-50 transition-colors">
                                <select
                                    className="border-none bg-transparent text-sm font-semibold outline-none text-slate-700 cursor-pointer w-44 px-2"
                                    value={monthFilter}
                                    onChange={e => setMonthFilter(e.target.value)}
                                >
                                    <option value="">All Months History</option>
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
                            </div>
                            {/* Search */}
                            <div className="flex items-center px-4 h-full bg-white flex-1 min-w-[250px]">
                                <Search className="h-4 w-4 text-slate-400 mr-2" />
                                <input 
                                    type="text"
                                    placeholder="Search name, IDs..." 
                                    className="border-none bg-transparent text-sm w-full outline-none text-slate-800 placeholder:text-slate-400" 
                                    value={search} 
                                    onChange={e => setSearch(e.target.value)} 
                                />
                            </div>
                        </div>
                    </div>

                    {showStatusFilter && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/80 px-3 py-2 shadow-sm">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="px-2 text-[11px] font-bold uppercase tracking-widest text-slate-500">Status</span>
                                {[
                                    { value: 'ALL' as LoanStatusFilter, label: 'All', count: statusCounts.all },
                                    { value: 'ACTIVE' as LoanStatusFilter, label: 'Active & Overdue', count: statusCounts.active },
                                    { value: 'CLOSED' as LoanStatusFilter, label: 'Closed', count: statusCounts.closed },
                                ].map(option => {
                                    const isSelected = statusFilter === option.value
                                    const selectedClass = option.value === 'ACTIVE'
                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-700 shadow-sm'
                                        : option.value === 'CLOSED'
                                            ? 'border-slate-300 bg-slate-100 text-slate-700 shadow-sm'
                                            : 'border-indigo-300 bg-indigo-50 text-indigo-700 shadow-sm'
                                    return (
                                        <button
                                            key={option.value}
                                            type="button"
                                            onClick={() => handleStatusFilterChange(option.value)}
                                            className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-semibold transition-colors ${
                                                isSelected
                                                    ? selectedClass
                                                    : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-200 hover:bg-indigo-50/70 hover:text-indigo-700'
                                            }`}
                                        >
                                            <span>{option.label}</span>
                                            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                                                isSelected ? 'bg-white/80 text-current' : 'bg-slate-100 text-slate-500'
                                            }`}>
                                                {option.count}
                                            </span>
                                        </button>
                                    )
                                })}
                            </div>
                            <div className="text-sm font-medium text-slate-500">
                                Showing <span className="font-bold text-slate-900">{grandTotalLoanCount}</span> of <span className="font-bold text-slate-900">{statusCounts.all}</span> loans
                            </div>
                        </div>
                    )}

                    {/* Selection Banner */}
                    {selectedRows.length > 0 && (
                        <div className="mt-3 flex items-center gap-4 rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-blue-50 px-5 py-3 shadow-sm animate-in fade-in zoom-in-95 duration-200">
                            <div className="flex items-center gap-3 border-r border-indigo-200 pr-5">
                                <span className="text-sm font-bold text-indigo-800">{selectedRows.length} Selected</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <select 
                                    className="h-9 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                                    value={batchType}
                                    onChange={e => setBatchType(e.target.value as any)}
                                >
                                    <option value="">Assign Type...</option>
                                    <option value="DAILY">Daily</option>
                                    <option value="MONTHLY">Monthly</option>
                                    <option value="RENTAL">Rental</option>
                                    <option value="CHITFUND">Chit Fund</option>
                                    <option value="INTEREST_ONLY">Interest Only</option>
                                </select>
                                <select 
                                    className="h-9 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                                    value={batchCategory}
                                    onChange={e => setBatchCategory(e.target.value)}
                                >
                                    <option value="">Assign Category...</option>
                                    <option value="I">Cat. I</option>
                                    <option value="II">Cat. II</option>
                                    <option value="III">Cat. III</option>
                                </select>
                                <Button 
                                    variant="outline" 
                                    size="sm"
                                    className="h-9 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 hover:text-indigo-800 border-indigo-200"
                                    onClick={handleBatchAssign}
                                    disabled={isBatchUpdating || (!batchCategory && !batchType)}
                                >
                                    {isBatchUpdating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                    Apply
                                </Button>
                                <div className="w-px h-6 bg-slate-200 mx-1"></div>
                                <Button variant="destructive" size="sm" className="h-9" onClick={handleDeleteSelected}>
                                    <Trash2 className="mr-2 h-4 w-4" /> Delete ({selectedRows.length})
                                </Button>
                            </div>
                        </div>
                    )}

                    {/* Grand Total Summary Bar */}
                    <div className="mt-3 flex flex-wrap items-center gap-4 rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-violet-50 px-5 py-3">
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-widest text-indigo-400">Period</span>
                            <span className="text-sm font-bold text-indigo-800">{selectedMonthLabel}</span>
                        </div>
                        <div className="h-5 w-px bg-indigo-200" />
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-widest text-indigo-400">Showing</span>
                            <span className="text-sm font-bold text-indigo-800">{grandTotalLoanCount}</span>
                        </div>
                        <div className="h-5 w-px bg-indigo-200" />
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-widest text-emerald-500">Active</span>
                            <span className="text-sm font-bold text-emerald-700">{statusCounts.active}</span>
                        </div>
                        <div className="h-5 w-px bg-indigo-200" />
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Closed</span>
                            <span className="text-sm font-bold text-slate-700">{statusCounts.closed}</span>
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
                        <div className="h-5 w-px bg-indigo-200" />
                        {monthFilter && (
                            <>
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-semibold uppercase tracking-widest text-sky-500">Opening Balance</span>
                                    <span className="text-base font-extrabold text-sky-700">
                                        ₹{grandTotalOpeningBalance.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                    </span>
                                </div>
                                <div className="h-5 w-px bg-indigo-200" />
                            </>
                        )}
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-widest text-blue-500">{monthFilter ? 'Bal. Amt Receivable' : 'Total Balance'}</span>
                            <span className="text-base font-extrabold text-blue-700">
                                ₹{grandTotalBalance.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </span>
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="ag-theme-quartz" style={{ height: 600, width: '100%' }}>
                        <AgGridReact
                            rowData={gridData}
                            columnDefs={colDefs}
                            quickFilterText={search}
                            pagination={true}
                            paginationPageSize={100}
                            paginationPageSizeSelector={[100, 200, 500]}
                            rowSelection="multiple"
                            suppressRowClickSelection={true}
                            onSelectionChanged={onSelectionChanged}
                            onCellClicked={onCellClicked}
                            onCellValueChanged={onCellValueChanged}
                            onCellEditingStopped={onCellEditingStopped}
                            onPaginationChanged={(p) => updatePageTotals(p.api)}
                            onFilterChanged={(p) => updatePageTotals(p.api)}
                            onRowDataUpdated={(p) => updatePageTotals(p.api)}
                            onGridReady={(p) => {
                                setGridApi(p.api);
                                updatePageTotals(p.api);
                                fitGridColumns(p.api);
                            }}
                            onFirstDataRendered={(p) => fitGridColumns(p.api)}
                            onGridSizeChanged={(p) => fitGridColumns(p.api)}
                            stopEditingWhenCellsLoseFocus={true}
                            getRowId={(params) => params.data.id || 'total-row'}
                            pinnedBottomRowData={[
                                {
                                    id: 'total-row',
                                    sno: '',
                                    displayName: 'TOTAL',
                                    principal: pageTotals.principal,
                                    balance: pageTotals.balance,
                                }
                            ]}
                            defaultColDef={useMemo(() => ({
                                filter: 'agTextColumnFilter',
                                floatingFilter: false,
                                sortable: true,
                                resizable: true,
                                minWidth: 80,
                                cellStyle: { borderRight: '1px solid #e2e8f0' }
                            }), [])}
                            rowHeight={32}
                            headerHeight={40}
                        />
                    </div>
                </CardContent>
            </Card>
        </div>
    )
}


