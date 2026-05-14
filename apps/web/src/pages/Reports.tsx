import { useState, useEffect, useCallback, useMemo } from "react"
import { useOutletContext } from "react-router-dom"
import axios from "axios"
import { Button } from "@/components/ui/button"
import { AgGridReact } from 'ag-grid-react'
import { ModuleRegistry, AllCommunityModule, ClientSideRowModelModule, CsvExportModule } from 'ag-grid-community'
import type { CellValueChangedEvent, ColDef } from 'ag-grid-community'
import { Loader2, PanelLeft, FileText, FileSpreadsheet, X } from "lucide-react"
import "ag-grid-community/styles/ag-grid.css"
import "ag-grid-community/styles/ag-theme-quartz.css"
import { API_URL } from "@/lib/config"
import { SelectFilter } from "@/components/grid/SelectFilter"
import { AmountFilter } from "@/components/grid/AmountFilter"
import { fitGridColumns } from "@/components/grid/fitGridColumns"
import { CategorySummary } from "@/components/CategorySummary"
import { CATEGORY_FILTERS, buildCategorySummaryStats, type CategoryFilter } from "@/lib/categorySummary"
import { displayCustomerName } from "@/lib/displayCustomerName"
import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
import * as XLSX from "xlsx"

ModuleRegistry.registerModules([AllCommunityModule, ClientSideRowModelModule, CsvExportModule])

const fmt = (v: any) => `₹${Number(v || 0).toLocaleString('en-IN')}`
const fmtExport = (v: any) => `${Number(v || 0).toLocaleString('en-IN')}`
const fmtDate = (v: any) => v ? new Date(v).toLocaleDateString('en-IN') : '-'
const fmtMonth = (key: string) => {
    const [year, month] = key.split('-').map(Number)
    return new Date(year, month - 1, 1).toLocaleString('en-IN', { month: 'short', year: 'numeric' })
}

const displayReportCustomerName = (name: unknown) => {
    return displayCustomerName(name).replace(/(?:\s*-\s*(?:I|II|III|IV|V|VI))+$/i, "").trim()
}


