import { useState, useEffect, useCallback, useMemo } from "react"
import axios from "axios"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Search, Calendar, RefreshCw, Printer, Filter } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { AgGridReact } from 'ag-grid-react'
import { ModuleRegistry, AllCommunityModule } from 'ag-grid-community'
import type { ColDef, CellValueChangedEvent } from 'ag-grid-community'
import "ag-grid-community/styles/ag-grid.css"
import "ag-grid-community/styles/ag-theme-quartz.css"

ModuleRegistry.registerModules([AllCommunityModule])

import { API_URL } from "@/lib/config"

const formatDateForInput = (date: Date) => date.toISOString().split('T')[0]

export default function Collections() {
    const [loans, setLoans] = useState<any[]>([])
    const [agents, setAgents] = useState<any[]>([])
    const [search, setSearch] = useState("")
    const [selectedDate, setSelectedDate] = useState(formatDateForInput(new Date()))
    const [refreshing, setRefreshing] = useState(false)
    const [agentFilter, setAgentFilter] = useState("ALL")
    const [typeFilter, setTypeFilter] = useState("LOANS")
    const [showDueOnly, setShowDueOnly] = useState(false)
    const [showSlip, setShowSlip] = useState(false)
    const token = localStorage.getItem("token")

    useEffect(() => {
        fetchLoans()
    }, [selectedDate])

    const fetchLoans = async () => {
        setRefreshing(true)
        try {
            const config = { headers: { Authorization: `Bearer ${token}` } }

            const [loansRes, collectionsRes, usersRes] = await Promise.all([
                axios.get(`${API_URL}/loans?status=ACTIVE,OVERDUE&limit=500`, config),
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

            collectionsData.forEach((c: any) => {
                const collectionDate = c.collectedAt ? c.collectedAt.split('T')[0] : ''
                if (collectionDate === selectedDate) {
                    const amount = Number(c.amount)
                    const isAgent = c.collectedBy?.role === 'AGENT'
                    const agentName = c.collectedBy?.username || ''
                    if (agentName && !agentNames[c.loanId]) agentNames[c.loanId] = agentName

                    if (c.cycle === 'MORNING' || !c.cycle) {
                        if (isAgent) recMorning[c.loanId] = (recMorning[c.loanId] || 0) + amount
                        collectMorning[c.loanId] = (collectMorning[c.loanId] || 0) + amount
                    } else if (c.cycle === 'EVENING') {
                        if (isAgent) recEvening[c.loanId] = (recEvening[c.loanId] || 0) + amount
                        collectEvening[c.loanId] = (collectEvening[c.loanId] || 0) + amount
                    }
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

                // Check if due today based on collection schedule
                const collDay = l.collectionStartDate || l.emiDueDate || l.rentalDueDate || l.chitDueDate
                const followUp = l.followUpDays || 0
                const isDueToday = l.loanType === 'DAILY' ? true :
                    (collDay && dayOfMonth >= collDay && dayOfMonth <= collDay + followUp)

                return {
                    ...l,
                    sno: idx + 1,
                    customerCode: l.customer?.customerCode,
                    accountCode: l.accountCode,
                    displayName: l.customer?.name,
                    customerName: l.customer?.name,
                    loanAmount: l.principal,
                    loanCategory: l.loanCategory || '-',
                    emi: demand,
                    agentName: l.customer?.agent?.username || agentNames[l.id] || '-',
                    agentId: l.customer?.agent?.id || l.customer?.agentId || '',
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
            } else if (field === "eveningCollection" && event.newValue !== event.oldValue) {
                await axios.post(`${API_URL}/collections`, {
                    loanId: event.data.id,
                    amount: Number(event.newValue),
                    cycle: 'EVENING',
                    date: selectedDate
                }, config)
                fetchLoans()
            }
        } catch (e) {
            console.error(e)
            alert("Failed to update collection")
            fetchLoans()
        }
    }, [token, selectedDate])

    // Filtered data
    const gridData = useMemo(() => {
        return loans.filter(l => {
            if (agentFilter !== 'ALL' && l.agentId !== agentFilter) return false
            if (typeFilter === 'LOANS') {
                if (!['I', 'II', 'III'].includes(l.loanCategory || '')) return false
            } else if (typeFilter !== 'ALL' && l.loanType !== typeFilter) {
                return false
            }
            if (showDueOnly && !l.isDueToday) return false
            const searchLower = search.toLowerCase()
            return (
                l.customerName?.toLowerCase().includes(searchLower) ||
                l.customerCode?.toLowerCase().includes(searchLower) ||
                l.id.includes(search)
            )
        })
    }, [loans, agentFilter, typeFilter, showDueOnly, search])

    // Dynamic totals row
    const pinnedBottomRowData = useMemo(() => {
        if (gridData.length === 0) return []
        const totals = gridData.reduce((acc, row) => ({
            emi: acc.emi + (row.emi || 0),
            recMorning: acc.recMorning + (row.recMorning || 0),
            morningCollection: acc.morningCollection + (row.morningCollection || 0),
            recEvening: acc.recEvening + (row.recEvening || 0),
            eveningCollection: acc.eveningCollection + (row.eveningCollection || 0),
            totalToday: acc.totalToday + (row.totalToday || 0),
            pending: acc.pending + (row.pending || 0),
        }), { emi: 0, recMorning: 0, morningCollection: 0, recEvening: 0, eveningCollection: 0, totalToday: 0, pending: 0 })

        return [{
            sno: '',
            customerCode: '',
            accountCode: '',
            displayName: `TOTAL (${gridData.length} loans)`,
            loanCategory: '',
            agentName: '',
            ...totals,
        }]
    }, [gridData])

    const colDefs: ColDef[] = [
        { field: "sno", headerName: "S.No", width: 60, pinned: 'left' },
        { field: "customerCode", headerName: "CID", width: 90, pinned: 'left', cellStyle: { fontWeight: 'bold', color: '#6366f1' } },
        { field: "accountCode", headerName: "AID", width: 120, pinned: 'left', cellStyle: { color: '#64748b' } },
        {
            field: "displayName", headerName: "Customer", flex: 1, filter: true, pinned: 'left',
            cellStyle: (p: any) => p.data?.sno === '' ? { fontWeight: 'bold', backgroundColor: '#f1f5f9', fontSize: '13px' } : {} as any
        },
        { field: "loanCategory", headerName: "Cat.", width: 55 },
        { field: "agentName", headerName: "Agent", width: 100, filter: true, sortable: true, cellStyle: { color: '#6366f1' } },
        {
            field: "emi",
            headerName: "EMI",
            width: 90,
            valueFormatter: (p: any) => `₹${Number(p.value).toFixed(0)}`,
            cellStyle: (p: any) => ({
                fontWeight: 'bold', color: '#0369a1',
                ...(p.data?.sno === '' ? { backgroundColor: '#f1f5f9', fontSize: '13px' } : {})
            }) as any
        },
        {
            field: "recMorning",
            headerName: "Rec (M)",
            width: 90,
            valueFormatter: (p: any) => p.value > 0 ? `₹${Number(p.value).toFixed(0)}` : '-',
            cellStyle: (p: any) => (p.value > 0 ? { color: '#64748b' } : { color: '#cbd5e1' }) as any
        },
        {
            field: "morningCollection",
            headerName: "Collect (M)",
            width: 100,
            editable: (p: any) => p.data?.sno !== '',
            cellEditor: 'agNumberCellEditor',
            valueFormatter: (p: any) => p.value > 0 ? `₹${Number(p.value).toFixed(0)}` : '-',
            cellStyle: ((p: any) => {
                if (p.data?.sno === '') return { backgroundColor: '#f1f5f9', fontWeight: 'bold', color: '#c2410c', fontSize: '13px' }
                return p.value > 0 ? { backgroundColor: '#fff7ed', fontWeight: 'bold', color: '#c2410c' } : { color: '#9ca3af' }
            }) as any
        },
        {
            field: "recEvening",
            headerName: "Rec (E)",
            width: 90,
            valueFormatter: (p: any) => p.value > 0 ? `₹${Number(p.value).toFixed(0)}` : '-',
            cellStyle: (p: any) => (p.value > 0 ? { color: '#64748b' } : { color: '#cbd5e1' }) as any
        },
        {
            field: "eveningCollection",
            headerName: "Collect (E)",
            width: 100,
            editable: (p: any) => p.data?.sno !== '',
            cellEditor: 'agNumberCellEditor',
            valueFormatter: (p: any) => p.value > 0 ? `₹${Number(p.value).toFixed(0)}` : '-',
            cellStyle: ((p: any) => {
                if (p.data?.sno === '') return { backgroundColor: '#f1f5f9', fontWeight: 'bold', color: '#1e40af', fontSize: '13px' }
                return p.value > 0 ? { backgroundColor: '#dbeafe', fontWeight: 'bold', color: '#1e40af' } : { color: '#9ca3af' }
            }) as any
        },
        {
            field: "pending",
            headerName: "Pending",
            width: 100,
            valueFormatter: (p: any) => p.value > 0 ? `₹${Number(p.value).toFixed(0)}` : '-',
            cellStyle: ((p: any) => {
                if (p.data?.sno === '') return { backgroundColor: '#f1f5f9', fontWeight: 'bold', color: '#ef4444', fontSize: '13px' }
                return p.value > 0 ? { color: '#ef4444', fontWeight: 'bold' } : { color: '#cbd5e1' }
            }) as any
        },
        {
            field: "totalToday",
            headerName: "Total",
            width: 100,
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

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">Daily Collections</h2>
                    <p className="text-muted-foreground">Record Morning and Evening payments.</p>
                </div>
                <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-muted-foreground" />
                        <Input
                            type="date"
                            value={selectedDate}
                            onChange={e => setSelectedDate(e.target.value)}
                            max={formatDateForInput(new Date())}
                            className="w-40"
                        />
                    </div>
                    <select
                        className="flex h-9 items-center rounded-md border border-input bg-background px-3 py-1 text-sm"
                        value={agentFilter}
                        onChange={e => setAgentFilter(e.target.value)}
                    >
                        <option value="ALL">All Agents</option>
                        {agents.map(a => (
                            <option key={a.id} value={a.id}>{a.username}</option>
                        ))}
                    </select>
                    <select
                        className="flex h-9 items-center rounded-md border border-input bg-background px-3 py-1 text-sm"
                        value={typeFilter}
                        onChange={e => setTypeFilter(e.target.value)}
                    >
                        <option value="ALL">All Products</option>
                        <option value="LOANS">Loans (I, II, III)</option>
                        <option value="RENTAL">Rental</option>
                        <option value="CHITFUND">Chit Fund</option>
                    </select>
                    <Button
                        variant={showDueOnly ? "default" : "outline"}
                        size="sm"
                        onClick={() => setShowDueOnly(!showDueOnly)}
                        className="gap-1"
                    >
                        <Filter className="h-3 w-3" />
                        Due Today
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setShowSlip(true)} className="gap-1">
                        <Printer className="h-3 w-3" /> Slip
                    </Button>
                    <Button onClick={() => fetchLoans()} variant="outline" size="sm" disabled={refreshing} className="gap-2">
                        <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                        Sync
                    </Button>
                </div>
            </div>

            <Card>
                <CardHeader>
                    <div className="flex items-center justify-between">
                        <div>
                            <CardTitle>Collection Sheet - {new Date(selectedDate).toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</CardTitle>
                            <CardDescription>
                                Edit "Morning" or "Evening" columns directly to record payments.
                                {showDueOnly && <span className="ml-2 text-blue-600 font-medium">• Showing due today only</span>}
                            </CardDescription>
                        </div>
                        <div className="relative w-72">
                            <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input placeholder="Search by name..." className="pl-8" value={search} onChange={e => setSearch(e.target.value)} />
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="ag-theme-quartz" style={{ height: 600, width: '100%' }}>
                        <AgGridReact
                            rowData={gridData}
                            columnDefs={colDefs}
                            pinnedBottomRowData={pinnedBottomRowData}
                            pagination={true}
                            paginationPageSize={50}
                            onCellValueChanged={onCellValueChanged}
                            stopEditingWhenCellsLoseFocus={true}
                            getRowStyle={((params: any) => {
                                if (params.node.rowPinned) return { backgroundColor: '#f1f5f9', fontWeight: 'bold' }
                                if (params.data?.isDueToday === false) return { opacity: '0.5' }
                                return undefined
                            }) as any}
                        />
                    </div>
                </CardContent>
            </Card>
        </div>
    )
}
