import { useState, useEffect, useCallback, useMemo } from "react"
import axios from "axios"
import { Button } from "@/components/ui/button"
import { Search, Calendar, RefreshCw, Printer, Filter, CheckCircle2, Save, XCircle } from "lucide-react"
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

const formatDateForInput = (date: Date) => date.toISOString().split('T')[0]

const formatDisplayDate = (value: any) => {
    if (!value) return '-'
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? '-' : date.toLocaleDateString('en-IN')
}

const parseAmountInput = (value: string) => {
    const normalized = value.replace(/₹|rs\.?|inr|,/gi, '').trim()
    const amount = Number(normalized)
    return Number.isFinite(amount) ? amount : null
}

export default function Collections() {
    const currentUser = useMemo(() => {
        try {
            const raw = localStorage.getItem("user")
            return raw ? JSON.parse(raw) : null
        } catch {
            return null
        }
    }, [])
    const [loans, setLoans] = useState<any[]>([])
    const [agents, setAgents] = useState<any[]>([])
    const [search, setSearch] = useState("")
    const [selectedDate, setSelectedDate] = useState(formatDateForInput(new Date()))
    const [refreshing, setRefreshing] = useState(false)
    const [agentFilter, setAgentFilter] = useState("ALL")
    const [typeFilter, setTypeFilter] = useState("ALL")
    const [statusFilter, setStatusFilter] = useState("ACTIVE,OVERDUE")
    const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("ALL")
    const [monthFilter, setMonthFilter] = useState("")
    const [collectionMonths, setCollectionMonths] = useState<any[]>([])
    const [showDueOnly, setShowDueOnly] = useState(false)
    const [showNotCollectedOnly, setShowNotCollectedOnly] = useState(false)
    const [showSlip, setShowSlip] = useState(false)
    const [monthCollections, setMonthCollections] = useState<any[]>([])
    const [gridApi, setGridApi] = useState<any>(null)
    const [pinnedTotals, setPinnedTotals] = useState<any[]>([])
    const [manualTotal, setManualTotal] = useState("")
    const [manualTotalDirty, setManualTotalDirty] = useState(false)
    const [reconciliation, setReconciliation] = useState<any>(null)
    const [savingReconciliation, setSavingReconciliation] = useState(false)
    const token = localStorage.getItem("token")

    useEffect(() => {
        if (currentUser?.role === 'AGENT' && currentUser?.id) {
            setAgentFilter(prev => prev === 'ALL' ? currentUser.id : prev)
        }
    }, [currentUser])

    useEffect(() => {
        fetchLoans()
        fetchCollectionMonths()
    }, [selectedDate, statusFilter, monthFilter])

    useEffect(() => {
        fetchMonthCollections()
    }, [selectedDate])

    useEffect(() => {
        fetchReconciliation()
    }, [selectedDate, agentFilter])

    const fetchMonthCollections = async () => {
        try {
            const dateObj = new Date(selectedDate)
            const year = dateObj.getFullYear()
            const month = dateObj.getMonth()
            const startStr = `${year}-${String(month + 1).padStart(2, '0')}-01`
            const lastDay = new Date(year, month + 1, 0)
            const endStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay.getDate()).padStart(2, '0')}`
            
            const config = { headers: { Authorization: `Bearer ${token}` } }
            const res = await axios.get(`${API_URL}/collections?startDate=${startStr}&endDate=${endStr}`, config)
            setMonthCollections(res.data)
        } catch (e) {
            console.error('Failed to fetch month collections', e)
        }
    }

    const fetchCollectionMonths = async () => {
        try {
            const config = { headers: { Authorization: `Bearer ${token}` } }
            const res = await axios.get(`${API_URL}/collections/months`, config)
            setCollectionMonths(res.data || [])
        } catch (e) {
            console.error('Failed to fetch collection months', e)
        }
    }

    const fetchReconciliation = async () => {
        if (agentFilter === 'ALL') {
            setReconciliation(null)
            setManualTotal("")
            return
        }

        try {
            const config = { headers: { Authorization: `Bearer ${token}` } }
            const res = await axios.get(`${API_URL}/collections/reconciliation?date=${selectedDate}&agentId=${agentFilter}`, config)
            setReconciliation(res.data)
            setManualTotal(res.data?.actualTotal != null ? String(Number(res.data.actualTotal)) : "")
            setManualTotalDirty(false)
        } catch (e) {
            console.error('Failed to fetch reconciliation', e)
            setReconciliation(null)
            setManualTotal("")
            setManualTotalDirty(false)
        }
    }

    const saveReconciliation = async (options?: { silent?: boolean }) => {
        if (agentFilter === 'ALL') {
            if (!options?.silent) alert("Select one agent before saving a daily total.")
            return
        }

        const amount = parseAmountInput(manualTotal)
        if (amount === null || amount < 0) {
            if (!options?.silent) alert("Enter a valid daily total amount.")
            return
        }

        try {
            setSavingReconciliation(true)
            const config = { headers: { Authorization: `Bearer ${token}` } }
            const res = await axios.post(`${API_URL}/collections/reconciliation`, {
                date: selectedDate,
                agentId: agentFilter,
                actualTotal: amount,
            }, config)
            setReconciliation(res.data)
            setManualTotal(String(Number(res.data.actualTotal || amount)))
            setManualTotalDirty(false)
        } catch (e) {
            console.error('Failed to save reconciliation', e)
            if (!options?.silent) alert("Failed to save daily total.")
        } finally {
            setSavingReconciliation(false)
        }
    }

    const saveReconciliationOnBlur = () => {
        const amount = parseAmountInput(manualTotal)
        if (agentFilter === 'ALL' || amount === null || amount < 0) return
        if (!manualTotalDirty) return
        if (reconciliation?.actualTotal != null && Number(reconciliation.actualTotal) === amount) return
        saveReconciliation({ silent: true })
    }

    const fetchLoans = async () => {
        setRefreshing(true)
        try {
            const config = { headers: { Authorization: `Bearer ${token}` } }
            const statusQuery = statusFilter === 'ALL' ? '' : `&status=${statusFilter}`
            const monthQuery = monthFilter ? `&month=${monthFilter}` : ''

            const [loansRes, collectionsRes, usersRes] = await Promise.all([
                axios.get(`${API_URL}/loans?limit=2000${statusQuery}${monthQuery}&effectiveDate=${selectedDate}`, config),
                axios.get(`${API_URL}/collections?date=${selectedDate}&limit=500`, config),
                axios.get(`${API_URL}/auth/users`, config)
            ])

            const loansData = loansRes.data.data || loansRes.data || []
            const collectionsData = collectionsRes.data.data || collectionsRes.data || []
            const usersData = (usersRes.data || []).filter((u: any) => u.role === 'AGENT')
            setAgents(usersData)

            const recMorning: Record<string, number> = {}
            const collectMorning: Record<string, number> = {}
            const recEvening: Record<string, number> = {}
            const collectEvening: Record<string, number> = {}
            const agentNames: Record<string, string> = {}
            const responsibleAgentByLoan: Record<string, string> = {}

            // API returns only the correct IST-day records via ?date=selectedDate.
            // Do NOT re-filter by collectedAt.split('T')[0] — historical Oct-Apr data was
            // imported on Windows/IST so UTC timestamps are one day behind IST calendar dates.
            collectionsData.forEach((c: any) => {
                const amount = Number(c.amount)
                const isAgent = c.collectedBy?.role === 'AGENT'
                const agentName = c.collectedBy?.username || ''
                const responsibleAgentId = c.assignedAgentIdAtCollection || c.collectedById || ''
                if (agentName && !agentNames[c.loanId]) agentNames[c.loanId] = agentName
                if (responsibleAgentId && !responsibleAgentByLoan[c.loanId]) responsibleAgentByLoan[c.loanId] = responsibleAgentId

                if (c.cycle === 'MORNING' || !c.cycle) {
                    if (isAgent) recMorning[c.loanId] = (recMorning[c.loanId] || 0) + amount
                    collectMorning[c.loanId] = (collectMorning[c.loanId] || 0) + amount
                } else if (c.cycle === 'EVENING') {
                    if (isAgent) recEvening[c.loanId] = (recEvening[c.loanId] || 0) + amount
                    collectEvening[c.loanId] = (collectEvening[c.loanId] || 0) + amount
                }
            })

            const today = new Date(selectedDate)
            const dayOfMonth = today.getDate()

            const gridRows = loansData.map((l: any, idx: number) => {
                const mRec = recMorning[l.id] || 0
                const mColl = collectMorning[l.id] || 0
                const eRec = recEvening[l.id] || 0
                const eColl = collectEvening[l.id] || 0
                const total = mColl + eColl
                const demand = Number(l.loanType === 'MONTHLY' || l.loanType === 'RENTAL' || l.loanType === 'CHITFUND'
                    ? l.emiAmount : l.dailyCollection)
                const pending = Math.max(0, demand - total)

                const collDay = l.collectionStartDate || l.emiDueDate || l.rentalDueDate || l.chitDueDate
                const followUp = l.followUpDays || 0
                const isDueToday = l.loanType === 'DAILY' ? true :
                    (collDay && dayOfMonth >= collDay && dayOfMonth <= collDay + followUp)

                return {
                    ...l,
                    sno: idx + 1,
                    customerId: l.customerId,
                    customerCode: l.customer?.customerCode,
                    accountCode: l.accountCode,
                    displayName: displayCustomerName(l.customer?.name),
                    customerName: l.customer?.name,
                    loanAmount: l.principal,
                    loanCategory: l.loanCategory || '-',
                    emi: demand,
                    agentName: l.customer?.effectiveAgent?.username || l.customer?.agent?.username || agentNames[l.id] || '-',
                    agentId: l.customer?.effectiveAgentId || l.customer?.agent?.id || l.customer?.agentId || '',
                    permanentAgentId: l.customer?.agent?.id || l.customer?.agentId || '',
                    responsibleAgentIdToday: responsibleAgentByLoan[l.id] || '',
                    temporaryAssignment: l.customer?.temporaryAssignment || null,
                    recMorning: mRec,
                    morningCollection: mColl,
                    recEvening: eRec,
                    eveningCollection: eColl,
                    totalToday: total,
                    pending: pending,
                    isDueToday,
                    newPayment: 0
                }
            })

            setLoans(gridRows)
        } catch (e) {
            console.error(e)
        } finally {
            setRefreshing(false)
        }
    }

    const onCellValueChanged = useCallback(async (event: CellValueChangedEvent) => {
        const field = event.colDef.field
        const config = { headers: { Authorization: `Bearer ${token}` } }

        try {
            if (field === "morningCollection" && event.newValue !== event.oldValue) {
                await axios.post(`${API_URL}/collections`, {
                    loanId: event.data.id,
                    amount: Number(event.newValue),
                    cycle: 'MORNING',
                    date: selectedDate
                }, config)
                fetchLoans()
                fetchMonthCollections()
            } else if (field === "eveningCollection" && event.newValue !== event.oldValue) {
                await axios.post(`${API_URL}/collections`, {
                    loanId: event.data.id,
                    amount: Number(event.newValue),
                    cycle: 'EVENING',
                    date: selectedDate
                }, config)
                fetchLoans()
                fetchMonthCollections()
            } else if (field === "agentId" && event.newValue !== event.oldValue) {
                const customerId = event.data.customerId
                if (customerId) {
                    await axios.put(`${API_URL}/customers/${customerId}/reassign`, {
                        agentId: event.newValue || null
                    }, config)
                    fetchLoans()
                }
            }
        } catch (e) {
            console.error(e)
            alert("Failed to update")
            fetchLoans()
        }
    }, [token, selectedDate])

    const categoryBaseRows = useMemo(() => {
        return loans.filter(l => {
            if (agentFilter !== 'ALL' && l.agentId !== agentFilter && l.responsibleAgentIdToday !== agentFilter) return false
            
            if (typeFilter !== 'ALL') {
                if (typeFilter === 'LOAN_I') {
                    if (l.loanCategory !== 'I') return false
                } else if (typeFilter === 'LOAN_II') {
                    if (l.loanCategory !== 'II') return false
                } else if (typeFilter === 'LOAN_III') {
                    if (l.loanCategory !== 'III') return false
                } else if (typeFilter === 'LOANS') {
                    if (!['I', 'II', 'III'].includes(l.loanCategory || '')) return false
                } else if (l.loanType !== typeFilter) {
                    return false
                }
            }

            if (showDueOnly && !l.isDueToday) return false
            return true
        })
    }, [loans, agentFilter, typeFilter, showDueOnly])

    const categoryButtonStats = useMemo(() => buildCategorySummaryStats(categoryBaseRows, {
        category: row => row.loanCategory,
        customerId: row => row.customerId,
        status: row => row.status,
        amount: row => row.loanAmount || row.principal,
        balance: row => row.balance,
    }), [categoryBaseRows])

    const gridDataRaw = useMemo(() => {
        return categoryBaseRows.filter(row => {
            if (categoryFilter === "ALL") return true
            return row.loanCategory === categoryFilter
        })
    }, [categoryBaseRows, categoryFilter])

    const categorySummaryStats = useMemo(() => buildCategorySummaryStats(gridDataRaw, {
        category: row => row.loanCategory,
        customerId: row => row.customerId,
        status: row => row.status,
        amount: row => row.loanAmount || row.principal,
        balance: row => row.balance,
    }), [gridDataRaw])

    const collectionStats = useMemo(() => {
        // Count ALL unique customers regardless of emi amount (even ₹0 counts)
        const customersMap = new Map<string, { collected: boolean }>();

        gridDataRaw.forEach(l => {
            const cid = l.customerId;
            if (!cid) return;

            if (!customersMap.has(cid)) {
                customersMap.set(cid, { collected: false });
            }
            
            // If any of the customer's accounts has a collection today, mark as collected
            if (l.totalToday > 0) {
                customersMap.get(cid)!.collected = true;
            }
        });

        let totalCount = 0;
        let collectedCount = 0;
        let notCollectedCount = 0;

        customersMap.forEach(stats => {
            totalCount++;
            if (stats.collected) {
                collectedCount++;
            } else {
                notCollectedCount++;
            }
        });

        return { totalCount, collectedCount, notCollectedCount };
    }, [gridDataRaw])

    const gridData = useMemo(() => {
        const collectedCustomerIds = new Set<string>();
        gridDataRaw.forEach(l => {
            if (l.totalToday > 0) collectedCustomerIds.add(l.customerId);
        });

        return gridDataRaw.filter(l => {
            if (showNotCollectedOnly) {
                if (collectedCustomerIds.has(l.customerId)) return false;
                if (l.emi <= 0) return false;
            }
            
            const searchLower = search.toLowerCase()
            return (
                l.customerName?.toLowerCase().includes(searchLower) ||
                l.customerCode?.toLowerCase().includes(searchLower) ||
                l.id.includes(search)
            )
        })
    }, [gridDataRaw, search, showNotCollectedOnly])

    // Dynamic totals row — recomputes from VISIBLE (post-filter) rows only
    const recomputePinnedTotals = useCallback((api: any) => {
        if (!api) return
        const totals = { loanAmount: 0, emi: 0, recMorning: 0, morningCollection: 0, recEvening: 0, eveningCollection: 0, totalToday: 0, pending: 0, count: 0 }
        api.forEachNodeAfterFilter((node: any) => {
            if (node.rowPinned) return
            const row = node.data
            totals.loanAmount += Number(row.loanAmount || row.principal || 0)
            totals.emi += row.emi || 0
            totals.recMorning += row.recMorning || 0
            totals.morningCollection += row.morningCollection || 0
            totals.recEvening += row.recEvening || 0
            totals.eveningCollection += row.eveningCollection || 0
            totals.totalToday += row.totalToday || 0
            totals.pending += row.pending || 0
            totals.count += 1
        })
        setPinnedTotals([{
            sno: '', customerCode: '', accountCode: '',
            displayName: `TOTAL (${totals.count} loans)`,
            loanCategory: '', agentName: '',
            loanAmount: totals.loanAmount,
            emi: totals.emi,
            recMorning: totals.recMorning,
            morningCollection: totals.morningCollection,
            recEvening: totals.recEvening,
            eveningCollection: totals.eveningCollection,
            totalToday: totals.totalToday,
            pending: totals.pending
        }])
    }, [])

    // Re-trigger totals whenever the visible data changes
    useEffect(() => {
        if (gridApi) recomputePinnedTotals(gridApi)
    }, [gridData, gridApi, recomputePinnedTotals])

    const colDefs: ColDef[] = [
        { 
            field: "sno", 
            headerName: "S.No", 
            width: 85, 
            pinned: 'left', 
            checkboxSelection: true,
            headerCheckboxSelection: true,
            cellStyle: { borderRight: '1px solid #e2e8f0', color: '#94a3b8' } 
        },
        { field: "customerCode", headerName: "CID", width: 95, pinned: 'left', cellStyle: { fontWeight: 'bold', color: '#6366f1', borderRight: '1px solid #e2e8f0' } },
        { field: "accountCode", headerName: "AID", width: 120, pinned: 'left', cellStyle: { color: '#64748b', borderRight: '1px solid #e2e8f0' } },
        {
            field: "displayName", headerName: "Customer", flex: 1, minWidth: 160, filter: 'agTextColumnFilter', pinned: 'left',
            cellStyle: (p: any) => p.data?.sno === '' ? { fontWeight: 'bold', backgroundColor: '#f1f5f9', fontSize: '13px', borderRight: '1px solid #e2e8f0' } : { borderRight: '1px solid #e2e8f0' } as any
        },
        {
            field: "startDate",
            headerName: "Issue Date",
            width: 110,
            valueFormatter: (p: any) => p.data?.sno === '' ? '' : formatDisplayDate(p.value),
            cellStyle: { color: '#475569', borderRight: '1px solid #e2e8f0' }
        },
        {
            field: "endDate",
            headerName: "End Date",
            width: 110,
            valueFormatter: (p: any) => p.data?.sno === '' ? '' : formatDisplayDate(p.value),
            cellStyle: { color: '#475569', borderRight: '1px solid #e2e8f0' }
        },
        {
            field: "loanCategory", headerName: "Cat.", width: 60,
            filter: SelectFilter,
            filterParams: { values: ['-', 'I', 'II', 'III', 'R', 'C'] },
            cellStyle: { textAlign: 'center', fontWeight: 600, borderRight: '1px solid #e2e8f0' }
        },
        {
            field: "agentId",
            headerName: "Agent",
            width: 110,
            filter: SelectFilter,
            filterParams: { values: agents.map(a => a.username) },
            sortable: true,
            editable: (p: any) => p.data?.sno !== '',
            cellEditor: 'agSelectCellEditor',
            cellEditorParams: { values: agents.map(a => a.id) },
            valueFormatter: (p: any) => {
                if (!p.value) return '-'
                const agent = agents.find(a => a.id === p.value)
                return agent?.username || '-'
            },
            cellRenderer: (p: any) => {
                if (!p.value) return '-'
                const agent = agents.find(a => a.id === p.value)
                return agent?.username || '-'
            },
            cellStyle: { color: '#6366f1', borderRight: '1px solid #e2e8f0' }
        },
        {
            field: "status",
            headerName: "Status",
            width: 110,
            filter: SelectFilter,
            filterParams: { values: ['Active & Overdue', 'ACTIVE', 'OVERDUE', 'CLOSED', 'INACTIVE'] },
            cellRenderer: (p: any) => {
                if (!p.value) return ''
                if (p.data?.sno === '') return ''
                const colors: any = {
                    'ACTIVE': 'bg-green-100 text-green-700 border-green-200',
                    'CLOSED': 'bg-slate-100 text-slate-700 border-slate-200',
                    'OVERDUE': 'bg-red-100 text-red-700 border-red-200',
                    'INACTIVE': 'bg-amber-100 text-amber-700 border-amber-200'
                }
                return (
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${colors[p.value] || 'bg-gray-100'}`}>
                        {p.value}
                    </span>
                )
            },
            cellStyle: { borderRight: '1px solid #e2e8f0' }
        },
        {
            field: "loanAmount",
            headerName: "Principal",
            width: 120,
            filter: AmountFilter,
            type: 'numericColumn',
            valueFormatter: (p: any) => p.value != null ? `\u20B9${Number(p.value).toLocaleString('en-IN')}` : '-',
            cellStyle: (p: any) => ({
                fontWeight: 'bold',
                color: '#0f172a',
                borderRight: '1px solid #e2e8f0',
                ...(p.data?.sno === '' ? { backgroundColor: '#f1f5f9', fontSize: '13px' } : {})
            }) as any
        },
        {
            field: "emi",
            headerName: "To Collect (₹)",
            width: 120,
            filter: AmountFilter,
            type: 'numericColumn',
            valueFormatter: (p: any) => `₹${Number(p.value).toFixed(0)}`,
            cellStyle: (p: any) => ({
                fontWeight: 'bold', color: '#0369a1', borderRight: '1px solid #e2e8f0',
                ...(p.data?.sno === '' ? { backgroundColor: '#f1f5f9', fontSize: '13px' } : {})
            }) as any
        },
        {
            field: "recMorning",
            headerName: "Rec (M)",
            width: 90,
            filter: AmountFilter,
            type: 'numericColumn',
            valueFormatter: (p: any) => p.value > 0 ? `₹${Number(p.value).toFixed(0)}` : '-',
            cellStyle: (p: any) => ({ ...(p.value > 0 ? { color: '#64748b' } : { color: '#cbd5e1' }), borderRight: '1px solid #e2e8f0' }) as any
        },
        {
            field: "morningCollection",
            headerName: "Collect (M)",
            width: 110,
            filter: AmountFilter,
            type: 'numericColumn',
            editable: (p: any) => p.data?.sno !== '',
            cellEditor: 'agNumberCellEditor',
            valueFormatter: (p: any) => p.value > 0 ? `₹${Number(p.value).toFixed(0)}` : '-',
            cellStyle: ((p: any) => {
                if (p.data?.sno === '') return { backgroundColor: '#fff7ed', fontWeight: 'bold', color: '#c2410c', fontSize: '13px', borderRight: '1px solid #e2e8f0' }
                return p.value > 0 ? { backgroundColor: '#fff7ed', fontWeight: 'bold', color: '#c2410c', borderRight: '1px solid #e2e8f0' } : { color: '#9ca3af', borderRight: '1px solid #e2e8f0' }
            }) as any
        },
        {
            field: "recEvening",
            headerName: "Rec (E)",
            width: 90,
            filter: AmountFilter,
            type: 'numericColumn',
            valueFormatter: (p: any) => p.value > 0 ? `₹${Number(p.value).toFixed(0)}` : '-',
            cellStyle: (p: any) => ({ ...(p.value > 0 ? { color: '#64748b' } : { color: '#cbd5e1' }), borderRight: '1px solid #e2e8f0' }) as any
        },
        {
            field: "eveningCollection",
            headerName: "Collect (E)",
            width: 110,
            filter: AmountFilter,
            type: 'numericColumn',
            editable: (p: any) => p.data?.sno !== '',
            cellEditor: 'agNumberCellEditor',
            valueFormatter: (p: any) => p.value > 0 ? `₹${Number(p.value).toFixed(0)}` : '-',
            cellStyle: ((p: any) => {
                if (p.data?.sno === '') return { backgroundColor: '#dbeafe', fontWeight: 'bold', color: '#1e40af', fontSize: '13px', borderRight: '1px solid #e2e8f0' }
                return p.value > 0 ? { backgroundColor: '#dbeafe', fontWeight: 'bold', color: '#1e40af', borderRight: '1px solid #e2e8f0' } : { color: '#9ca3af', borderRight: '1px solid #e2e8f0' }
            }) as any
        },
        {
            field: "pending",
            headerName: "Pending",
            width: 100,
            filter: AmountFilter,
            type: 'numericColumn',
            valueFormatter: (p: any) => p.value > 0 ? `₹${Number(p.value).toFixed(0)}` : '-',
            cellStyle: ((p: any) => {
                if (p.data?.sno === '') return { backgroundColor: '#f1f5f9', fontWeight: 'bold', color: '#ef4444', fontSize: '13px', borderRight: '1px solid #e2e8f0' }
                return p.value > 0 ? { color: '#ef4444', fontWeight: 'bold', borderRight: '1px solid #e2e8f0' } : { color: '#cbd5e1', borderRight: '1px solid #e2e8f0' }
            }) as any
        },
        {
            field: "totalToday",
            headerName: "Total",
            width: 100,
            filter: AmountFilter,
            type: 'numericColumn',
            valueFormatter: (p: any) => p.value > 0 ? `₹${Number(p.value).toFixed(0)}` : '-',
            cellStyle: ((p: any) => {
                if (p.data?.sno === '') return { backgroundColor: '#dcfce7', fontWeight: 'bold', color: '#166534', fontSize: '13px' }
                return p.value > 0 ? { backgroundColor: '#dcfce7', fontWeight: 'bold', color: '#166534' } : { color: '#9ca3af' }
            }) as any
        },
    ]

    // Print slip view
    if (showSlip) {
        const slipAgent = agentFilter !== 'ALL' ? agents.find(a => a.id === agentFilter)?.username : 'All Agents'
        const slipData = gridData.filter(l => l.emi > 0)

        return (
            <div className="p-4">
                <div className="flex items-center justify-between mb-4 print:hidden">
                    <Button variant="outline" onClick={() => setShowSlip(false)}>← Back to Collections</Button>
                    <Button onClick={() => window.print()}>
                        <Printer className="mr-2 h-4 w-4" /> Print Slip
                    </Button>
                </div>
                <div className="print:block" id="collection-slip">
                    <style>{`
                        @media print {
                            body * { visibility: hidden; }
                            #collection-slip, #collection-slip * { visibility: visible; }
                            #collection-slip { position: absolute; left: 0; top: 0; width: 100%; }
                            .print\\:hidden { display: none !important; }
                            table { font-size: 11px; border-collapse: collapse; width: 100%; }
                            th, td { border: 1px solid #ccc; padding: 4px 6px; text-align: left; }
                            th { background: #f0f0f0; font-weight: bold; }
                        }
                    `}</style>
                    <div className="text-center mb-4">
                        <h2 className="text-xl font-bold">Chennai Finance - Collection Slip</h2>
                        <p className="text-sm text-gray-600">
                            Date: {new Date(selectedDate).toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                            {slipAgent && ` | Agent: ${slipAgent}`}
                        </p>
                    </div>
                    <table className="w-full border-collapse text-sm">
                        <thead>
                            <tr className="bg-gray-100">
                                <th className="border px-2 py-1 w-10">S.No</th>
                                <th className="border px-2 py-1 w-20">CID</th>
                                <th className="border px-2 py-1 w-24">AID</th>
                                <th className="border px-2 py-1">Customer</th>
                                <th className="border px-2 py-1 w-12">Cat</th>
                                <th className="border px-2 py-1 w-20 text-right">EMI</th>
                                <th className="border px-2 py-1 w-24 text-right">Morning</th>
                                <th className="border px-2 py-1 w-24 text-right">Evening</th>
                                <th className="border px-2 py-1 w-24 text-right">Total</th>
                                <th className="border px-2 py-1 w-24 text-right">Pending</th>
                            </tr>
                        </thead>
                        <tbody>
                            {slipData.map((row, i) => (
                                <tr key={row.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                                    <td className="border px-2 py-1 text-center">{i + 1}</td>
                                    <td className="border px-2 py-1 font-semibold text-indigo-600">{row.customerCode}</td>
                                    <td className="border px-2 py-1 text-slate-500">{row.accountCode}</td>
                                    <td className="border px-2 py-1">{row.displayName}</td>
                                    <td className="border px-2 py-1 text-center">{row.loanCategory}</td>
                                    <td className="border px-2 py-1 text-right font-bold">₹{row.emi?.toFixed(0)}</td>
                                    <td className="border px-2 py-1 text-right">{row.morningCollection > 0 ? `₹${row.morningCollection}` : ''}</td>
                                    <td className="border px-2 py-1 text-right">{row.eveningCollection > 0 ? `₹${row.eveningCollection}` : ''}</td>
                                    <td className="border px-2 py-1 text-right font-bold text-green-700">{row.totalToday > 0 ? `₹${row.totalToday}` : ''}</td>
                                    <td className="border px-2 py-1 text-right text-red-600">{row.pending > 0 ? `₹${row.pending}` : ''}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot>
                            <tr className="bg-gray-200 font-bold">
                                <td colSpan={5} className="border px-2 py-1 text-right">TOTAL ({slipData.length} loans)</td>
                                <td className="border px-2 py-1 text-right">₹{slipData.reduce((s, r) => s + (r.emi || 0), 0).toFixed(0)}</td>
                                <td className="border px-2 py-1 text-right">₹{slipData.reduce((s, r) => s + (r.morningCollection || 0), 0)}</td>
                                <td className="border px-2 py-1 text-right">₹{slipData.reduce((s, r) => s + (r.eveningCollection || 0), 0)}</td>
                                <td className="border px-2 py-1 text-right text-green-700">₹{slipData.reduce((s, r) => s + (r.totalToday || 0), 0)}</td>
                                <td className="border px-2 py-1 text-right text-red-600">₹{slipData.reduce((s, r) => s + (r.pending || 0), 0)}</td>
                            </tr>
                        </tfoot>
                    </table>
                    <div className="mt-8 flex justify-between text-sm text-gray-500 print:block">
                        <div>Agent Signature: _______________</div>
                        <div>Manager Signature: _______________</div>
                    </div>
                </div>
            </div>
        )
    }

    const agentStats = useMemo(() => {
        const dayRows = categoryBaseRows.filter(row => {
            if (categoryFilter === "ALL") return true
            return row.loanCategory === categoryFilter
        })
        const dayTotal = dayRows.reduce((sum, row) => sum + Number(row.totalToday || 0), 0)

        const agentLoanIds = new Set(
            loans
                .filter(row => agentFilter === 'ALL' || row.agentId === agentFilter || row.responsibleAgentIdToday === agentFilter || row.permanentAgentId === agentFilter)
                .map(row => row.id)
        )

        const monthTotal = monthCollections.reduce((sum, collection) => {
            if (agentFilter !== 'ALL') {
                const responsibleAgentId = collection.assignedAgentIdAtCollection || collection.assignedAgentAtCollection?.id || collection.collectedById
                if (responsibleAgentId !== agentFilter && !agentLoanIds.has(collection.loanId)) return sum
            }

            return sum + Number(collection.amount || 0)
        }, 0)

        return { monthTotal, dayTotal }
    }, [categoryBaseRows, categoryFilter, monthCollections, agentFilter, loans])

    const savedActualTotal = reconciliation?.actualTotal != null ? Number(reconciliation.actualTotal) : null
    const savedDifference = savedActualTotal != null ? savedActualTotal - agentStats.dayTotal : null
    const draftHasValue = manualTotal.trim().length > 0
    const draftAmount = parseAmountInput(manualTotal)
    const draftDifference = draftAmount != null ? draftAmount - agentStats.dayTotal : null
    const hasUnsavedDraft = manualTotalDirty && draftHasValue

    return (
        <div className="space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">Daily Collections</h2>
                    <p className="text-muted-foreground">Record Morning and Evening payments.</p>
                </div>
                <div className="flex items-center gap-2 flex-wrap justify-end">
                    {/* Date & Month Combined Block */}
                    <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden bg-white shadow-sm hover:border-slate-300 transition-colors">
                        <div className="flex items-center gap-1.5 px-3 h-9 bg-slate-50 border-r border-slate-200 text-slate-700">
                            <Calendar className="h-4 w-4 text-slate-400" />
                            <input
                                type="date"
                                value={selectedDate}
                                onChange={e => setSelectedDate(e.target.value)}
                                max={formatDateForInput(new Date())}
                                className="border-none bg-transparent text-sm font-medium outline-none text-slate-700 w-[120px]"
                            />
                        </div>
                        <select
                            className="h-9 items-center bg-white px-2 text-sm font-medium text-slate-600 outline-none cursor-pointer w-44 hover:bg-slate-50"
                            value={monthFilter}
                            onChange={e => setMonthFilter(e.target.value)}
                        >
                            <option value="">All Issue Months</option>
                            {collectionMonths.map(m => {
                                const [yr, mn] = m.month.split('-')
                                const label = new Date(Number(yr), Number(mn) - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' })
                                return <option key={m.month} value={m.month}>{label}</option>
                            })}
                        </select>
                    </div>

                    {/* Filters Row */}
                    <div className="flex items-center border border-slate-200 rounded-lg bg-white shadow-sm divide-x divide-slate-200">
                        <select
                            className="h-9 items-center bg-transparent px-3 text-sm font-medium text-slate-700 outline-none cursor-pointer hover:bg-slate-50"
                            value={statusFilter}
                            onChange={e => setStatusFilter(e.target.value)}
                        >
                            <option value="ALL">All Status</option>
                            <option value="ACTIVE,OVERDUE">Active & Overdue</option>
                            <option value="ACTIVE">Active Only</option>
                            <option value="CLOSED">Closed</option>
                            <option value="INACTIVE">Inactive</option>
                        </select>
                        <select
                            className="h-9 items-center bg-transparent px-3 text-sm font-medium text-slate-700 outline-none cursor-pointer hover:bg-slate-50"
                            value={agentFilter}
                            onChange={e => setAgentFilter(e.target.value)}
                        >
                            <option value="ALL">All Agents</option>
                            {agents.map(a => <option key={a.id} value={a.id}>{a.username}</option>)}
                        </select>
                        <select
                            className="h-9 items-center bg-transparent px-3 text-sm font-medium text-slate-700 outline-none cursor-pointer hover:bg-slate-50 rounded-r-lg"
                            value={typeFilter}
                            onChange={e => setTypeFilter(e.target.value)}
                        >
                            <option value="ALL">All Products</option>
                            <option value="LOANS">All Loans</option>
                            <option value="RENTAL">Rental</option>
                            <option value="CHITFUND">Chit Fund</option>
                        </select>
                    </div>

                    <div className="flex items-center gap-2">
                        <Button
                            variant={showDueOnly ? "default" : "outline"}
                            size="sm"
                            onClick={() => setShowDueOnly(!showDueOnly)}
                            className="gap-1.5 h-9 shadow-sm"
                        >
                            <Filter className="h-3.5 w-3.5" />
                            Due Today
                        </Button>
                        <Button
                            variant={showNotCollectedOnly ? "destructive" : "outline"}
                            size="sm"
                            onClick={() => setShowNotCollectedOnly(!showNotCollectedOnly)}
                            className={`gap-1.5 h-9 shadow-sm ${showNotCollectedOnly ? 'bg-red-500 hover:bg-red-600' : 'text-slate-600'}`}
                        >
                            <Filter className="h-3.5 w-3.5" />
                            Not Collected
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setShowSlip(true)} className="gap-1.5 h-9 shadow-sm text-slate-600">
                            <Printer className="h-3.5 w-3.5" /> Slip
                        </Button>
                        <Button onClick={() => fetchLoans()} variant="default" size="sm" disabled={refreshing} className="gap-1.5 h-9 shadow-sm bg-indigo-600 hover:bg-indigo-700 text-white">
                            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                            Sync
                        </Button>
                    </div>
                </div>
            </div>

            <CategorySummary
                value={categoryFilter}
                onChange={setCategoryFilter}
                stats={categorySummaryStats}
                countStats={categoryButtonStats}
                title="Collections Category Filter"
            />

            {/* Agent Summary Banner */}
            <div className="flex flex-col gap-3 rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-blue-50 p-4 mb-2 shadow-sm">
                <div className="flex items-center gap-6">
                    <div className="flex items-center gap-4 border-r border-indigo-200 pr-8 min-w-[200px]">
                        <div className="bg-indigo-100 p-2.5 rounded-full text-indigo-700">
                            <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                        </div>
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-widest text-indigo-500">Selected Agent</p>
                            <p className="text-base font-black text-indigo-950 truncate">
                                {agentFilter === 'ALL' ? 'All Agents' : agents.find(a => a.id === agentFilter)?.username || 'Unknown'}
                            </p>
                        </div>
                    </div>
                    
                    <div className="flex flex-1 items-center justify-around border-r border-indigo-200 pr-4">
                        <div className="text-center">
                            <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500 mb-0.5">Day Collection</p>
                            <p className="text-2xl font-extrabold text-emerald-600">₹{agentStats.dayTotal.toLocaleString('en-IN')}</p>
                        </div>
                        <div className="h-10 w-px bg-indigo-200"></div>
                        <div className="text-center">
                            <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500 mb-0.5">Month Collection</p>
                            <p className="text-2xl font-extrabold text-blue-700">₹{agentStats.monthTotal.toLocaleString('en-IN')}</p>
                        </div>
                    </div>

                    <div className="flex items-center gap-4 pl-2 min-w-[300px]">
                        <div className="flex-1 bg-white/60 rounded-lg p-2 border border-indigo-100 text-center">
                            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Total</p>
                            <p className="text-lg font-black text-slate-800">{collectionStats.totalCount}</p>
                        </div>
                        <div className="flex-1 bg-emerald-50/80 rounded-lg p-2 border border-emerald-100 text-center">
                            <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-600">Collected</p>
                            <p className="text-lg font-black text-emerald-700">{collectionStats.collectedCount}</p>
                        </div>
                        <div className="flex-1 bg-red-50/80 rounded-lg p-2 border border-red-100 text-center">
                            <p className="text-[10px] font-bold uppercase tracking-widest text-red-600">Pending</p>
                            <p className="text-lg font-black text-red-700">{collectionStats.notCollectedCount}</p>
                        </div>
                    </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/70 bg-white/80 px-3 py-2">
                    <div className="min-w-[190px]">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Paper Total Check</p>
                        <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
                            {new Date(selectedDate).toLocaleDateString('en-IN')} daily closing total.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="min-w-[120px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-right">
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">System Total</p>
                            <p className="text-base font-black text-emerald-700">{`\u20B9${agentStats.dayTotal.toLocaleString('en-IN')}`}</p>
                        </div>
                        <div className="flex h-12 items-center overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
                            <span className="border-r border-slate-200 bg-slate-50 px-3 text-[11px] font-black uppercase tracking-widest text-slate-500">Daily Total</span>
                            <input
                                type="text"
                                inputMode="numeric"
                                value={manualTotal}
                                disabled={agentFilter === 'ALL'}
                                onChange={event => {
                                    setManualTotal(event.target.value)
                                    setManualTotalDirty(true)
                                }}
                                onBlur={saveReconciliationOnBlur}
                                onKeyDown={event => {
                                    if (event.key === 'Enter') saveReconciliation()
                                }}
                                placeholder="Enter"
                                className="h-full w-28 border-none bg-white px-3 text-right text-base font-black text-slate-900 outline-none disabled:bg-slate-50 disabled:text-slate-400"
                            />
                        </div>
                        <Button
                            type="button"
                            onClick={() => saveReconciliation()}
                            disabled={savingReconciliation || agentFilter === 'ALL'}
                            className="h-12 gap-2 bg-indigo-600 px-3 font-bold hover:bg-indigo-700"
                        >
                            {savingReconciliation ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                            Update
                        </Button>
                        {agentFilter === 'ALL' ? (
                            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-700">
                                Select one agent
                            </div>
                        ) : hasUnsavedDraft ? (
                            <div className="inline-flex h-12 items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 text-sm font-black text-amber-700">
                                <Save className="h-5 w-5" />
                                {draftAmount == null || draftAmount < 0 ? 'Invalid amount' : draftDifference === 0 ? 'Not saved' : `Unsaved difference \u20B9${Math.abs(Number(draftDifference || 0)).toLocaleString('en-IN')}` }
                            </div>
                        ) : savedActualTotal == null ? (
                            <div className="inline-flex h-12 items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 text-sm font-black text-red-700">
                                <XCircle className="h-5 w-5" />
                                Not updated
                            </div>
                        ) : (savedDifference === 0 ? (
                            <div className="inline-flex h-12 items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-sm font-black text-emerald-700">
                                <CheckCircle2 className="h-5 w-5" />
                                Updated
                            </div>
                        ) : (
                            <div className="inline-flex h-12 items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 text-sm font-black text-red-700">
                                <XCircle className="h-5 w-5" />
                                Saved difference {`\u20B9${Math.abs(Number(savedDifference || 0)).toLocaleString('en-IN')}`}
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Collection Grid */}
            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                {/* Sub-toolbar */}
                <div className="px-4 py-3 flex items-center justify-between border-b bg-white">
                    <div className="flex items-center gap-4">
                        <h3 className="font-semibold text-slate-800">
                            Collection Sheet — {new Date(selectedDate).toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                        </h3>
                        {showDueOnly && <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full">Due Today Only</span>}
                        <span className="text-xs bg-slate-100 text-slate-600 font-semibold px-2 py-0.5 rounded-full">{gridData.length} Loans</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <p className="text-xs text-slate-400">Click Collect (M) or Collect (E) cells to record payment</p>
                        <div className="flex items-center border rounded-lg overflow-hidden bg-slate-50 h-9">
                            <div className="flex items-center px-3 h-full bg-white min-w-[220px]">
                                <Search className="h-4 w-4 text-slate-400 mr-2" />
                                <input
                                    type="text"
                                    placeholder="Search by name..."
                                    className="border-none bg-transparent text-sm w-full outline-none text-slate-800 placeholder:text-slate-400"
                                    value={search}
                                    onChange={e => setSearch(e.target.value)}
                                />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="ag-theme-quartz" style={{ height: 600, width: '100%' }}>
                    <AgGridReact
                        rowData={gridData}
                        columnDefs={colDefs}
                        pinnedBottomRowData={pinnedTotals}
                        pagination={true}
                        paginationPageSize={100}
                        paginationPageSizeSelector={[100, 200, 500]}
                        onCellValueChanged={onCellValueChanged}
                        stopEditingWhenCellsLoseFocus={true}
                        rowSelection="multiple"
                        rowHeight={35}
                        headerHeight={40}
                        getRowId={(params) => params.data.id || params.data.sno}
                        onGridReady={(e) => { setGridApi(e.api); recomputePinnedTotals(e.api); fitGridColumns(e.api) }}
                        onFirstDataRendered={(e) => fitGridColumns(e.api)}
                        onGridSizeChanged={(e) => fitGridColumns(e.api)}
                        onFilterChanged={(e) => recomputePinnedTotals(e.api)}
                        onRowDataUpdated={(e) => recomputePinnedTotals(e.api)}
                        defaultColDef={{
                            sortable: true,
                            resizable: true,
                            filter: 'agTextColumnFilter',
                            floatingFilter: false,
                            minWidth: 60
                        }}
                        getRowStyle={((params: any) => {
                            if (params.node.rowPinned) return { backgroundColor: '#f8fafc', fontWeight: 'bold', borderTop: '2px solid #e2e8f0' }
                            if (params.data?.isDueToday === false) return { opacity: '0.45' }
                            return undefined
                        }) as any}
                    />
                </div>
            </div>
        </div>
    )
}