export default function Reports() {
    const { isSidebarOpen, setIsSidebarOpen } = useOutletContext<any>()
    const [loading, setLoading] = useState(false)
    const [gridApi, setGridApi] = useState<any>(null)
    const [data, setData] = useState<any[]>([])
    const [rawLoans, setRawLoans] = useState<any[]>([])
    const [rawCollections, setRawCollections] = useState<any[]>([])
    const [agents, setAgents] = useState<any[]>([])
    const [categories, setCategories] = useState<string[]>([])
    const [collectionMonths, setCollectionMonths] = useState<any[]>([])
    const [reportTotals, setReportTotals] = useState({
        count: 0,
        active: 0,
        closed: 0,
        principal: 0,
        openingBalance: 0,
        collected: 0,
        balance: 0,
    })

    // Filters
    const [startDate, setStartDate] = useState("")
    const [endDate, setEndDate] = useState("")
    const [reportMonthFilter, setReportMonthFilter] = useState("")
    const [search, setSearch] = useState("")
    const [statusFilter, setStatusFilter] = useState("ALL")
    const [agentFilter, setAgentFilter] = useState("ALL")
    const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("ALL")

    // Selection
    const [selectedRows, setSelectedRows] = useState<any[]>([])

    // Sort
    const [sortOrder, setSortOrder] = useState<'default' | 'az'>('default')

    // Ledger Drawer
    const [ledgerLoan, setLedgerLoan] = useState<any>(null)
    const [selectedLedgerRows, setSelectedLedgerRows] = useState<string[]>([])
    const [ledgerMonthFilter, setLedgerMonthFilter] = useState("ALL")
    const [ledgerFromDate, setLedgerFromDate] = useState("")
    const [ledgerToDate, setLedgerToDate] = useState("")

    const token = localStorage.getItem("token")

    useEffect(() => {
        const loadInitialData = async () => {
            try {
                setLoading(true)
                const config = { headers: { Authorization: `Bearer ${token}` } }
                
                const [loansRes, usersRes, collsRes, monthsRes] = await Promise.all([
                    axios.get(`${API_URL}/loans?limit=2000`, config),
                    axios.get(`${API_URL}/auth/users`, config),
                    axios.get(`${API_URL}/collections?limit=100000`, config),
                    axios.get(`${API_URL}/collections/months`, config).catch(() => ({ data: [] }))
                ])

                const loans = loansRes.data.data || loansRes.data || []
                const colls = collsRes.data.data || collsRes.data || []
                const users = (usersRes.data || []).filter((u: any) => u.role === 'AGENT')
                
                setRawLoans(loans)
                setRawCollections(colls)
                setAgents(users)
                setCategories(['I', 'II', 'III'])
                setCollectionMonths(monthsRes.data || [])
            } catch (e) {
                console.error(e)
            } finally {
                setLoading(false)
            }
        }
        loadInitialData()
    }, [])

    useEffect(() => {
        if (!rawLoans.length) return

        // ── Determine effective date range ────────────────────────────────────
        let effectiveStartT = startDate ? new Date(startDate).setHours(0,0,0,0) : 0
        let effectiveEndT   = endDate   ? new Date(endDate).setHours(23,59,59,999) : Number.MAX_SAFE_INTEGER

        if (reportMonthFilter) {
            const [yr, mn] = reportMonthFilter.split('-').map(Number)
            const monthStart = new Date(yr, mn - 1, 1).setHours(0,0,0,0)
            const monthEnd   = new Date(yr, mn, 0).setHours(23,59,59,999)
            effectiveStartT  = monthStart
            effectiveEndT    = monthEnd
        }

        const startT = effectiveStartT
        const endT   = effectiveEndT

        // ── Build per-loan collection stats ──────────────────────────────────
        const loanStats: Record<string, any> = {}

        rawCollections.forEach((c: any) => {
            const cTime = new Date(c.collectedAt).getTime()
            if (!loanStats[c.loanId]) {
                loanStats[c.loanId] = {
                    beforeStart: 0,
                    rangeMorning: 0,
                    rangeEvening: 0,
                    rangeTotal: 0,
                    afterEnd: 0,
                    totalCollected: 0,
                    collections: []
                }
            }
            const amt = Number(c.amount)
            loanStats[c.loanId].totalCollected += amt
            loanStats[c.loanId].collections.push({ time: cTime, amount: amt })
            if (cTime < startT) {
                loanStats[c.loanId].beforeStart += amt
            }
            if (cTime >= startT && cTime <= endT) {
                loanStats[c.loanId].rangeTotal += amt
                if (c.cycle === 'MORNING' || !c.cycle) loanStats[c.loanId].rangeMorning += amt
                else if (c.cycle === 'EVENING') loanStats[c.loanId].rangeEvening += amt
            }
            if (cTime > endT) {
                loanStats[c.loanId].afterEnd += amt
            }
        })

        // ── Determine which loans to show ─────────────────────────────────────
        // Month filter → show ALL loans that had any activity (or were issued) in that
        // month, INCLUDING carry-forward loans issued before the month start.
        // Date range filter → show only loans ISSUED within the range (existing behaviour).
        const emptyStats = {
            beforeStart: 0,
            rangeMorning: 0,
            rangeEvening: 0,
            rangeTotal: 0,
            afterEnd: 0,
            totalCollected: 0,
            collections: []
        }

        const getActualCloseTime = (loan: any, stats: any) => {
            if (loan.status !== 'CLOSED') return null

            const totalPayable = Number(loan.totalAmount || loan.principal || 0)
            const collections = [...(stats.collections || [])].sort((a: any, b: any) => a.time - b.time)

            if (totalPayable > 0) {
                let runningTotal = 0
                for (const collection of collections) {
                    runningTotal += Number(collection.amount || 0)
                    if (runningTotal >= totalPayable) return collection.time
                }
            }

            if (Number(loan.balance || 0) <= 0 && collections.length > 0) {
                return collections[collections.length - 1].time
            }

            return loan.endDate ? new Date(loan.endDate).getTime() : null
        }

        const hasPeriodFilter = Boolean(reportMonthFilter || startDate || endDate)
        let filtered = rawLoans

        if (hasPeriodFilter) {
            // Replicate backend Loans API month-filter logic exactly:
            // Include a loan if it was "alive" during the selected month:
            //   1. Issued on or before the last day of the month (carry-forward included)
            //   2. NOT already closed before the month started
            //      (closed loans whose endDate is before month start are excluded)
            filtered = rawLoans.filter((l: any) => {
                const issueT = new Date(l.startDate || l.createdAt).setHours(0,0,0,0)
                const stats = loanStats[l.id] || emptyStats
                const actualCloseT = getActualCloseTime(l, stats)
                // Loan must have been issued by the end of the selected month
                if (issueT > endT) return false
                // If the loan is CLOSED and has an endDate before this month started → exclude
                if (l.status === 'CLOSED' && actualCloseT !== null && actualCloseT < startT) {
                    return stats.rangeTotal > 0
                }
                return true
            })
        }

        const rowData = filtered.map((l: any) => {
            const stats = loanStats[l.id] || emptyStats
            const principal = Number(l.principal || l.totalAmount)
            
            // To match the Loans page period-end balance:
            // When a month filter is active, the Loans page returns: balance = currentDBBalance + collectionsAfterMonthEnd
            // We replicate this here using the afterEnd stat we already computed client-side.
            const afterPeriodCollections = hasPeriodFilter ? stats.afterEnd : 0
            const closingBalance = Number(l.balance || 0) + afterPeriodCollections
            const openingBalance = closingBalance + stats.rangeTotal
            const actualCloseT = getActualCloseTime(l, stats)
            const periodStatus = hasPeriodFilter && l.status === 'CLOSED' && actualCloseT !== null && actualCloseT > endT
                ? 'ACTIVE'
                : l.status

            return {
                id: l.id,
                loanData: l,
                customerId: l.customer?.id || l.customerId,
                customerCode: l.customer?.customerCode,
                name: displayReportCustomerName(l.customer?.name),
                phone: l.customer?.phone,
                loanType: l.loanType,
                category: l.loanCategory || '-',
                agentName: l.customer?.agent?.username || '-',
                agentId: l.customer?.agent?.id || l.customer?.agentId,
                issueDate: l.startDate || null,
                principal: principal,
                openingBalance: openingBalance,
                morningCollection: stats.rangeMorning,
                eveningCollection: stats.rangeEvening,
                totalCollection: stats.rangeTotal,
                closingBalance: closingBalance,
                status: periodStatus
            }
        })

        setData(rowData)
    }, [rawLoans, rawCollections, startDate, endDate, reportMonthFilter])

    const isExternalFilterPresent = useCallback(() => {
        return statusFilter !== 'ALL' || agentFilter !== 'ALL' || categoryFilter !== 'ALL'
    }, [statusFilter, agentFilter, categoryFilter])

    const doesExternalFilterPass = useCallback((node: any) => {
        const row = node.data
        if (statusFilter !== 'ALL') {
            if (statusFilter === 'ACTIVE_AND_OVERDUE') {
                if (row.status !== 'ACTIVE' && row.status !== 'OVERDUE') return false
            } else if (row.status !== statusFilter) {
                return false
            }
        }
        
        if (agentFilter !== 'ALL') {
            const ag = agents.find(a => a.id === agentFilter)
            if (ag && row.agentName !== ag.username) return false
        }
        
        if (categoryFilter !== 'ALL' && row.category !== categoryFilter) return false
        return true
    }, [statusFilter, agentFilter, categoryFilter, agents])

    useEffect(() => {
        if (gridApi) gridApi.onFilterChanged()
    }, [statusFilter, agentFilter, categoryFilter, gridApi])

    const updateReportTotals = useCallback((api: any) => {
        if (!api) return

        const totals = {
            count: 0,
            active: 0,
            closed: 0,
            principal: 0,
            openingBalance: 0,
            collected: 0,
            balance: 0,
        }

        api.forEachNodeAfterFilterAndSort((node: any) => {
            const row = node.data
            if (!row || row.id === 'report-total-row') return

            totals.count += 1
            if (row.status === 'ACTIVE' || row.status === 'OVERDUE') totals.active += 1
            if (row.status === 'CLOSED') totals.closed += 1
            totals.principal += Number(row.principal || 0)
            totals.openingBalance += Number(row.openingBalance || 0)
            totals.collected += Number(row.totalCollection || 0)
            totals.balance += Number(row.closingBalance || 0)
        })

        setReportTotals(totals)
    }, [])

    useEffect(() => {
        setSelectedRows([])
        if (gridApi) gridApi.deselectAll()
    }, [startDate, endDate, reportMonthFilter, statusFilter, agentFilter, categoryFilter, gridApi])

    useEffect(() => {
        if (!gridApi) return
        const timer = window.setTimeout(() => updateReportTotals(gridApi), 0)
        return () => window.clearTimeout(timer)
    }, [gridApi, data, search, statusFilter, agentFilter, categoryFilter, updateReportTotals])

    // Apply/clear A-Z sort on name column whenever sortOrder or gridApi changes
    useEffect(() => {
        if (!gridApi) return
        if (sortOrder === 'az') {
            gridApi.applyColumnState({
                state: [{ colId: 'name', sort: 'asc', sortIndex: 0 }],
                defaultState: { sort: null }
            })
        } else {
            gridApi.applyColumnState({ defaultState: { sort: null } })
        }
    }, [sortOrder, gridApi])

    const computeLedgerForLoan = useCallback((loanId: string, principal: number, filters?: { month?: string; from?: string; to?: string; ignorePageDateFilter?: boolean }) => {
        const loanColls = rawCollections.filter((c: any) => c.loanId === loanId)
        const loan = rawLoans.find((l: any) => l.id === loanId)
        const currentBalance = Number(loan?.balance ?? principal)
        const totalRecordedCollections = loanColls.reduce((sum: number, c: any) => sum + Number(c.amount || 0), 0)
        
        const grouped: Record<string, any> = {}
        loanColls.forEach((c: any) => {
            const dateObj = new Date(c.collectedAt)
            const dateStr = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`
            if (!grouped[dateStr]) {
                grouped[dateStr] = { date: dateStr, timestamp: new Date(dateStr).getTime(), morning: 0, evening: 0, total: 0 }
            }
            if (c.cycle === 'MORNING' || !c.cycle) grouped[dateStr].morning += Number(c.amount)
            else if (c.cycle === 'EVENING') grouped[dateStr].evening += Number(c.amount)
            grouped[dateStr].total += Number(c.amount)
        })

        const sortedDates = Object.values(grouped).sort((a: any, b: any) => a.timestamp - b.timestamp)
        
        let runningBalance = currentBalance + totalRecordedCollections
        const allLedgerRows = sortedDates.map((d: any) => {
            runningBalance -= d.total
            return { ...d, balance: runningBalance }
        })

        const filterMonth = filters?.month && filters.month !== 'ALL' ? filters.month : ''
        const filterStart = filters?.from || (!filters?.ignorePageDateFilter ? startDate : '')
        const filterEnd = filters?.to || (!filters?.ignorePageDateFilter ? endDate : '')

        let startT = filterStart ? new Date(filterStart).setHours(0,0,0,0) : 0
        let endT = filterEnd ? new Date(filterEnd).setHours(23,59,59,999) : Number.MAX_SAFE_INTEGER

        if (filterMonth) {
            const [year, month] = filterMonth.split('-').map(Number)
            const monthStart = new Date(year, month - 1, 1).setHours(0,0,0,0)
            const monthEnd = new Date(year, month, 0).setHours(23,59,59,999)
            startT = Math.max(startT, monthStart)
            endT = Math.min(endT, monthEnd)
        }

        const filteredRows = allLedgerRows.filter((r: any) => r.timestamp >= startT && r.timestamp <= endT)
        const priorRows = allLedgerRows.filter((r: any) => r.timestamp < startT)
        const openingBalance = priorRows.length > 0 ? priorRows[priorRows.length - 1].balance : currentBalance + totalRecordedCollections
        const closingBalance = filteredRows.length > 0 ? filteredRows[filteredRows.length - 1].balance : openingBalance

        let totalMorning = 0
        let totalEvening = 0
        const monthlyMap = new Map<string, { monthKey: string; label: string; morning: number; evening: number; total: number }>()
        filteredRows.forEach((r: any) => {
            totalMorning += r.morning
            totalEvening += r.evening
            const monthKey = r.date.slice(0, 7)
            const current = monthlyMap.get(monthKey) || { monthKey, label: fmtMonth(monthKey), morning: 0, evening: 0, total: 0 }
            current.morning += r.morning
            current.evening += r.evening
            current.total += r.total
            monthlyMap.set(monthKey, current)
        })

        return {
            rows: filteredRows,
            monthlyTotals: Array.from(monthlyMap.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey)),
            openingBalance,
            closingBalance,
            totalMorning,
            totalEvening
        }
    }, [rawCollections, rawLoans, startDate, endDate])

    const ledgerAllData = useMemo(() => {
        if (!ledgerLoan) return { rows: [], monthlyTotals: [], openingBalance: 0, closingBalance: 0, totalMorning: 0, totalEvening: 0 }
        return computeLedgerForLoan(ledgerLoan.id, ledgerLoan.principal, { ignorePageDateFilter: true })
    }, [ledgerLoan, computeLedgerForLoan])

    const ledgerMonthOptions = useMemo(() => ledgerAllData.monthlyTotals, [ledgerAllData.monthlyTotals])

    const ledgerData = useMemo(() => {
        if (!ledgerLoan) return { rows: [], monthlyTotals: [], openingBalance: 0, closingBalance: 0, totalMorning: 0, totalEvening: 0 }
        return computeLedgerForLoan(ledgerLoan.id, ledgerLoan.principal, {
            month: ledgerMonthFilter,
            from: ledgerFromDate,
            to: ledgerToDate,
            ignorePageDateFilter: true,
        })
    }, [ledgerLoan, computeLedgerForLoan, ledgerMonthFilter, ledgerFromDate, ledgerToDate])

    useEffect(() => {
        setSelectedLedgerRows([])
        setLedgerMonthFilter("ALL")
        setLedgerFromDate("")
        setLedgerToDate("")
    }, [ledgerLoan?.id])

    useEffect(() => {
        setSelectedLedgerRows([])
    }, [ledgerMonthFilter, ledgerFromDate, ledgerToDate])

    const ledgerRowIds = useMemo(() => ledgerData.rows.map((row: any) => row.date), [ledgerData.rows])
    const ledgerPeriodLabel = useMemo(() => {
        const monthLabel = ledgerMonthFilter !== "ALL" ? fmtMonth(ledgerMonthFilter) : "All Months"
        const fromLabel = ledgerFromDate ? new Date(ledgerFromDate).toLocaleDateString('en-IN') : ""
        const toLabel = ledgerToDate ? new Date(ledgerToDate).toLocaleDateString('en-IN') : ""
        if (fromLabel || toLabel) return `${monthLabel} • ${fromLabel || 'Start'} to ${toLabel || 'Present'}`
        return monthLabel === "All Months" ? "All Time" : monthLabel
    }, [ledgerMonthFilter, ledgerFromDate, ledgerToDate])
    const allLedgerRowsSelected = ledgerRowIds.length > 0 && ledgerRowIds.every((id: string) => selectedLedgerRows.includes(id))
    const toggleLedgerRow = (id: string) => {
        setSelectedLedgerRows(prev => prev.includes(id) ? prev.filter(rowId => rowId !== id) : [...prev, id])
    }
    const toggleAllLedgerRows = () => {
        setSelectedLedgerRows(allLedgerRowsSelected ? [] : ledgerRowIds)
    }

    const downloadPDF = (forceFullLedgers = false) => {
        if (!gridApi) return
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
        const PW = 182
        const LM = 14

        let exportData: any[] = []
        if (selectedRows.length > 0) {
            exportData = selectedRows
        } else {
            gridApi.forEachNodeAfterFilterAndSort((node: any) => exportData.push(node.data))
        }

        const filterModel = gridApi.getFilterModel()
        const parts = []
        if (filterModel.category && filterModel.category.filter !== 'ALL') parts.push(filterModel.category.filter)
        if (filterModel.agentName && filterModel.agentName.filter !== 'ALL') parts.push(filterModel.agentName.filter)
        if (filterModel.status && filterModel.status.filter !== 'ALL') parts.push(filterModel.status.filter)
        if (statusFilter !== 'ALL') parts.push(statusFilter)
        if (agentFilter !== 'ALL') {
            const ag = agents.find(a => a.id === agentFilter)
            if (ag) parts.push(ag.username)
        }
        if (categoryFilter !== 'ALL') parts.push(categoryFilter)
        const filterSuffix = parts.length > 0 ? `_${parts.join('_').replace(/[^a-zA-Z0-9]/g, '')}` : ''

        const totalPrincipal = exportData.reduce((s, r) => s + (r.principal || 0), 0)
        const totalCollected = exportData.reduce((s, r) => s + (r.totalCollection || 0), 0)
        const totalBalance   = exportData.reduce((s, r) => s + (r.closingBalance || 0), 0)
        const activeCount    = exportData.filter(r => ['ACTIVE','OVERDUE'].includes(r.status)).length
        const closedCount    = exportData.filter(r => r.status === 'CLOSED').length
        const periodStr      = (startDate || endDate)
            ? `${startDate ? new Date(startDate).toLocaleDateString('en-IN') : 'Start'} to ${endDate ? new Date(endDate).toLocaleDateString('en-IN') : 'Present'}`
            : 'All Time'
        const rp = (n: number) => `Rs.${n.toLocaleString('en-IN')}`

        // ── Title bar ─────────────────────────────────────────────────────────
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(13)
        doc.setTextColor(30, 30, 80)
        doc.text('Chennai Finance', LM, 13)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(8)
        doc.setTextColor(100, 100, 130)
        doc.text('Loan Summary Report', LM, 18)
        doc.setFontSize(7)
        doc.text(`Generated: ${new Date().toLocaleDateString('en-IN')}`, LM + PW, 13, { align: 'right' })
        doc.setDrawColor(200, 205, 230)
        doc.setLineWidth(0.3)
        doc.line(LM, 20, LM + PW, 20)

        // ── Compact overview strip ─────────────────────────────────────────────
        const OY = 22
        const OH = 16
        const overviewCols = [
            { label: 'PERIOD',          value: periodStr,          color: [50,50,100]  as [number,number,number] },
            { label: 'SHOWING',         value: `${exportData.length} Loans`, color: [50,50,100] as [number,number,number] },
            { label: 'ACTIVE',          value: `${activeCount}`,   color: [22,163,74]  as [number,number,number] },
            { label: 'CLOSED',          value: `${closedCount}`,   color: [37,99,235]  as [number,number,number] },
            { label: 'TOTAL PRINCIPAL', value: rp(totalPrincipal), color: [79,70,229]  as [number,number,number] },
            { label: 'TOTAL COLLECTED', value: rp(totalCollected), color: [5,150,105]  as [number,number,number] },
            { label: 'TOTAL BALANCE',   value: rp(totalBalance),   color: [3,105,161]  as [number,number,number] },
        ]
        const cw = PW / overviewCols.length
        doc.setFillColor(247, 248, 255)
        doc.setDrawColor(210, 215, 240)
        doc.setLineWidth(0.3)
        doc.roundedRect(LM, OY, PW, OH, 2, 2, 'FD')
        overviewCols.forEach((c, i) => {
            const cx = LM + i * cw
            if (i > 0) { doc.setDrawColor(220,225,245); doc.setLineWidth(0.2); doc.line(cx, OY+2, cx, OY+OH-2) }
            doc.setFont('helvetica','normal'); doc.setFontSize(5.5); doc.setTextColor(130,130,160)
            doc.text(c.label, cx + cw/2, OY+5.5, { align:'center' })
            doc.setFont('helvetica','bold'); doc.setFontSize(i < 4 ? 8 : 6.5); doc.setTextColor(...c.color)
            doc.text(c.value, cx + cw/2, OY+12, { align:'center', maxWidth: cw-1 })
        })
        doc.setTextColor(0, 0, 0)

        // ── Main table (portrait 182mm: 7+36+7+16+16+18+9+9+18+18+10+18=182) ──
        const tableData = exportData.map((row: any, i: number) => [
            i + 1,
            row.name || '-',
            row.category || '-',
            row.issueDate ? new Date(row.issueDate).toLocaleDateString('en-IN') : '-',
            row.loanData?.endDate ? new Date(row.loanData.endDate).toLocaleDateString('en-IN') : '-',
            row.principal.toLocaleString('en-IN'),
            row.loanData?.interestRate ? `${Number(row.loanData.interestRate).toFixed(0)}%` : '-',
            row.loanData?.tenureDays ?? (row.loanData?.tenureMonths ? `${row.loanData.tenureMonths}m` : '-'),
            row.totalCollection.toLocaleString('en-IN'),
            row.closingBalance.toLocaleString('en-IN'),
            row.status === 'ACTIVE' ? 'ACT' : row.status === 'CLOSED' ? 'CLS' : (row.status?.slice(0,3) || '-'),
            row.loanData?.remarks || row.loanData?.notes || row.loanData?.description || '',
        ])

        autoTable(doc, {
            startY: OY + OH + 3,
            margin: { left: LM, right: LM },
            head: [['#', 'Name', 'Cat', 'Issue', 'Close', 'Principal', 'Rate', 'Days', 'Collected', 'Balance', 'Sts', 'Remarks']],
            body: tableData,
            theme: 'grid',
            headStyles: { fillColor:[45,50,120], textColor:[255,255,255], fontSize:6.5, fontStyle:'bold', halign:'center', cellPadding:{top:2,bottom:2,left:1,right:1} },
            styles: { fontSize:6, cellPadding:{top:1.5,bottom:1.5,left:1,right:1}, overflow:'ellipsize' },
            alternateRowStyles: { fillColor:[250,251,255] },
            columnStyles: {
                0:  { cellWidth:7,  halign:'center' },
                1:  { cellWidth:36 },
                2:  { cellWidth:7,  halign:'center' },
                3:  { cellWidth:16, halign:'center' },
                4:  { cellWidth:16, halign:'center' },
                5:  { cellWidth:18, halign:'right' },
                6:  { cellWidth:9,  halign:'center' },
                7:  { cellWidth:9,  halign:'center' },
                8:  { cellWidth:18, halign:'right' },
                9:  { cellWidth:18, halign:'right' },
                10: { cellWidth:10, halign:'center' },
                11: { cellWidth:18 },
            },
            didDrawPage: (data: any) => {
                doc.setFontSize(6.5); doc.setFont('helvetica','normal'); doc.setTextColor(150,150,170)
                doc.text('Chennai Finance • Confidential', LM, 292)
                doc.text(`Page ${data.pageNumber}`, LM + PW, 292, { align:'right' })
            }
        })

        // ── Per-loan ledgers (optional) ───────────────────────────────────────
        if (forceFullLedgers || selectedRows.length > 0) {
            exportData.forEach((loan) => {
                const lData = computeLedgerForLoan(loan.id, loan.principal)
                doc.addPage()
                doc.setFont('helvetica','bold'); doc.setFontSize(10); doc.setTextColor(30,30,80)
                doc.text(`Ledger: ${loan.name}`, LM, 15)
                doc.setFont('helvetica','normal'); doc.setFontSize(7); doc.setTextColor(100,100,120)
                doc.text(`Principal: Rs.${loan.principal.toLocaleString('en-IN')}  |  Balance: Rs.${loan.closingBalance.toLocaleString('en-IN')}`, LM, 20)
                const lTableData = [
                    ['', '', 'Opening Balance', fmtExport(lData.openingBalance)],
                    ...lData.rows.map((r: any) => [ fmtDate(r.date), r.morning>0?fmtExport(r.morning):'-', r.evening>0?fmtExport(r.evening):'-', fmtExport(r.balance) ]),
                    ['Total', fmtExport(lData.totalMorning), fmtExport(lData.totalEvening), fmtExport(loan.closingBalance)]
                ]
                autoTable(doc, { startY:24, margin:{left:LM,right:LM}, head:[['Date','Morning','Evening','Running Bal.']], body:lTableData, theme:'grid', headStyles:{fillColor:[80,100,160],fontSize:7}, styles:{fontSize:7.5} })
            })
        }

        doc.save(`Report${filterSuffix}_${new Date().toISOString().split('T')[0]}.pdf`)
    }


    const downloadExcel = (forceFullLedgers = false) => {
        if (!gridApi) return
        let exportData: any[] = []
        if (selectedRows.length > 0) {
            exportData = selectedRows
        } else {
            gridApi.forEachNodeAfterFilterAndSort((node: any) => exportData.push(node.data))
        }

        const filterModel = gridApi.getFilterModel()
        const parts = []
        if (filterModel.category && filterModel.category.filter !== 'ALL') parts.push(filterModel.category.filter)
        if (filterModel.agentName && filterModel.agentName.filter !== 'ALL') parts.push(filterModel.agentName.filter)
        if (filterModel.status && filterModel.status.filter !== 'ALL') parts.push(filterModel.status.filter)
        if (statusFilter !== 'ALL') parts.push(statusFilter)
        if (agentFilter !== 'ALL') {
            const ag = agents.find(a => a.id === agentFilter)
            if (ag) parts.push(ag.username)
        }
        if (categoryFilter !== 'ALL') parts.push(categoryFilter)
        
        const filterSuffix = parts.length > 0 ? `_${parts.join('_').replace(/[^a-zA-Z0-9]/g, '')}` : ''

        const wb = XLSX.utils.book_new()

        const wsData = exportData.map((row: any, i: number) => ({
            "S.No": i + 1,
            "Name": row.name,
            "Category": row.category || '-',
            "Mobile": row.phone,
            "Type": row.loanType,
            "Agent": row.agentName,
            "Issue Date": row.issueDate ? new Date(row.issueDate).toLocaleDateString('en-IN') : '-',
            "Principal": row.principal,
            "Morning": row.morningCollection,
            "Evening": row.eveningCollection,
            "Collected": row.totalCollection,
            "Balance": row.closingBalance,
            "Status": row.status
        }))
        const ws = XLSX.utils.json_to_sheet(wsData)
        ws['!cols'] = [
            { wch: 8 },
            { wch: 28 },
            { wch: 10 },
            { wch: 14 },
            { wch: 14 },
            { wch: 16 },
            { wch: 14 },
            { wch: 12 },
            { wch: 12 },
            { wch: 12 },
            { wch: 12 },
            { wch: 12 },
            { wch: 12 },
        ]
        XLSX.utils.book_append_sheet(wb, ws, "Summary Report")

        if (forceFullLedgers || selectedRows.length > 0) {
            exportData.forEach((loan) => {
                const lData = computeLedgerForLoan(loan.id, loan.principal)
                const lWsData = [
                    { Date: '', Morning: '', Evening: 'Opening Balance', 'Running Bal.': lData.openingBalance },
                    ...lData.rows.map((r: any) => ({
                        Date: new Date(r.date).toLocaleDateString('en-IN'),
                        Morning: r.morning || 0,
                        Evening: r.evening || 0,
                        'Running Bal.': r.balance
                    })),
                    { Date: 'Total', Morning: lData.totalMorning, Evening: lData.totalEvening, 'Running Bal.': loan.closingBalance }
                ]
                const lWs = XLSX.utils.json_to_sheet(lWsData)
                let sheetName = loan.name.substring(0, 31).replace(/[\\/?*[\]]/g, '')
                XLSX.utils.book_append_sheet(wb, lWs, sheetName)
            })
            XLSX.writeFile(wb, `Ledger_Report${filterSuffix}_${new Date().toISOString().split('T')[0]}.xlsx`)
        } else {
            XLSX.writeFile(wb, `Report${filterSuffix}_${new Date().toISOString().split('T')[0]}.xlsx`)
        }
    }

    const downloadLedgerPDF = () => {
        if (!ledgerLoan || !ledgerData) return
        const doc = new jsPDF()
        doc.setFontSize(16)
        doc.text(`Ledger Statement - ${ledgerLoan.name}`, 14, 20)
        doc.setFontSize(10)
        const periodStr = (startDate || endDate) ? `${startDate ? new Date(startDate).toLocaleDateString('en-IN') : 'Start'} to ${endDate ? new Date(endDate).toLocaleDateString('en-IN') : 'Present'}` : 'All Time'
        doc.text(`Period: ${periodStr}`, 14, 28)
        doc.text(`CID: ${ledgerLoan.customerCode}  |  Mobile: ${ledgerLoan.phone || '-'}`, 14, 34)
        
        const tableData = [
            ['', '', 'Opening Balance', fmtExport(ledgerData.openingBalance)],
            ...ledgerData.rows.map((r: any) => [
                fmtDate(r.date),
                r.morning > 0 ? fmtExport(r.morning) : '-',
                r.evening > 0 ? fmtExport(r.evening) : '-',
                fmtExport(r.balance)
            ]),
            ['Total', fmtExport(ledgerData.totalMorning), fmtExport(ledgerData.totalEvening), fmtExport(ledgerData.closingBalance)]
        ]

        autoTable(doc, {
            startY: 40,
            head: [['Date', 'Morning', 'Evening', 'Running Bal.']],
            body: tableData,
            theme: 'grid',
            headStyles: { fillColor: [79, 70, 229] },
        })

        doc.save(`Ledger_${ledgerLoan.name}_${new Date().toISOString().split('T')[0]}.pdf`)
    }

    const downloadLedgerExcel = () => {
        if (!ledgerLoan || !ledgerData) return
        const wsData = [
            { Date: '', Morning: '', Evening: 'Opening Balance', 'Running Bal.': ledgerData.openingBalance },
            ...ledgerData.rows.map((r: any) => ({
                Date: new Date(r.date).toLocaleDateString('en-IN'),
                Morning: r.morning || 0,
                Evening: r.evening || 0,
                'Running Bal.': r.balance
            })),
            { Date: 'Total', Morning: ledgerData.totalMorning, Evening: ledgerData.totalEvening, 'Running Bal.': ledgerData.closingBalance }
        ]
        const ws = XLSX.utils.json_to_sheet(wsData)
        const wb = XLSX.utils.book_new()
        XLSX.utils.book_append_sheet(wb, ws, "Ledger")
        XLSX.writeFile(wb, `Ledger_${ledgerLoan.name}_${new Date().toISOString().split('T')[0]}.xlsx`)
    }

    const onReportCellValueChanged = useCallback(async (event: CellValueChangedEvent) => {
        if (event.node?.rowPinned || event.oldValue === event.newValue) return

        const field = event.colDef.field
        if (!field || !['name', 'phone', 'agentName'].includes(field)) return

        const customerId = event.data?.customerId || event.data?.loanData?.customerId
        if (!customerId) return

        try {
            const config = { headers: { Authorization: `Bearer ${token}` } }
            const updateData: any = {}

            if (field === 'name') {
                const nextName = displayReportCustomerName(event.newValue)
                if (!nextName) {
                    alert("Customer name is required")
                    event.node.setDataValue(field, event.oldValue)
                    return
                }
                updateData.name = nextName
            }

            if (field === 'phone') {
                updateData.phone = event.newValue || null
            }

            if (field === 'agentName') {
                const nextAgentName = event.newValue
                if (!nextAgentName || nextAgentName === '-') {
                    updateData.agentId = null
                } else {
                    const matchedAgent = agents.find(a => a.username === nextAgentName)
                    if (!matchedAgent) {
                        alert("Invalid agent selected")
                        event.node.setDataValue(field, event.oldValue)
                        return
                    }
                    updateData.agentId = matchedAgent.id
                }
            }

            const res = await axios.put(`${API_URL}/customers/${customerId}`, updateData, config)
            const updatedCustomer = res.data

            setRawLoans(prev => prev.map((loan: any) => {
                const loanCustomerId = loan.customer?.id || loan.customerId
                if (loanCustomerId !== customerId) return loan

                return {
                    ...loan,
                    customer: {
                        ...(loan.customer || {}),
                        ...updatedCustomer,
                        agent: updatedCustomer.agent ?? (field === 'agentName' ? agents.find(a => a.id === updateData.agentId) || null : loan.customer?.agent),
                    },
                }
            }))
        } catch (e) {
            console.error(e)
            alert("Failed to update customer")
            event.node.setDataValue(field, event.oldValue)
        }
    }, [token, agents])

    const colDefs: ColDef[] = useMemo(() => [
        {
            field: "sno", headerName: "S.No", width: 75, pinned: 'left',
            checkboxSelection: (p: any) => !p.node?.rowPinned,
            headerCheckboxSelection: true,
            headerCheckboxSelectionFilteredOnly: true,
            valueGetter: (p: any) => p.node?.rowIndex != null ? p.node.rowIndex + 1 : ''
        },
        {
            field: "name",
            headerName: "Name",
            width: 170,
            pinned: 'left',
            editable: (p: any) => !p.node?.rowPinned,
            valueFormatter: (p: any) => displayReportCustomerName(p.value),
            cellStyle: { fontWeight: 'bold' } as any
        },
        { field: "phone", headerName: "Mobile", width: 110, editable: (p: any) => !p.node?.rowPinned },
        { 
            field: "category", headerName: "Cat.", width: 80,
            filter: SelectFilter,
            filterParams: { values: ['-', 'I', 'II', 'III'] },
        },
        { 
            field: "agentName", headerName: "Agent", width: 100,
            filter: SelectFilter,
            filterParams: { values: agents.map(a => a.username) },
            editable: (p: any) => !p.node?.rowPinned,
            cellEditor: 'agSelectCellEditor',
            cellEditorParams: { values: ['-', ...agents.map(a => a.username)] },
            cellRenderer: (p: any) => p.value || '-',
        },
        { field: "issueDate", headerName: "Issue Date", width: 110, valueFormatter: (p: any) => fmtDate(p.value) },
        { field: "principal", headerName: "Principal", width: 110, filter: AmountFilter, type: 'numericColumn', valueFormatter: (p: any) => fmt(p.value), cellStyle: { fontWeight: 600 } as any },
        { field: "totalCollection", headerName: "Total Coll.", width: 110, valueFormatter: (p: any) => fmt(p.value), cellStyle: { color: '#16a34a', fontWeight: 600 } as any },
        { field: "closingBalance", headerName: "Balance", width: 110, filter: AmountFilter, type: 'numericColumn', valueFormatter: (p: any) => fmt(p.value), cellStyle: { color: '#0369a1', fontWeight: 600 } as any },
        {
            field: "status", headerName: "Status", width: 100,
            filter: SelectFilter,
            filterParams: { values: ['ACTIVE', 'CLOSED', 'PENDING', 'INACTIVE', 'OVERDUE'] },
            cellRenderer: (p: any) => {
                if (!p.value) return ''
                const colors: any = {
                    'ACTIVE': 'bg-green-100 text-green-700',
                    'CLOSED': 'bg-blue-100 text-blue-700',
                    'PENDING': 'bg-amber-100 text-amber-700',
                    'INACTIVE': 'bg-red-100 text-red-700',
                    'OVERDUE': 'bg-rose-100 text-rose-700'
                }
                return <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${colors[p.value] || 'bg-gray-100'}`}>{p.value}</span>
            }
        },
        {
            field: "actions", headerName: "Action", width: 110, pinned: 'right', filter: false, sortable: false,
            cellRenderer: (p: any) => p.node?.rowPinned ? null : (
                <Button size="sm" variant="ghost" className="h-7 px-2 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50" onClick={() => setLedgerLoan(p.data)}>
                    View Ledger
                </Button>
            )
        }
    ], [agents, categories, onReportCellValueChanged])

    const defaultColDef = useMemo(() => ({
        filter: 'agTextColumnFilter',
        sortable: true,
        resizable: true,
        cellStyle: { borderRight: '1px solid #e2e8f0', fontSize: '12px' },
        headerClass: 'text-xs uppercase text-slate-500 font-bold'
    }), [])

    const selectedStats = useMemo(() => {
        const totalPrincipal = selectedRows.reduce((sum, row) => sum + (row.principal || 0), 0)
        const totalBalance = selectedRows.reduce((sum, row) => sum + (row.closingBalance || 0), 0)
        const totalCollected = selectedRows.reduce((sum, row) => sum + (row.totalCollection || 0), 0)
        return { count: selectedRows.length, principal: totalPrincipal, balance: totalBalance, collected: totalCollected }
    }, [selectedRows])

    const categoryBaseRows = useMemo(() => {
        return data.filter(row => {
            if (statusFilter !== 'ALL') {
                if (statusFilter === 'ACTIVE_AND_OVERDUE') {
                    if (row.status !== 'ACTIVE' && row.status !== 'OVERDUE') return false
                } else if (row.status !== statusFilter) {
                    return false
                }
            }
            if (agentFilter !== 'ALL') {
                const ag = agents.find(a => a.id === agentFilter)
                if (ag && row.agentName !== ag.username) return false
            }
            return true
        })
    }, [data, statusFilter, agentFilter, agents])

    const categoryButtonStats = useMemo(() => buildCategorySummaryStats(categoryBaseRows, {
        category: row => row.category,
        customerId: row => row.loanData?.customerId || row.customerCode || row.id,
        status: row => row.status,
        amount: row => row.principal,
        balance: row => row.closingBalance,
    }), [categoryBaseRows])

    const categorySummaryRows = useMemo(() => {
        return categoryBaseRows.filter(row => {
            if (categoryFilter === 'ALL') return true
            return row.category === categoryFilter
        })
    }, [categoryBaseRows, categoryFilter])

    const categorySummaryStats = useMemo(() => buildCategorySummaryStats(categorySummaryRows, {
        category: row => row.category,
        customerId: row => row.loanData?.customerId || row.customerCode || row.id,
        status: row => row.status,
        amount: row => row.principal,
        balance: row => row.closingBalance,
    }), [categorySummaryRows])

    const reportPeriodLabel = useMemo(() => {
        if (reportMonthFilter) {
            const [yr, mn] = reportMonthFilter.split('-').map(Number)
            return new Date(yr, mn - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' })
        }
        if (startDate || endDate) {
            const from = startDate ? new Date(startDate).toLocaleDateString('en-IN') : 'Start'
            const to   = endDate   ? new Date(endDate).toLocaleDateString('en-IN')   : 'Present'
            return `${from} – ${to}`
        }
        return 'All Time'
    }, [reportMonthFilter, startDate, endDate])

    return (
        <div className="space-y-4 relative">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <Button variant="ghost" size="icon" onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="text-slate-500">
                        <PanelLeft className="h-5 w-5" />
                    </Button>
                    <div>
                        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Master Report & Ledger</h2>
                        <p className="text-sm text-slate-500">Comprehensive view with Tally-style ledger.</p>
                    </div>
                </div>
                <div className="flex gap-2">
                    <Button onClick={() => downloadPDF(false)} variant="outline" className="gap-2 text-rose-600 border-rose-200 hover:bg-rose-50">
                        <FileText className="h-4 w-4" /> PDF
                    </Button>
                    <Button onClick={() => downloadExcel(false)} variant="outline" className="gap-2 text-emerald-600 border-emerald-200 hover:bg-emerald-50">
                        <FileSpreadsheet className="h-4 w-4" /> Excel
                    </Button>
                    <Button onClick={() => downloadPDF(true)} variant="outline" className="gap-2 text-indigo-600 border-indigo-200 hover:bg-indigo-50">
                        <FileText className="h-4 w-4" /> Full Ledgers (PDF)
                    </Button>
                    <Button onClick={() => downloadExcel(true)} variant="outline" className="gap-2 text-teal-600 border-teal-200 hover:bg-teal-50">
                        <FileSpreadsheet className="h-4 w-4" /> Full Ledgers (Excel)
                    </Button>
                </div>
            </div>

            <CategorySummary
                value={categoryFilter}
                onChange={setCategoryFilter}
                stats={categorySummaryStats}
                countStats={categoryButtonStats}
                title="Reports Category Filter"
            />

            {/* Selection Banner */}
            {selectedStats.count > 0 && (
                <div className="flex items-center gap-6 rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-blue-50 px-5 py-3 shadow-sm animate-in fade-in slide-in-from-top-2">
                    <div className="flex items-center gap-4 border-r border-indigo-200 pr-8">
                        <div>
                            <p className="text-[10px] font-bold uppercase tracking-widest text-indigo-500">Selected</p>
                            <p className="text-lg font-black text-indigo-950">{selectedStats.count}</p>
                        </div>
                    </div>
                    <div className="flex flex-1 items-center justify-around">
                        <div className="text-center">
                            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Total Principal</p>
                            <p className="text-lg font-extrabold text-slate-800">₹{selectedStats.principal.toLocaleString('en-IN')}</p>
                        </div>
                        <div className="h-8 w-px bg-indigo-200"></div>
                        <div className="text-center">
                            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Total Collected</p>
                            <p className="text-lg font-extrabold text-emerald-600">₹{selectedStats.collected.toLocaleString('en-IN')}</p>
                        </div>
                        <div className="h-8 w-px bg-indigo-200"></div>
                        <div className="text-center">
                            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Total Balance</p>
                            <p className="text-lg font-extrabold text-blue-700">₹{selectedStats.balance.toLocaleString('en-IN')}</p>
                        </div>
                    </div>
                </div>
            )}

            {/* Report Period Total Summary */}
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-violet-50 px-5 py-3 shadow-sm">
                <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-widest text-indigo-400">Period</span>
                    <span className="text-sm font-bold text-indigo-800">{reportPeriodLabel}</span>
                </div>
                <div className="h-5 w-px bg-indigo-200" />
                <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-widest text-indigo-400">Showing</span>
                    <span className="text-sm font-bold text-indigo-800">{reportTotals.count}</span>
                </div>
                <div className="h-5 w-px bg-indigo-200" />
                <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-widest text-emerald-500">Active</span>
                    <span className="text-sm font-bold text-emerald-700">{reportTotals.active}</span>
                </div>
                <div className="h-5 w-px bg-indigo-200" />
                <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Closed</span>
                    <span className="text-sm font-bold text-slate-700">{reportTotals.closed}</span>
                </div>
                <div className="h-5 w-px bg-indigo-200" />
                <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-widest text-indigo-400">Total Principal</span>
                    <span className="text-base font-extrabold text-emerald-700">{fmt(reportTotals.principal)}</span>
                </div>
                <div className="h-5 w-px bg-indigo-200" />
                <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-widest text-indigo-400">Collections Total</span>
                    <span className="text-base font-extrabold text-violet-700">{fmt(reportTotals.collected)}</span>
                </div>
                <div className="h-5 w-px bg-indigo-200" />
                {(reportMonthFilter || startDate || endDate) && (
                    <>
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-widest text-sky-500">Opening Balance</span>
                            <span className="text-base font-extrabold text-sky-700">{fmt(reportTotals.openingBalance)}</span>
                        </div>
                        <div className="h-5 w-px bg-indigo-200" />
                    </>
                )}
                <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-widest text-blue-500">Total Balance</span>
                    <span className="text-base font-extrabold text-blue-700">{fmt(reportTotals.balance)}</span>
                </div>
            </div>

            <div className="rounded-xl border bg-white shadow-sm overflow-hidden flex flex-col pt-3">
                <div className="px-4 pb-3 flex items-center gap-3 flex-wrap bg-white">
                    <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden bg-white shadow-sm h-9">
                        {/* Month Picker */}
                        <div className="flex items-center px-2 border-r border-slate-200 h-full bg-slate-50">
                            <span className="text-[10px] font-bold text-slate-500 uppercase">Month</span>
                            <select
                                className="border-none bg-transparent text-xs font-medium outline-none ml-2 pr-1"
                                value={reportMonthFilter}
                                onChange={e => {
                                    setReportMonthFilter(e.target.value)
                                    if (e.target.value) { setStartDate(''); setEndDate('') }
                                }}
                            >
                                <option value="">All Months</option>
                                {collectionMonths.map((m: any) => (
                                    <option key={m.month} value={m.month}>
                                        {new Date(Number(m.month.split('-')[0]), Number(m.month.split('-')[1]) - 1, 1)
                                            .toLocaleString('en-IN', { month: 'short', year: 'numeric' })}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className="flex items-center px-2 border-r border-slate-200 h-full bg-slate-50">
                            <span className="text-[10px] font-bold text-slate-500 uppercase">From</span>
                            <input type="date" className="border-none bg-transparent text-xs font-medium outline-none ml-2 w-[110px]" value={startDate} onChange={e => { setStartDate(e.target.value); setReportMonthFilter('') }} />
                        </div>
                        <div className="flex items-center px-2 border-r border-slate-200 h-full bg-slate-50">
                            <span className="text-[10px] font-bold text-slate-500 uppercase">To</span>
                            <input type="date" className="border-none bg-transparent text-xs font-medium outline-none ml-2 w-[110px]" value={endDate} onChange={e => { setEndDate(e.target.value); setReportMonthFilter('') }} />
                        </div>
                        <input 
                            type="text" 
                            placeholder="Search..." 
                            className="border-none bg-transparent text-xs font-medium outline-none px-3 h-full border-r border-slate-200 w-[120px]" 
                            value={search} 
                            onChange={e => setSearch(e.target.value)} 
                        />
                        <select className="text-xs font-medium border-r border-slate-200 px-3 h-full outline-none" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                            <option value="ALL">All Status</option>
                            <option value="ACTIVE_AND_OVERDUE">Active & Overdue</option>
                            <option value="ACTIVE">Active</option>
                            <option value="CLOSED">Closed</option>
                            <option value="OVERDUE">Overdue</option>
                        </select>
                        <select className="text-xs font-medium border-r border-slate-200 px-3 h-full outline-none" value={agentFilter} onChange={e => setAgentFilter(e.target.value)}>
                            <option value="ALL">All Agents</option>
                            {agents.map(a => <option key={a.id} value={a.id}>{a.username}</option>)}
                        </select>
                        <select
                            className="text-xs font-medium border-r border-slate-200 px-3 h-full outline-none"
                            value={categoryFilter}
                            onChange={e => setCategoryFilter(e.target.value as CategoryFilter)}
                        >
                            <option value="ALL">All Categories</option>
                            {CATEGORY_FILTERS.map(category => (
                                <option key={category} value={category}>Category {category}</option>
                            ))}
                        </select>
                        <Button type="button" variant="ghost" size="sm" onClick={() => downloadPDF(false)} className="h-full rounded-none px-3 text-xs font-bold text-rose-600 hover:bg-rose-50 hover:text-rose-700">
                            <FileText className="mr-1.5 h-3.5 w-3.5" /> PDF
                        </Button>
                        <Button type="button" variant="ghost" size="sm" onClick={() => downloadExcel(false)} className="h-full rounded-none px-3 text-xs font-bold text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700">
                            <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" /> Excel
                        </Button>
                        {/* A-Z Sort Toggle */}
                        <button
                            type="button"
                            onClick={() => setSortOrder(prev => prev === 'az' ? 'default' : 'az')}
                            className={`h-full px-3 text-xs font-bold border-l border-slate-200 transition-colors ${
                                sortOrder === 'az'
                                    ? 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'
                            }`}
                            title={sortOrder === 'az' ? 'Remove A-Z sort' : 'Sort A to Z by name'}
                        >
                            A→Z
                        </button>
                    </div>
                    {loading && <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />}
                </div>
                
                <div className="ag-theme-quartz" style={{ height: 'calc(100vh - 280px)', width: '100%' }}>
                    <AgGridReact
                        getRowId={p => p.data.id}
                        rowData={data}
                        columnDefs={colDefs}
                        defaultColDef={defaultColDef}
                        rowSelection="multiple"
                        suppressRowClickSelection={true}
                        quickFilterText={search}
                        isExternalFilterPresent={isExternalFilterPresent}
                        doesExternalFilterPass={doesExternalFilterPass}
                        onSelectionChanged={e => setSelectedRows(e.api.getSelectedRows())}
                        onCellValueChanged={onReportCellValueChanged}
                        onFilterChanged={e => updateReportTotals(e.api)}
                        onSortChanged={e => updateReportTotals(e.api)}
                        onRowDataUpdated={e => updateReportTotals(e.api)}
                        onGridReady={e => {
                            setGridApi(e.api)
                            updateReportTotals(e.api)
                            fitGridColumns(e.api)
                        }}
                        onFirstDataRendered={e => {
                            updateReportTotals(e.api)
                            fitGridColumns(e.api)
                        }}
                        onGridSizeChanged={e => fitGridColumns(e.api)}
                        pinnedBottomRowData={[
                            {
                                id: 'report-total-row',
                                name: 'TOTAL',
                                principal: reportTotals.principal,
                                totalCollection: reportTotals.collected,
                                closingBalance: reportTotals.balance,
                            }
                        ]}
                        stopEditingWhenCellsLoseFocus={true}
                        rowHeight={32}
                        headerHeight={36}
                    />
                </div>
            </div>

            {/* Ledger Drawer */}
            {ledgerLoan && (
                <div className="fixed inset-y-0 right-0 w-[500px] bg-white shadow-2xl border-l flex flex-col z-50 animate-in slide-in-from-right">
                    <div className="p-4 border-b bg-slate-50 flex items-center justify-between">
                        <div>
                            <h3 className="font-bold text-lg text-slate-800">Ledger Statement</h3>
                            <p className="text-xs text-slate-500">Tally ERP Format • {ledgerLoan.customerCode}</p>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button variant="outline" size="sm" onClick={downloadLedgerPDF} className="h-8 gap-1 text-rose-600 border-rose-200 hover:bg-rose-50">
                                <FileText className="h-3 w-3" /> PDF
                            </Button>
                            <Button variant="outline" size="sm" onClick={downloadLedgerExcel} className="h-8 gap-1 text-emerald-600 border-emerald-200 hover:bg-emerald-50">
                                <FileSpreadsheet className="h-3 w-3" /> Excel
                            </Button>
                            <Button variant="ghost" size="icon" onClick={() => setLedgerLoan(null)} className="ml-2">
                                <X className="h-5 w-5" />
                            </Button>
                        </div>
                    </div>
                    
                    <div className="p-4 border-b bg-white space-y-3">
                        <div className="grid grid-cols-3 gap-4">
                            <div>
                                <p className="text-[10px] uppercase text-slate-500 font-bold">Customer Name</p>
                                <p className="font-semibold text-sm">{ledgerLoan.name}</p>
                            </div>
                            <div>
                                <p className="text-[10px] uppercase text-slate-500 font-bold">Mobile</p>
                                <p className="font-semibold text-sm">{ledgerLoan.phone}</p>
                            </div>
                            <div>
                                <p className="text-[10px] uppercase text-slate-500 font-bold">Agent</p>
                                <p className="font-semibold text-sm">{ledgerLoan.agentName}</p>
                            </div>
                            <div>
                                <p className="text-[10px] uppercase text-slate-500 font-bold">Principal</p>
                                <p className="font-bold text-indigo-700">{fmt(ledgerLoan.principal)}</p>
                            </div>
                            <div>
                                <p className="text-[10px] uppercase text-slate-500 font-bold">Total Collected</p>
                                <p className="font-bold text-emerald-600">{fmt(ledgerLoan.totalCollection)}</p>
                            </div>
                            <div>
                                <p className="text-[10px] uppercase text-slate-500 font-bold">Current Balance</p>
                                <p className="font-bold text-blue-700">{fmt(ledgerLoan.closingBalance)}</p>
                            </div>
                        </div>
                    </div>

                    <div className="flex-1 overflow-auto bg-slate-50 p-4">
                        <div className="mb-3 rounded-lg border border-slate-200 bg-white p-2 shadow-sm">
                            <div className="grid grid-cols-[1fr_112px_112px_54px] items-end gap-2">
                                <label className="min-w-0">
                                    <span className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">Month</span>
                                    <select
                                        value={ledgerMonthFilter}
                                        onChange={e => setLedgerMonthFilter(e.target.value)}
                                        className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-bold text-slate-800 outline-none focus:border-indigo-400"
                                    >
                                        <option value="ALL">All Months</option>
                                        {ledgerMonthOptions.map((month: any) => (
                                            <option key={month.monthKey} value={month.monthKey}>{month.label}</option>
                                        ))}
                                    </select>
                                </label>
                                <label>
                                    <span className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">From</span>
                                    <input
                                        type="date"
                                        value={ledgerFromDate}
                                        onChange={e => setLedgerFromDate(e.target.value)}
                                        className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 outline-none focus:border-indigo-400"
                                    />
                                </label>
                                <label>
                                    <span className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-500">To</span>
                                    <input
                                        type="date"
                                        value={ledgerToDate}
                                        onChange={e => setLedgerToDate(e.target.value)}
                                        className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 outline-none focus:border-indigo-400"
                                    />
                                </label>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                        setLedgerMonthFilter("ALL")
                                        setLedgerFromDate("")
                                        setLedgerToDate("")
                                    }}
                                    className="h-8 px-2 text-[11px] font-bold"
                                >
                                    Clear
                                </Button>
                            </div>
                            <div className="mt-2 flex items-center justify-between gap-3 border-t border-slate-100 pt-2 text-[11px] font-semibold text-slate-500">
                                <span className="truncate">{ledgerPeriodLabel} • {ledgerData.rows.length} transactions</span>
                                <span>Paid: <b className="text-emerald-600">{fmt(ledgerData.totalMorning + ledgerData.totalEvening)}</b></span>
                            </div>
                        </div>

                        {ledgerData.monthlyTotals.length > 0 && (
                            <div className="mb-3 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
                                <div className="flex items-center justify-between border-b bg-slate-50 px-3 py-2">
                                    <p className="text-[11px] font-black uppercase tracking-widest text-slate-500">Month Wise Total</p>
                                    <p className="text-sm font-black text-emerald-600">
                                        {fmt(ledgerData.monthlyTotals.reduce((sum: number, month: any) => sum + month.total, 0))}
                                    </p>
                                </div>
                                <div className="divide-y divide-slate-100">
                                    {ledgerData.monthlyTotals.map((month: any) => (
                                        <div key={month.monthKey} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-3 px-3 py-2 text-xs">
                                            <span className="font-bold text-slate-800">{month.label}</span>
                                            <span className="text-slate-500">M: <b className="text-slate-700">{fmt(month.morning)}</b></span>
                                            <span className="text-slate-500">E: <b className="text-slate-700">{fmt(month.evening)}</b></span>
                                            <span className="min-w-[86px] text-right text-sm font-black text-emerald-600">{fmt(month.total)}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="bg-white border rounded-lg shadow-sm overflow-hidden">
                            <table className="w-full text-xs text-left">
                                <thead className="bg-slate-100 border-b">
                                    <tr>
                                        <th className="w-9 px-3 py-2">
                                            <input
                                                type="checkbox"
                                                checked={allLedgerRowsSelected}
                                                onChange={toggleAllLedgerRows}
                                                className="h-3.5 w-3.5 rounded border-slate-300 accent-indigo-600"
                                                aria-label="Select all ledger rows"
                                            />
                                        </th>
                                        <th className="w-12 py-2 px-2 font-bold text-slate-600 text-center">S.No</th>
                                        <th className="py-2 px-3 font-bold text-slate-600">Date</th>
                                        <th className="py-2 px-3 font-bold text-slate-600 text-right">Morning</th>
                                        <th className="py-2 px-3 font-bold text-slate-600 text-right">Evening</th>
                                        <th className="py-2 px-3 font-bold text-slate-600 text-right">Paid</th>
                                        <th className="py-2 px-3 font-bold text-slate-600 text-right">Running Bal.</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    <tr>
                                        <td colSpan={6} className="py-2 px-3 font-semibold text-slate-500 text-right">Opening Balance</td>
                                        <td className="py-2 px-3 text-right font-bold text-slate-700">{fmt(ledgerData.openingBalance)}</td>
                                    </tr>
                                    {ledgerData.rows.length === 0 ? (
                                        <tr><td colSpan={7} className="py-4 text-center text-slate-500">No transactions found in this period.</td></tr>
                                    ) : (
                                        ledgerData.rows.map((r: any, i: number) => (
                                            <tr key={r.date} className={selectedLedgerRows.includes(r.date) ? "bg-indigo-50 hover:bg-indigo-50" : "hover:bg-slate-50"}>
                                                <td className="px-3 py-2">
                                                    <input
                                                        type="checkbox"
                                                        checked={selectedLedgerRows.includes(r.date)}
                                                        onChange={() => toggleLedgerRow(r.date)}
                                                        className="h-3.5 w-3.5 rounded border-slate-300 accent-indigo-600"
                                                        aria-label={`Select ledger row ${i + 1}`}
                                                    />
                                                </td>
                                                <td className="py-2 px-2 text-center font-semibold text-slate-500">{i + 1}</td>
                                                <td className="py-2 px-3">{fmtDate(r.date)}</td>
                                                <td className="py-2 px-3 text-right text-emerald-600 font-medium">{r.morning > 0 ? fmt(r.morning) : '-'}</td>
                                                <td className="py-2 px-3 text-right text-emerald-600 font-medium">{r.evening > 0 ? fmt(r.evening) : '-'}</td>
                                                <td className="py-2 px-3 text-right font-bold text-slate-800">{fmt(r.total)}</td>
                                                <td className="py-2 px-3 text-right font-bold text-slate-700">{fmt(r.balance)}</td>
                                            </tr>
                                        ))
                                    )}
                                    <tr className="bg-slate-100 border-t-2 border-slate-300">
                                        <td colSpan={3} className="py-2 px-3 font-bold text-slate-800 text-right">Total</td>
                                        <td className="py-2 px-3 text-right font-bold text-emerald-600">{fmt(ledgerData.totalMorning)}</td>
                                        <td className="py-2 px-3 text-right font-bold text-emerald-600">{fmt(ledgerData.totalEvening)}</td>
                                        <td className="py-2 px-3 text-right font-bold text-slate-800">{fmt(ledgerData.totalMorning + ledgerData.totalEvening)}</td>
                                        <td className="py-2 px-3 text-right font-bold text-blue-700">{fmt(ledgerData.closingBalance)}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}


