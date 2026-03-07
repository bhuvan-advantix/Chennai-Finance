import { useState, useEffect } from "react"
import { useOutletContext } from "react-router-dom"
import axios from "axios"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AgGridReact } from 'ag-grid-react'
import { ModuleRegistry, AllCommunityModule, ClientSideRowModelModule, CsvExportModule } from 'ag-grid-community'
import type { ColDef } from 'ag-grid-community'
import { Download, Loader2, PanelLeft } from "lucide-react"
import "ag-grid-community/styles/ag-grid.css"
import "ag-grid-community/styles/ag-theme-quartz.css"

ModuleRegistry.registerModules([AllCommunityModule, ClientSideRowModelModule, CsvExportModule])

import { API_URL } from "@/lib/config"

type ReportTab = "loan-summary" | "statement" | "monthly" | "yearly" | "good-customers" | "bad-customers" | "agent-collection" | "gap-report"

export default function Reports() {
    const { isSidebarOpen, setIsSidebarOpen } = useOutletContext<any>()
    const [loading, setLoading] = useState(false)
    const [gridApi, setGridApi] = useState<any>(null)
    const [activeTab, setActiveTab] = useState<ReportTab>("loan-summary")
    const [data, setData] = useState<any[]>([])

    // Filters
    const [month, setMonth] = useState(new Date().toISOString().slice(0, 7))
    const [year, setYear] = useState(new Date().getFullYear().toString())
    const [statusFilter, setStatusFilter] = useState("ALL")
    const [agentFilter, setAgentFilter] = useState("ALL")
    const [agents, setAgents] = useState<any[]>([])

    const token = localStorage.getItem("token")

    useEffect(() => {
        fetchReportData()
    }, [activeTab, month, year, statusFilter, agentFilter])

    const fetchReportData = async () => {
        try {
            setLoading(true)
            const config = { headers: { Authorization: `Bearer ${token}` } }

            if (activeTab === "loan-summary") {
                const loansRes = await axios.get(`${API_URL}/loans?limit=1000`, config)
                const loansData = loansRes.data.data || loansRes.data || []

                const monthStart = `${month}-01`
                const monthEnd = `${month}-31`
                const collectionsRes = await axios.get(`${API_URL}/collections?startDate=${monthStart}&endDate=${monthEnd}&limit=5000`, config)
                const collectionsData = collectionsRes.data.data || collectionsRes.data || []

                const monthlyCollections: Record<string, number> = {}
                const monthlyMorning: Record<string, number> = {}
                const monthlyEvening: Record<string, number> = {}

                collectionsData.forEach((c: any) => {
                    monthlyCollections[c.loanId] = (monthlyCollections[c.loanId] || 0) + Number(c.amount)
                    if (c.cycle === 'MORNING' || !c.cycle) {
                        monthlyMorning[c.loanId] = (monthlyMorning[c.loanId] || 0) + Number(c.amount)
                    } else if (c.cycle === 'EVENING') {
                        monthlyEvening[c.loanId] = (monthlyEvening[c.loanId] || 0) + Number(c.amount)
                    }
                })

                let filteredLoans = loansData
                if (statusFilter !== 'ALL') filteredLoans = loansData.filter((l: any) => l.status === statusFilter)

                setData(filteredLoans.map((l: any, i: number) => ({
                    sno: i + 1,
                    customerCode: l.customer?.customerCode,
                    accountCode: l.accountCode,
                    name: l.customer?.name,
                    loanType: l.loanType,
                    category: l.loanCategory || l.customer?.category,
                    issueDate: l.startDate || null,
                    amount: Number(l.principal),
                    openingBalance: Number(l.totalAmount),
                    monthCollection: monthlyCollections[l.id] || 0,
                    morningCollection: monthlyMorning[l.id] || 0,
                    eveningCollection: monthlyEvening[l.id] || 0,
                    closingBalance: Number(l.balance),
                    status: l.status
                })))

            } else if (activeTab === "statement") {
                const loansRes = await axios.get(`${API_URL}/loans?limit=1000`, config)
                const loansData = loansRes.data.data || loansRes.data || []
                const monthStart = `${month}-01`
                const monthEnd = `${month}-31`
                const collectionsRes = await axios.get(`${API_URL}/collections?startDate=${monthStart}&endDate=${monthEnd}&limit=5000`, config)
                const collectionsData = collectionsRes.data.data || collectionsRes.data || []
                const daysInMonth = new Date(Number(month.split('-')[0]), Number(month.split('-')[1]), 0).getDate()

                const collectionMap: Record<string, Record<number, number>> = {}
                collectionsData.forEach((c: any) => {
                    const day = new Date(c.collectedAt).getDate()
                    if (!collectionMap[c.loanId]) collectionMap[c.loanId] = {}
                    collectionMap[c.loanId][day] = (collectionMap[c.loanId][day] || 0) + Number(c.amount)
                })

                setData(loansData.map((l: any, i: number) => {
                    const row: any = {
                        sno: i + 1, customerCode: l.customer?.customerCode, accountCode: l.accountCode,
                        name: l.customer?.name, loanStartDate: l.startDate || null,
                        loanAmount: Number(l.principal), loanClosingDate: l.endDate || null,
                        balance: Number(l.balance), totalAmountReceived: 0
                    }
                    for (let d = 1; d <= daysInMonth; d++) {
                        const dayAmount = collectionMap[l.id]?.[d] || 0
                        row[`d${d}`] = dayAmount > 0 ? dayAmount : ''
                        row.totalAmountReceived += dayAmount
                    }
                    row.balanceAmountReceivable = Number(l.balance) - row.totalAmountReceived
                    row.remarks = ''
                    return row
                }))

            } else if (activeTab === "monthly") {
                const loansRes = await axios.get(`${API_URL}/loans?limit=1000`, config)
                const loansData = loansRes.data.data || loansRes.data || []
                const monthStart = `${month}-01`
                const monthEnd = `${month}-31`
                const collectionsRes = await axios.get(`${API_URL}/collections?startDate=${monthStart}&endDate=${monthEnd}&limit=5000`, config)
                const collectionsData = collectionsRes.data.data || collectionsRes.data || []

                const totals: Record<string, number> = {}
                collectionsData.forEach((c: any) => { totals[c.loanId] = (totals[c.loanId] || 0) + Number(c.amount) })

                setData(loansData.map((l: any, i: number) => ({
                    sno: i + 1, customerCode: l.customer?.customerCode, accountCode: l.accountCode,
                    name: l.customer?.name, loanType: l.loanType,
                    principal: Number(l.principal),
                    emi: Number(l.loanType === 'MONTHLY' || l.loanType === 'RENTAL' || l.loanType === 'CHITFUND' ? l.emiAmount : l.dailyCollection),
                    monthTotal: totals[l.id] || 0, balance: Number(l.balance), status: l.status
                })))

            } else if (activeTab === "yearly") {
                const loansRes = await axios.get(`${API_URL}/loans?limit=1000`, config)
                const loansData = loansRes.data.data || loansRes.data || []
                const yearStart = `${year}-01-01`
                const yearEnd = `${year}-12-31`
                const collectionsRes = await axios.get(`${API_URL}/collections?startDate=${yearStart}&endDate=${yearEnd}&limit=10000`, config)
                const collectionsData = collectionsRes.data.data || collectionsRes.data || []

                const monthlyMap: Record<string, Record<number, number>> = {}
                collectionsData.forEach((c: any) => {
                    const m = new Date(c.collectedAt).getMonth() + 1
                    if (!monthlyMap[c.loanId]) monthlyMap[c.loanId] = {}
                    monthlyMap[c.loanId][m] = (monthlyMap[c.loanId][m] || 0) + Number(c.amount)
                })

                setData(loansData.map((l: any, i: number) => {
                    const row: any = {
                        sno: i + 1, customerCode: l.customer?.customerCode, accountCode: l.accountCode,
                        name: l.customer?.name, principal: Number(l.principal), yearTotal: 0
                    }
                    for (let m = 1; m <= 12; m++) {
                        const mTotal = monthlyMap[l.id]?.[m] || 0
                        row[`m${m}`] = mTotal > 0 ? mTotal : ''
                        row.yearTotal += mTotal
                    }
                    return row
                }))

            } else if (activeTab === "good-customers") {
                // Good Customers: On-time payers with consistent collection history
                const loansRes = await axios.get(`${API_URL}/loans?limit=1000`, config)
                const loansData = loansRes.data.data || loansRes.data || []
                const monthStart = `${month}-01`
                const monthEnd = `${month}-31`
                const collectionsRes = await axios.get(`${API_URL}/collections?startDate=${monthStart}&endDate=${monthEnd}&limit=5000`, config)
                const collectionsData = collectionsRes.data.data || collectionsRes.data || []

                const collectionsByLoan: Record<string, { total: number; count: number }> = {}
                collectionsData.forEach((c: any) => {
                    if (!collectionsByLoan[c.loanId]) collectionsByLoan[c.loanId] = { total: 0, count: 0 }
                    collectionsByLoan[c.loanId].total += Number(c.amount)
                    collectionsByLoan[c.loanId].count++
                })

                const daysInMonth = new Date(Number(month.split('-')[0]), Number(month.split('-')[1]), 0).getDate()

                const rows = loansData
                    .filter((l: any) => l.status === 'ACTIVE')
                    .map((l: any) => {
                        const collInfo = collectionsByLoan[l.id] || { total: 0, count: 0 }
                        const emi = Number(l.loanType === 'MONTHLY' || l.loanType === 'RENTAL' || l.loanType === 'CHITFUND' ? l.emiAmount : l.dailyCollection)
                        const expectedDays = l.loanType === 'DAILY' ? daysInMonth : 1
                        const expected = emi * expectedDays
                        const collectionRate = expected > 0 ? (collInfo.total / expected) * 100 : 0
                        return {
                            customerCode: l.customer?.customerCode,
                            accountCode: l.accountCode,
                            name: l.customer?.name,
                            loanType: l.loanType,
                            category: l.loanCategory || '-',
                            emi,
                            expected,
                            collected: collInfo.total,
                            collectionRate: Math.min(collectionRate, 200),
                            paymentDays: collInfo.count,
                            balance: Number(l.balance),
                            agentName: l.customer?.agent?.username || '-',
                        }
                    })
                    .filter((r: any) => r.collectionRate >= 90)
                    .sort((a: any, b: any) => b.collectionRate - a.collectionRate)
                    .map((r: any, i: number) => ({ ...r, sno: i + 1 }))

                setData(rows)

            } else if (activeTab === "bad-customers") {
                // Bad Customers: Low collection rate, overdue, defaulters
                const loansRes = await axios.get(`${API_URL}/loans?limit=1000`, config)
                const loansData = loansRes.data.data || loansRes.data || []
                const monthStart = `${month}-01`
                const monthEnd = `${month}-31`
                const collectionsRes = await axios.get(`${API_URL}/collections?startDate=${monthStart}&endDate=${monthEnd}&limit=5000`, config)
                const collectionsData = collectionsRes.data.data || collectionsRes.data || []

                const collectionsByLoan: Record<string, { total: number; count: number }> = {}
                collectionsData.forEach((c: any) => {
                    if (!collectionsByLoan[c.loanId]) collectionsByLoan[c.loanId] = { total: 0, count: 0 }
                    collectionsByLoan[c.loanId].total += Number(c.amount)
                    collectionsByLoan[c.loanId].count++
                })

                const daysInMonth = new Date(Number(month.split('-')[0]), Number(month.split('-')[1]), 0).getDate()

                const rows = loansData
                    .filter((l: any) => l.status === 'ACTIVE' || l.status === 'OVERDUE')
                    .map((l: any) => {
                        const collInfo = collectionsByLoan[l.id] || { total: 0, count: 0 }
                        const emi = Number(l.loanType === 'MONTHLY' || l.loanType === 'RENTAL' || l.loanType === 'CHITFUND' ? l.emiAmount : l.dailyCollection)
                        const expectedDays = l.loanType === 'DAILY' ? daysInMonth : 1
                        const expected = emi * expectedDays
                        const collectionRate = expected > 0 ? (collInfo.total / expected) * 100 : 0
                        const shortfall = Math.max(0, expected - collInfo.total)
                        return {
                            customerCode: l.customer?.customerCode,
                            accountCode: l.accountCode,
                            name: l.customer?.name,
                            loanType: l.loanType,
                            category: l.loanCategory || '-',
                            emi,
                            expected,
                            collected: collInfo.total,
                            shortfall,
                            collectionRate,
                            missedDays: expectedDays - collInfo.count,
                            balance: Number(l.balance),
                            status: l.status,
                            agentName: l.customer?.agent?.username || '-',
                        }
                    })
                    .filter((r: any) => r.collectionRate < 80)
                    .sort((a: any, b: any) => a.collectionRate - b.collectionRate)
                    .map((r: any, i: number) => ({ ...r, sno: i + 1 }))

                setData(rows)

            } else if (activeTab === "agent-collection") {
                // Agent Collection Report - Summary by agent for selected month
                const usersRes = await axios.get(`${API_URL}/auth/users`, config)
                const agentsData = (usersRes.data || []).filter((u: any) => u.role === 'AGENT')
                setAgents(agentsData)

                const loansRes = await axios.get(`${API_URL}/loans?limit=1000`, config)
                const loansData = loansRes.data.data || loansRes.data || []
                const monthStart = `${month}-01`
                const monthEnd = `${month}-31`
                const collectionsRes = await axios.get(`${API_URL}/collections?startDate=${monthStart}&endDate=${monthEnd}&limit=5000`, config)
                const collectionsData = collectionsRes.data.data || collectionsRes.data || []

                // Build agent → loan mapping
                const agentLoans: Record<string, any[]> = {}
                loansData.forEach((l: any) => {
                    const aId = l.customer?.agent?.id || l.customer?.agentId
                    if (aId) {
                        if (!agentLoans[aId]) agentLoans[aId] = []
                        agentLoans[aId].push(l)
                    }
                })

                const daysInMonth = new Date(Number(month.split('-')[0]), Number(month.split('-')[1]), 0).getDate()

                // Build collection totals by loan
                const collTotals: Record<string, number> = {}
                collectionsData.forEach((c: any) => {
                    collTotals[c.loanId] = (collTotals[c.loanId] || 0) + Number(c.amount)
                })

                const rows = agentsData.map((a: any, i: number) => {
                    const aLoans = agentLoans[a.id] || []
                    const activeLoans = aLoans.filter((l: any) => l.status === 'ACTIVE' || l.status === 'OVERDUE')
                    let totalExpected = 0
                    let totalCollected = 0

                    activeLoans.forEach((l: any) => {
                        const emi = Number(l.loanType === 'MONTHLY' || l.loanType === 'RENTAL' || l.loanType === 'CHITFUND' ? l.emiAmount : l.dailyCollection)
                        const expectedDays = l.loanType === 'DAILY' ? daysInMonth : 1
                        totalExpected += emi * expectedDays
                        totalCollected += collTotals[l.id] || 0
                    })

                    const efficiency = totalExpected > 0 ? (totalCollected / totalExpected) * 100 : 0

                    return {
                        sno: i + 1,
                        agentName: a.username,
                        totalCustomers: aLoans.length,
                        activeLoans: activeLoans.length,
                        totalExpected,
                        totalCollected,
                        shortfall: Math.max(0, totalExpected - totalCollected),
                        efficiency: Math.min(efficiency, 200),
                    }
                })

                setData(rows)

            } else if (activeTab === "gap-report") {
                // Gap Report: Expected vs Actual by customer with agent
                const loansRes = await axios.get(`${API_URL}/loans?limit=1000`, config)
                const loansData = loansRes.data.data || loansRes.data || []
                const monthStart = `${month}-01`
                const monthEnd = `${month}-31`
                const collectionsRes = await axios.get(`${API_URL}/collections?startDate=${monthStart}&endDate=${monthEnd}&limit=5000`, config)
                const collectionsData = collectionsRes.data.data || collectionsRes.data || []

                const collTotals: Record<string, number> = {}
                collectionsData.forEach((c: any) => {
                    collTotals[c.loanId] = (collTotals[c.loanId] || 0) + Number(c.amount)
                })

                const daysInMonth = new Date(Number(month.split('-')[0]), Number(month.split('-')[1]), 0).getDate()

                let rows = loansData
                    .filter((l: any) => l.status === 'ACTIVE' || l.status === 'OVERDUE')
                    .map((l: any, i: number) => {
                        const emi = Number(l.loanType === 'MONTHLY' || l.loanType === 'RENTAL' || l.loanType === 'CHITFUND' ? l.emiAmount : l.dailyCollection)
                        const expectedDays = l.loanType === 'DAILY' ? daysInMonth : 1
                        const expected = emi * expectedDays
                        const actual = collTotals[l.id] || 0
                        const gap = expected - actual
                        const gapPercent = expected > 0 ? (gap / expected) * 100 : 0
                        const agentName = l.customer?.agent?.username || '-'

                        return {
                            sno: i + 1,
                            customerCode: l.customer?.customerCode,
                            accountCode: l.accountCode,
                            name: l.customer?.name,
                            loanType: l.loanType,
                            category: l.loanCategory || '-',
                            agentName,
                            agentId: l.customer?.agent?.id || l.customer?.agentId || '',
                            emi,
                            expected,
                            actual,
                            gap,
                            gapPercent,
                            balance: Number(l.balance),
                        }
                    })

                if (agentFilter !== 'ALL') {
                    rows = rows.filter((r: any) => r.agentId === agentFilter)
                }

                rows.sort((a: any, b: any) => b.gap - a.gap)
                rows = rows.map((r: any, i: number) => ({ ...r, sno: i + 1 }))
                setData(rows)

                // Fetch agents for filter
                if (agents.length === 0) {
                    const usersRes = await axios.get(`${API_URL}/auth/users`, config)
                    setAgents((usersRes.data || []).filter((u: any) => u.role === 'AGENT'))
                }
            }
        } catch (e) {
            console.error(e)
            setData([])
        } finally {
            setLoading(false)
        }
    }

    const onGridReady = (params: any) => setGridApi(params.api)

    const exportCsv = () => {
        if (gridApi) {
            gridApi.exportDataAsCsv({ fileName: `report-${activeTab}-${new Date().toISOString().split('T')[0]}.csv` })
        }
    }

    const getColDefs = (): ColDef[] => {
        const rupee = (p: any) => `₹${Number(p.value || 0).toFixed(0)}`
        const rupee2 = (p: any) => `₹${Number(p.value || 0).toFixed(2)}`

        if (activeTab === "loan-summary") {
            return [
                { field: "sno", headerName: "S.No", width: 60 },
                { field: "customerCode", headerName: "CID", width: 90, cellStyle: { fontWeight: 'bold', color: '#6366f1' } },
                { field: "accountCode", headerName: "AID", width: 120, cellStyle: { color: '#64748b' } },
                { field: "name", headerName: "Name", flex: 1 },
                { field: "loanType", headerName: "Type", width: 80 },
                { field: "category", headerName: "Cat.", width: 55 },
                { field: "issueDate", headerName: "Issue Date", width: 100, valueFormatter: (p: any) => p.value ? new Date(p.value).toLocaleDateString('en-IN') : '-' },
                { field: "amount", headerName: "Principal", width: 100, valueFormatter: rupee2 },
                { field: "openingBalance", headerName: "Opening Bal", width: 110, valueFormatter: rupee2 },
                { field: "morningCollection", headerName: "Morning", width: 100, valueFormatter: rupee2, cellStyle: { color: '#ea580c' } },
                { field: "eveningCollection", headerName: "Evening", width: 100, valueFormatter: rupee2, cellStyle: { color: '#4f46e5' } },
                { field: "monthCollection", headerName: "Total Coll.", width: 110, valueFormatter: rupee2, cellStyle: { fontWeight: 'bold', color: '#166534' } },
                { field: "closingBalance", headerName: "Closing Bal", width: 110, valueFormatter: rupee2 },
                { field: "status", headerName: "Status", width: 90 }
            ]
        } else if (activeTab === "statement") {
            const daysInMonth = new Date(Number(month.split('-')[0]), Number(month.split('-')[1]), 0).getDate()
            const dayCols: ColDef[] = []
            for (let i = 1; i <= daysInMonth; i++) {
                dayCols.push({
                    field: `d${i}`, headerName: i.toString(), width: 45,
                    valueFormatter: (p: any) => p.value || '',
                    cellStyle: (p: any) => (p.value ? { backgroundColor: '#dcfce7' } : {}) as any
                })
            }
            return [
                { field: "sno", headerName: "S.No", width: 55, pinned: 'left' },
                { field: "customerCode", headerName: "CID", width: 80, pinned: 'left', cellStyle: { fontWeight: 'bold' } },
                { field: "accountCode", headerName: "AID", width: 100, pinned: 'left' },
                { field: "name", headerName: "Name", width: 110, pinned: 'left' },
                { field: "loanStartDate", headerName: "Start", width: 80, pinned: 'left', valueFormatter: (p: any) => p.value ? new Date(p.value).toLocaleDateString('en-IN') : '-' },
                { field: "loanAmount", headerName: "Amount", width: 85, pinned: 'left', valueFormatter: rupee },
                { field: "loanClosingDate", headerName: "End", width: 80, pinned: 'left', valueFormatter: (p: any) => p.value ? new Date(p.value).toLocaleDateString('en-IN') : '-' },
                { field: "balance", headerName: "Balance", width: 80, pinned: 'left', valueFormatter: rupee },
                ...dayCols,
                { field: "totalAmountReceived", headerName: "Total Received", width: 110, cellStyle: { fontWeight: 'bold', backgroundColor: '#fef3c7' }, valueFormatter: rupee },
                { field: "balanceAmountReceivable", headerName: "Balance Due", width: 110, cellStyle: { fontWeight: 'bold' }, valueFormatter: rupee2 },
                { field: "remarks", headerName: "Remarks", width: 150, editable: true }
            ]
        } else if (activeTab === "monthly") {
            return [
                { field: "sno", headerName: "S.No", width: 60 },
                { field: "customerCode", headerName: "CID", width: 90, cellStyle: { fontWeight: 'bold' } },
                { field: "accountCode", headerName: "AID", width: 120 },
                { field: "name", headerName: "Name", flex: 1, filter: true },
                { field: "loanType", headerName: "Type", width: 80 },
                { field: "principal", headerName: "Principal", width: 100, valueFormatter: rupee2 },
                { field: "emi", headerName: "EMI", width: 90, valueFormatter: rupee2 },
                { field: "monthTotal", headerName: "Month Total", width: 120, valueFormatter: rupee2, cellStyle: { fontWeight: 'bold', color: '#166534' } },
                { field: "balance", headerName: "Balance", width: 100, valueFormatter: rupee2 },
                { field: "status", headerName: "Status", width: 90 }
            ]
        } else if (activeTab === "yearly") {
            const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
            const monthCols: ColDef[] = monthNames.map((name, i) => ({
                field: `m${i + 1}`, headerName: name, width: 70, valueFormatter: (p: any) => p.value ? `₹${p.value}` : ''
            }))
            return [
                { field: "sno", headerName: "S.No", width: 60, pinned: 'left' },
                { field: "customerCode", headerName: "CID", width: 90, pinned: 'left', cellStyle: { fontWeight: 'bold' } },
                { field: "accountCode", headerName: "AID", width: 120, pinned: 'left' },
                { field: "name", headerName: "Name", width: 140, pinned: 'left' },
                { field: "principal", headerName: "Principal", width: 100, pinned: 'left', valueFormatter: rupee },
                ...monthCols,
                { field: "yearTotal", headerName: "Total", width: 100, pinned: 'right', cellStyle: { fontWeight: 'bold' }, valueFormatter: rupee }
            ]
        } else if (activeTab === "good-customers") {
            return [
                { field: "sno", headerName: "S.No", width: 60 },
                { field: "customerCode", headerName: "CID", width: 90, cellStyle: { fontWeight: 'bold', color: '#6366f1' } },
                { field: "accountCode", headerName: "AID", width: 120 },
                { field: "name", headerName: "Customer", flex: 1, filter: true },
                { field: "loanType", headerName: "Type", width: 80 },
                { field: "category", headerName: "Cat.", width: 55 },
                { field: "agentName", headerName: "Agent", width: 100, filter: true },
                { field: "emi", headerName: "EMI", width: 90, valueFormatter: rupee },
                { field: "expected", headerName: "Expected", width: 100, valueFormatter: rupee },
                { field: "collected", headerName: "Collected", width: 100, valueFormatter: rupee, cellStyle: { fontWeight: 'bold', color: '#166534' } },
                {
                    field: "collectionRate", headerName: "Rate %", width: 90,
                    valueFormatter: (p: any) => `${Number(p.value).toFixed(1)}%`,
                    cellStyle: (p: any) => ({
                        fontWeight: 'bold',
                        color: p.value >= 100 ? '#166534' : p.value >= 90 ? '#ca8a04' : '#dc2626',
                        backgroundColor: p.value >= 100 ? '#dcfce7' : '#fef3c7'
                    }) as any
                },
                { field: "paymentDays", headerName: "Pay Days", width: 90 },
                { field: "balance", headerName: "Balance", width: 100, valueFormatter: rupee }
            ]
        } else if (activeTab === "bad-customers") {
            return [
                { field: "sno", headerName: "S.No", width: 60 },
                { field: "customerCode", headerName: "CID", width: 90, cellStyle: { fontWeight: 'bold', color: '#6366f1' } },
                { field: "accountCode", headerName: "AID", width: 120 },
                { field: "name", headerName: "Customer", flex: 1, filter: true },
                { field: "loanType", headerName: "Type", width: 80 },
                { field: "category", headerName: "Cat.", width: 55 },
                { field: "agentName", headerName: "Agent", width: 100, filter: true },
                { field: "emi", headerName: "EMI", width: 80, valueFormatter: rupee },
                { field: "expected", headerName: "Expected", width: 95, valueFormatter: rupee },
                { field: "collected", headerName: "Collected", width: 95, valueFormatter: rupee },
                { field: "shortfall", headerName: "Shortfall", width: 95, valueFormatter: rupee, cellStyle: { fontWeight: 'bold', color: '#dc2626' } },
                {
                    field: "collectionRate", headerName: "Rate %", width: 90,
                    valueFormatter: (p: any) => `${Number(p.value).toFixed(1)}%`,
                    cellStyle: (p: any) => ({
                        fontWeight: 'bold', color: '#dc2626',
                        backgroundColor: p.value < 50 ? '#fee2e2' : '#fef3c7'
                    }) as any
                },
                { field: "missedDays", headerName: "Missed", width: 80 },
                { field: "balance", headerName: "Balance", width: 100, valueFormatter: rupee },
                {
                    field: "status", headerName: "Status", width: 90,
                    cellRenderer: (p: any) => (
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${p.value === 'OVERDUE' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
                            }`}>{p.value}</span>
                    )
                }
            ]
        } else if (activeTab === "agent-collection") {
            return [
                { field: "sno", headerName: "S.No", width: 60 },
                { field: "agentName", headerName: "Agent", flex: 1, cellStyle: { fontWeight: 'bold', color: '#6366f1' } },
                { field: "totalCustomers", headerName: "Total Loans", width: 110 },
                { field: "activeLoans", headerName: "Active Loans", width: 110 },
                { field: "totalExpected", headerName: "Expected", width: 120, valueFormatter: rupee, cellStyle: { color: '#0369a1' } },
                { field: "totalCollected", headerName: "Collected", width: 120, valueFormatter: rupee, cellStyle: { fontWeight: 'bold', color: '#166534' } },
                { field: "shortfall", headerName: "Shortfall", width: 120, valueFormatter: rupee, cellStyle: { color: '#dc2626' } },
                {
                    field: "efficiency", headerName: "Efficiency %", width: 120,
                    valueFormatter: (p: any) => `${Number(p.value).toFixed(1)}%`,
                    cellStyle: (p: any) => ({
                        fontWeight: 'bold',
                        backgroundColor: p.value >= 90 ? '#dcfce7' : p.value >= 70 ? '#fef3c7' : '#fee2e2',
                        color: p.value >= 90 ? '#166534' : p.value >= 70 ? '#ca8a04' : '#dc2626'
                    }) as any
                }
            ]
        } else if (activeTab === "gap-report") {
            return [
                { field: "sno", headerName: "S.No", width: 60 },
                { field: "customerCode", headerName: "CID", width: 90, cellStyle: { fontWeight: 'bold', color: '#6366f1' } },
                { field: "accountCode", headerName: "AID", width: 110 },
                { field: "name", headerName: "Customer", flex: 1, filter: true },
                { field: "loanType", headerName: "Type", width: 75 },
                { field: "category", headerName: "Cat.", width: 50 },
                { field: "agentName", headerName: "Agent", width: 95, filter: true },
                { field: "emi", headerName: "EMI", width: 80, valueFormatter: rupee },
                { field: "expected", headerName: "Expected", width: 95, valueFormatter: rupee, cellStyle: { color: '#0369a1' } },
                { field: "actual", headerName: "Actual", width: 90, valueFormatter: rupee, cellStyle: { fontWeight: 'bold', color: '#166534' } },
                {
                    field: "gap", headerName: "Gap", width: 90, valueFormatter: rupee,
                    cellStyle: (p: any) => ({
                        fontWeight: 'bold',
                        color: p.value > 0 ? '#dc2626' : '#166534',
                        backgroundColor: p.value > 0 ? '#fee2e2' : '#dcfce7'
                    }) as any
                },
                {
                    field: "gapPercent", headerName: "Gap %", width: 80,
                    valueFormatter: (p: any) => `${Number(p.value).toFixed(1)}%`,
                    cellStyle: (p: any) => ({
                        fontWeight: 'bold',
                        color: p.value > 30 ? '#dc2626' : p.value > 10 ? '#ca8a04' : '#166534'
                    }) as any
                },
                { field: "balance", headerName: "Balance", width: 95, valueFormatter: rupee }
            ]
        }

        return []
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <Button variant="ghost" size="icon" onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="text-slate-500 hover:text-slate-900" title={isSidebarOpen ? "Collapse Sidebar" : "Expand Sidebar"}>
                        <PanelLeft className="h-5 w-5" />
                    </Button>
                    <div>
                        <h2 className="text-3xl font-bold tracking-tight">Reports & Statements</h2>
                        <p className="text-muted-foreground">Download summaries and statements.</p>
                    </div>
                </div>
                <Button onClick={exportCsv} size="lg" variant="outline" className="gap-2">
                    <Download className="h-4 w-4" /> Download CSV
                </Button>
            </div>

            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as ReportTab)} className="space-y-4">
                <TabsList className="flex-wrap h-auto gap-1">
                    <TabsTrigger value="loan-summary">Loan Summary</TabsTrigger>
                    <TabsTrigger value="statement">Statement</TabsTrigger>
                    <TabsTrigger value="monthly">Monthly Report</TabsTrigger>
                    <TabsTrigger value="yearly">Yearly Report</TabsTrigger>
                    <TabsTrigger value="good-customers" className="text-green-700">✓ Good Customers</TabsTrigger>
                    <TabsTrigger value="bad-customers" className="text-red-700">✗ Bad Customers</TabsTrigger>
                    <TabsTrigger value="agent-collection">Agent Collection</TabsTrigger>
                    <TabsTrigger value="gap-report">Gap Report</TabsTrigger>
                </TabsList>

                <div className="flex items-center gap-4 py-2">
                    {(activeTab === "loan-summary") && (
                        <>
                            <div className="flex items-center gap-2">
                                <span className="text-sm font-medium">Month:</span>
                                <Input type="month" value={month} onChange={e => setMonth(e.target.value)} className="w-40" />
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-sm font-medium">Status:</span>
                                <select className="flex h-10 items-center rounded-md border border-input bg-background px-3 py-2 text-sm" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                                    <option value="ALL">All</option>
                                    <option value="ACTIVE">Active</option>
                                    <option value="CLOSED">Closed</option>
                                    <option value="INACTIVE">Inactive</option>
                                    <option value="OVERDUE">Overdue</option>
                                </select>
                            </div>
                        </>
                    )}
                    {(activeTab === "statement" || activeTab === "monthly" || activeTab === "good-customers" || activeTab === "bad-customers" || activeTab === "agent-collection") && (
                        <div className="flex items-center gap-2">
                            <span className="text-sm font-medium">Month:</span>
                            <Input type="month" value={month} onChange={e => setMonth(e.target.value)} className="w-40" />
                        </div>
                    )}
                    {activeTab === "yearly" && (
                        <div className="flex items-center gap-2">
                            <span className="text-sm font-medium">Year:</span>
                            <Input type="number" value={year} onChange={e => setYear(e.target.value)} className="w-24" min="2020" max="2030" />
                        </div>
                    )}
                    {activeTab === "gap-report" && (
                        <>
                            <div className="flex items-center gap-2">
                                <span className="text-sm font-medium">Month:</span>
                                <Input type="month" value={month} onChange={e => setMonth(e.target.value)} className="w-40" />
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-sm font-medium">Agent:</span>
                                <select className="flex h-10 items-center rounded-md border border-input bg-background px-3 py-2 text-sm" value={agentFilter} onChange={e => setAgentFilter(e.target.value)}>
                                    <option value="ALL">All Agents</option>
                                    {agents.map(a => <option key={a.id} value={a.id}>{a.username}</option>)}
                                </select>
                            </div>
                        </>
                    )}
                </div>

                <Card>
                    <CardHeader>
                        <CardTitle className="capitalize">{activeTab.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}</CardTitle>
                        <CardDescription>
                            {loading ? <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Loading data...</span> : `${data.length} records found`}
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="ag-theme-quartz" style={{ height: 600, width: '100%' }}>
                            <AgGridReact
                                rowData={data}
                                columnDefs={getColDefs()}
                                pagination={true}
                                paginationPageSize={100}
                                onGridReady={onGridReady}
                            />
                        </div>
                    </CardContent>
                </Card>
            </Tabs>
        </div>
    )
}
