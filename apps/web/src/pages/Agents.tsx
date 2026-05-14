import { Fragment, useState, useEffect } from "react"
import axios from "axios"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { UserPlus, Loader2, ChevronRight, ChevronDown, ArrowRightLeft, Users, Search, CheckSquare, CalendarClock, XCircle } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

import { API_URL } from "@/lib/config"
import { displayCustomerName } from "@/lib/displayCustomerName"

const getLocalDateKey = (value: Date | string = new Date()) => {
    const date = typeof value === 'string' ? new Date(value) : value
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

export default function Agents() {
    const [agents, setAgents] = useState<any[]>([])
    const [customers, setCustomers] = useState<any[]>([])
    const [tempAssignments, setTempAssignments] = useState<any[]>([])
    const [loading, setLoading] = useState(true)
    const [expandedAgent, setExpandedAgent] = useState<string | null>(null)
    const [tempAssignmentsOpen, setTempAssignmentsOpen] = useState(false)
    const [agentListSearch, setAgentListSearch] = useState("")
    const [agentSearch, setAgentSearch] = useState<Record<string, string>>({})
    const [showClosedLoans, setShowClosedLoans] = useState(false)

    // Create Agent
    const [createOpen, setCreateOpen] = useState(false)
    const [newUsername, setNewUsername] = useState("")
    const [newPassword, setNewPassword] = useState("")
    const [newPin, setNewPin] = useState("")
    const [creating, setCreating] = useState(false)

    // Reassign Customer
    const [reassignOpen, setReassignOpen] = useState(false)
    const [reassignCustomer, setReassignCustomer] = useState<any>(null)
    const [reassignCurrentAgentId, setReassignCurrentAgentId] = useState<string | null>(null)
    const [targetAgentId, setTargetAgentId] = useState("")
    const [reassigning, setReassigning] = useState(false)
    const [assignmentMode, setAssignmentMode] = useState<"PERMANENT" | "TEMPORARY">("PERMANENT")
    const [tempStartDate, setTempStartDate] = useState(getLocalDateKey())
    const [tempEndDate, setTempEndDate] = useState(getLocalDateKey())
    const [reassignReason, setReassignReason] = useState("")
    const [selectedCustomers, setSelectedCustomers] = useState<string[]>([])
    const [batchTargetAgentId, setBatchTargetAgentId] = useState("")
    const [batchReassigning, setBatchReassigning] = useState(false)
    const [batchAssignmentMode, setBatchAssignmentMode] = useState<"PERMANENT" | "TEMPORARY">("PERMANENT")
    const [batchTempStartDate, setBatchTempStartDate] = useState(getLocalDateKey())
    const [batchTempEndDate, setBatchTempEndDate] = useState(getLocalDateKey())
    const [batchReason, setBatchReason] = useState("")
    const [tempExtendDates, setTempExtendDates] = useState<Record<string, string>>({})
    const [accessUpdating, setAccessUpdating] = useState<string | null>(null)

    const token = localStorage.getItem("token")
    const headers = { Authorization: `Bearer ${token}` }

    const fetchData = async () => {
        setLoading(true)
        try {
            const [agentsRes, customersRes] = await Promise.all([
                axios.get(`${API_URL}/auth/users`, { headers }),
                axios.get(`${API_URL}/customers?limit=1000`, { headers }),
            ])
            const tempRes = await axios.get(`${API_URL}/customers/temp-reassignments`, { headers })
            setAgents(agentsRes.data.filter((u: any) => u.role === "AGENT"))
            setCustomers(customersRes.data.data || customersRes.data)
            setTempAssignments(tempRes.data || [])
        } catch (err) {
            console.error("Failed to fetch data:", err)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => { fetchData() }, [])

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!newUsername || !newPassword) return
        setCreating(true)
        try {
            await axios.post(`${API_URL}/auth/register`, {
                username: newUsername,
                password: newPassword,
                pin: newPin || undefined,
                role: "AGENT",
            }, { headers })
            setCreateOpen(false)
            setNewUsername("")
            setNewPassword("")
            setNewPin("")
            fetchData()
        } catch (err: any) {
            alert(err.response?.data?.error || "Failed to create agent")
        } finally {
            setCreating(false)
        }
    }

    const handleReassign = async () => {
        if (!reassignCustomer || !targetAgentId) return
        if (assignmentMode === "TEMPORARY") {
            if (tempEndDate < tempStartDate) {
                alert("Temporary end date must be on or after start date")
                return
            }
            if (targetAgentId === reassignCurrentAgentId) {
                alert("Select a different temporary agent")
                return
            }
        }
        setReassigning(true)
        try {
            if (assignmentMode === "TEMPORARY") {
                await axios.post(`${API_URL}/customers/${reassignCustomer.id}/temp-reassign`, {
                    temporaryAgentId: targetAgentId,
                    startDate: tempStartDate,
                    endDate: tempEndDate,
                    reason: reassignReason || undefined,
                }, { headers })
            } else {
                await axios.put(`${API_URL}/customers/${reassignCustomer.id}/reassign`, {
                    agentId: targetAgentId,
                    reason: reassignReason || undefined,
                }, { headers })
            }
            setReassignOpen(false)
            setReassignCustomer(null)
            setReassignCurrentAgentId(null)
            setTargetAgentId("")
            setAssignmentMode("PERMANENT")
            setReassignReason("")
            fetchData()
        } catch (err: any) {
            alert(err.response?.data?.error || "Failed to reassign customer")
        } finally {
            setReassigning(false)
        }
    }

    const openReassign = (customer: any) => {
        setReassignCustomer(customer)
        setReassignCurrentAgentId(customer.agentId || null)
        setTargetAgentId("")
        setAssignmentMode("PERMANENT")
        setTempStartDate(getLocalDateKey())
        setTempEndDate(getLocalDateKey())
        setReassignReason("")
        setReassignOpen(true)
    }

    const toggleSelection = (id: string) => {
        setSelectedCustomers(prev => 
            prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
        )
    }

    const toggleAllInList = (list: any[]) => {
        const listIds = list.map(c => c.id)
        const allSelected = listIds.length > 0 && listIds.every(id => selectedCustomers.includes(id))
        if (allSelected) {
            setSelectedCustomers(prev => prev.filter(id => !listIds.includes(id)))
        } else {
            setSelectedCustomers(prev => {
                const newIds = new Set(prev)
                listIds.forEach(id => newIds.add(id))
                return Array.from(newIds)
            })
        }
    }

    const handleBatchReassign = async () => {
        if (!batchTargetAgentId || selectedCustomers.length === 0) return
        setBatchReassigning(true)
        try {
            const finalAgentId = batchTargetAgentId === "UNASSIGN" ? null : batchTargetAgentId;
            if (batchAssignmentMode === "TEMPORARY") {
                if (!finalAgentId) throw new Error("Temporary assignment needs an agent")
                await Promise.all(selectedCustomers.map(id =>
                    axios.post(`${API_URL}/customers/${id}/temp-reassign`, {
                        temporaryAgentId: finalAgentId,
                        startDate: batchTempStartDate,
                        endDate: batchTempEndDate,
                        reason: batchReason || undefined,
                    }, { headers })
                ))
            } else {
                await Promise.all(selectedCustomers.map(id => 
                    axios.put(`${API_URL}/customers/${id}/reassign`, {
                        agentId: finalAgentId,
                        reason: batchReason || undefined,
                    }, { headers })
                ))
            }
            setSelectedCustomers([])
            setBatchTargetAgentId("")
            setBatchReason("")
            fetchData()
        } catch (err: any) {
            alert(err.response?.data?.error || "Failed to batch reassign")
        } finally {
            setBatchReassigning(false)
        }
    }

    const updateTempAssignment = async (assignmentId: string, data: any) => {
        try {
            await axios.put(`${API_URL}/customers/temp-reassign/${assignmentId}`, data, { headers })
            fetchData()
        } catch (err: any) {
            alert(err.response?.data?.error || "Failed to update temporary assignment")
        }
    }

    const updateMobileReassignAccess = async (agentId: string, canMobileReassign: boolean) => {
        setAccessUpdating(agentId)
        try {
            const res = await axios.patch(`${API_URL}/auth/users/${agentId}/mobile-reassign`, { canMobileReassign }, { headers })
            setAgents(prev => prev.map((agent: any) => agent.id === agentId ? { ...agent, ...res.data } : agent))
        } catch (err: any) {
            alert(err.response?.data?.error || "Failed to update mobile access")
        } finally {
            setAccessUpdating(null)
        }
    }

    const toggleExpand = (agentId: string) => {
        setExpandedAgent(expandedAgent === agentId ? null : agentId)
    }

    const getAgentCustomers = (agentId: string) => {
        let list = filterByClosed(customers.filter((c: any) => c.agentId === agentId))
        const searchTerm = agentSearch[agentId]?.toLowerCase() || ""
        if (searchTerm) {
            list = list.filter((c: any) => 
                c.name?.toLowerCase().includes(searchTerm) || 
                c.customerCode?.toLowerCase().includes(searchTerm) ||
                c.phone?.includes(searchTerm)
            )
        }
        return list
    }

    const todayKey = getLocalDateKey()
    const isTempActiveToday = (assignment: any) => {
        if (assignment.status !== 'ACTIVE') return false
        const start = assignment.startDate ? getLocalDateKey(assignment.startDate) : ''
        const end = assignment.endDate ? getLocalDateKey(assignment.endDate) : ''
        return start <= todayKey && end >= todayKey
    }
    const activeTempAssignments = tempAssignments.filter(isTempActiveToday)
    const activeTempByCustomer = new Map(
        activeTempAssignments.map((assignment: any) => [assignment.customerId, assignment])
    )
    const visibleTempAssignments = tempAssignments.filter((assignment: any) => {
        if (assignment.status !== 'ACTIVE') return false
        const end = assignment.endDate ? getLocalDateKey(assignment.endDate) : ''
        return !end || end >= todayKey
    })
    const getActiveTempAssignment = (customerId: string) => activeTempByCustomer.get(customerId) as any | undefined

    const getCustomerLoanData = (customer: any) => {
        const loan = customer.loans && customer.loans.length > 0 ? customer.loans[0] : null
        const principal = loan ? Number(loan.totalAmount || loan.principal || 0) : 0
        const balance = loan ? Number(loan.balance || 0) : 0
        const collected = Math.max(0, principal - balance)
        const issueDate = loan ? loan.startDate : null
        const loanStatus: string = loan ? (loan.status || 'ACTIVE') : (principal > 0 ? 'CLOSED' : 'NEW')
        const loanCategory: string = loan ? (loan.loanCategory || '-') : '-'
        return { principal, balance, collected, issueDate, loanStatus, loanCategory }
    }

    const filterByClosed = (list: any[]) => list.filter(c => {
        const { loanStatus } = getCustomerLoanData(c)
        return showClosedLoans ? loanStatus === 'CLOSED' : loanStatus !== 'CLOSED'
    })

    const unassignedCustomers = filterByClosed(customers.filter((c: any) => !c.agentId))
    const unassignedKey = "__UNASSIGNED__"
    const visibleAgents = agents.filter((agent: any) => {
        const searchTerm = agentListSearch.trim().toLowerCase()
        if (!searchTerm) return true
        return agent.username?.toLowerCase().includes(searchTerm) || agent.id?.toLowerCase().includes(searchTerm)
    })
    const showUnassignedRow = unassignedCustomers.length > 0 && (
        !agentListSearch.trim() || "unassigned customers".includes(agentListSearch.trim().toLowerCase())
    )

    const getRawAgentCustomers = (agentId: string) => (
        filterByClosed(customers.filter((c: any) => c.agentId === agentId))
    )

    const getCustomerTotals = (list: any[]) => (
        list.reduce((totals, customer) => {
            const { principal, collected, balance } = getCustomerLoanData(customer)
            return {
                principal: totals.principal + principal,
                collected: totals.collected + collected,
                balance: totals.balance + balance,
            }
        }, { principal: 0, collected: 0, balance: 0 })
    )

    const formatCurrency = (value: number) => `₹${Number(value || 0).toLocaleString('en-IN')}`
    const formatDate = (value?: string | null) => value ? new Date(value).toLocaleDateString('en-IN') : "-"

    const renderCustomerTable = (customerList: any[], emptyText: string, actionLabel = "Reassign") => {
        if (customerList.length === 0) {
            return <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/80 py-8 text-center text-sm text-slate-400">{emptyText}</p>
        }

        const allSelected = customerList.length > 0 && customerList.every((c: any) => selectedCustomers.includes(c.id))

        return (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[1040px] border-collapse text-sm">
                        <thead>
                            <tr className="bg-slate-50 text-slate-600">
                                <th className="w-12 border-b border-r border-slate-200 px-3 py-3 text-center">
                                    <input
                                        type="checkbox"
                                        className="h-4 w-4 cursor-pointer rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                                        checked={allSelected}
                                        onChange={() => toggleAllInList(customerList)}
                                    />
                                </th>
                                <th className="border-b border-r border-slate-200 px-4 py-3 text-left font-semibold">CID</th>
                                <th className="border-b border-r border-slate-200 px-4 py-3 text-left font-semibold">Customer Name</th>
                                <th className="border-b border-r border-slate-200 px-4 py-3 text-left font-semibold">Issue Date</th>
                                <th className="border-b border-r border-slate-200 px-4 py-3 text-center font-semibold">Category</th>
                                <th className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold">Principal (₹)</th>
                                <th className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold">Collected (₹)</th>
                                <th className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold">Balance (₹)</th>
                                <th className="border-b border-r border-slate-200 px-4 py-3 text-center font-semibold">Status</th>
                                <th className="border-b border-slate-200 px-4 py-3 text-right font-semibold">Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            {customerList.map((customer: any) => {
                                const { principal, balance, collected, issueDate, loanStatus, loanCategory } = getCustomerLoanData(customer)
                                const activeTemp = getActiveTempAssignment(customer.id)
                                return (
                                    <tr key={customer.id} className={`transition-colors hover:bg-slate-50 ${selectedCustomers.includes(customer.id) ? 'bg-violet-50/70' : 'bg-white'}`}>
                                        <td className="border-b border-r border-slate-200 px-3 py-3 text-center">
                                            <input
                                                type="checkbox"
                                                className="h-4 w-4 cursor-pointer rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                                                checked={selectedCustomers.includes(customer.id)}
                                                onChange={() => toggleSelection(customer.id)}
                                            />
                                        </td>
                                        <td className="border-b border-r border-slate-200 px-4 py-3 font-mono text-xs text-slate-500">{customer.customerCode}</td>
                                        <td className="border-b border-r border-slate-200 px-4 py-3">
                                            <div className="font-semibold text-slate-800">{displayCustomerName(customer.name)}</div>
                                            {activeTemp && (
                                                <div className="mt-1 text-[11px] font-semibold text-blue-700">
                                                    Temp: {activeTemp.temporaryAgent?.username || "assigned"} until {formatDate(activeTemp.endDate)}
                                                </div>
                                            )}
                                        </td>
                                        <td className="border-b border-r border-slate-200 px-4 py-3 text-slate-500">{formatDate(issueDate)}</td>
                                        <td className="border-b border-r border-slate-200 px-4 py-3 text-center">
                                            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{loanCategory}</span>
                                        </td>
                                        <td className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold text-slate-900">{formatCurrency(principal)}</td>
                                        <td className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold text-emerald-600">{formatCurrency(collected)}</td>
                                        <td className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold text-blue-600">{formatCurrency(balance)}</td>
                                        <td className="border-b border-r border-slate-200 px-4 py-3 text-center">
                                            <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
                                                loanStatus === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700'
                                                : loanStatus === 'OVERDUE' ? 'bg-amber-100 text-amber-700'
                                                : loanStatus === 'CLOSED' ? 'bg-slate-100 text-slate-500'
                                                : 'bg-gray-100 text-gray-400'
                                            }`}>
                                                {loanStatus === 'NEW' ? '-' : loanStatus}
                                            </span>
                                        </td>
                                        <td className="border-b border-slate-200 px-4 py-3 text-right">
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => openReassign(customer)}
                                                className={actionLabel === "Assign" ? "h-8 px-2 text-orange-600 hover:bg-orange-50 hover:text-orange-700" : "h-8 px-2 text-violet-600 hover:bg-violet-50 hover:text-violet-700"}
                                            >
                                                <ArrowRightLeft className="mr-1.5 h-3.5 w-3.5" /> {actionLabel}
                                            </Button>
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
            </div>
        )
    }

    if (loading) {
        return (
            <div className="flex items-center justify-center h-64">
                <Loader2 className="h-8 w-8 animate-spin text-violet-600" />
            </div>
        )
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-slate-800">Agents</h1>
                    <p className="text-sm text-slate-500 mt-1">{agents.length} agents • {customers.length} customers assigned</p>
                </div>
                <Dialog open={createOpen} onOpenChange={setCreateOpen}>
                    <DialogTrigger asChild>
                        <Button className="bg-violet-600 hover:bg-violet-700 text-white shadow-sm font-medium">
                            <UserPlus className="mr-2 h-4 w-4" /> Add Agent
                        </Button>
                    </DialogTrigger>
                    <DialogContent className="glass-panel">
                        <DialogHeader>
                            <DialogTitle>Create New Agent</DialogTitle>
                        </DialogHeader>
                        <form onSubmit={handleCreate} className="space-y-4">
                            <div>
                                <Label htmlFor="username">Username</Label>
                                <Input id="username" value={newUsername} onChange={e => setNewUsername(e.target.value)} required />
                            </div>
                            <div>
                                <Label htmlFor="password">Password</Label>
                                <Input id="password" type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required />
                            </div>
                            <div>
                                <Label htmlFor="pin">PIN</Label>
                                <Input id="pin" value={newPin} onChange={e => setNewPin(e.target.value)} maxLength={6} required />
                            </div>
                            <Button type="submit" disabled={creating} className="w-full bg-violet-600 hover:bg-violet-700">
                                {creating ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                                Create Agent
                            </Button>
                        </form>
                    </DialogContent>
                </Dialog>
            </div>

            {selectedCustomers.length > 0 && (
                <div className="flex flex-wrap items-center gap-4 rounded-xl border border-violet-200 bg-gradient-to-r from-violet-50 to-purple-50 px-5 py-3 shadow-sm animate-in fade-in zoom-in-95 duration-200">
                    <div className="flex items-center gap-3 border-r border-violet-200 pr-5">
                        <CheckSquare className="h-5 w-5 text-violet-600" />
                        <span className="text-sm font-bold text-violet-800">{selectedCustomers.length} Selected</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <select
                            className="h-9 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 outline-none focus:ring-2 focus:ring-violet-500"
                            value={batchAssignmentMode}
                            onChange={e => setBatchAssignmentMode(e.target.value as any)}
                        >
                            <option value="PERMANENT">Permanent</option>
                            <option value="TEMPORARY">Temporary</option>
                        </select>
                        <select 
                            className="h-9 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 outline-none focus:ring-2 focus:ring-violet-500"
                            value={batchTargetAgentId}
                            onChange={e => setBatchTargetAgentId(e.target.value)}
                        >
                            <option value="">Assign to Agent...</option>
                            <option value="UNASSIGN">Remove Agent (Unassign)</option>
                            {agents.map(a => (
                                <option key={a.id} value={a.id}>{a.username}</option>
                            ))}
                        </select>
                        {batchAssignmentMode === "TEMPORARY" && (
                            <>
                                <Input type="date" className="h-9 w-[145px] bg-white" value={batchTempStartDate} onChange={e => setBatchTempStartDate(e.target.value)} />
                                <Input type="date" className="h-9 w-[145px] bg-white" value={batchTempEndDate} onChange={e => setBatchTempEndDate(e.target.value)} />
                            </>
                        )}
                        <Input className="h-9 w-44 bg-white" placeholder="Reason optional" value={batchReason} onChange={e => setBatchReason(e.target.value)} />
                        <Button 
                            variant="outline" 
                            size="sm"
                            className="h-9 bg-violet-600 text-white hover:bg-violet-700 hover:text-white border-transparent"
                            onClick={handleBatchReassign}
                            disabled={batchReassigning || !batchTargetAgentId}
                        >
                            {batchReassigning ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            {batchAssignmentMode === "TEMPORARY" ? "Apply Temporary" : "Apply Permanent"}
                        </Button>
                        <div className="w-px h-6 bg-slate-200 mx-1"></div>
                        <Button variant="ghost" size="sm" className="h-9 text-slate-500" onClick={() => setSelectedCustomers([])}>
                            Clear Selection
                        </Button>
                    </div>
                </div>
            )}

            {visibleTempAssignments.length > 0 && (
                <Card className="glass-panel border-blue-200/40 overflow-hidden">
                    <CardHeader
                        className="cursor-pointer pb-3 transition-colors hover:bg-white/20"
                        onClick={() => setTempAssignmentsOpen(prev => !prev)}
                    >
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                {tempAssignmentsOpen ? (
                                    <ChevronDown className="h-5 w-5 text-blue-700" />
                                ) : (
                                    <ChevronRight className="h-5 w-5 text-blue-700" />
                                )}
                                <CardTitle className="flex items-center gap-2 text-lg text-blue-800">
                                    <CalendarClock className="h-5 w-5" /> Temporary Reassignments
                                </CardTitle>
                            </div>
                            <div className="flex items-center gap-3">
                                <span className="text-sm font-medium text-slate-500">
                                    Click to {tempAssignmentsOpen ? "close" : "open"}
                                </span>
                                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                                    {visibleTempAssignments.length} active
                                </span>
                            </div>
                        </div>
                    </CardHeader>
                    {tempAssignmentsOpen && (
                    <CardContent>
                        <div className="overflow-hidden rounded-lg border border-blue-100 bg-white/80 shadow-sm">
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[920px] border-collapse text-sm">
                                    <thead>
                                        <tr className="bg-blue-50/80 text-slate-600">
                                            <th className="border-b border-r border-blue-100 px-4 py-3 text-left font-semibold">Customer</th>
                                            <th className="border-b border-r border-blue-100 px-4 py-3 text-left font-semibold">Original Agent</th>
                                            <th className="border-b border-r border-blue-100 px-4 py-3 text-left font-semibold">Temporary Agent</th>
                                            <th className="border-b border-r border-blue-100 px-4 py-3 text-left font-semibold">Start Date</th>
                                            <th className="border-b border-r border-blue-100 px-4 py-3 text-left font-semibold">End Date</th>
                                            <th className="border-b border-blue-100 px-4 py-3 text-right font-semibold">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {visibleTempAssignments.map((assignment: any) => {
                                            const extendValue = tempExtendDates[assignment.id] || (assignment.endDate ? getLocalDateKey(assignment.endDate) : '')
                                            return (
                                                <tr key={assignment.id} className="bg-white transition-colors hover:bg-blue-50/40">
                                                    <td className="border-b border-r border-blue-100 px-4 py-3">
                                                        <p className="font-bold text-slate-900">{displayCustomerName(assignment.customer?.name)}</p>
                                                        <p className="text-xs font-medium text-slate-500">{assignment.customer?.customerCode}</p>
                                                    </td>
                                                    <td className="border-b border-r border-blue-100 px-4 py-3 font-semibold text-slate-700">{assignment.originalAgent?.username || '-'}</td>
                                                    <td className="border-b border-r border-blue-100 px-4 py-3 font-semibold text-blue-700">{assignment.temporaryAgent?.username || '-'}</td>
                                                    <td className="border-b border-r border-blue-100 px-4 py-3 text-slate-600">{formatDate(assignment.startDate)}</td>
                                                    <td className="border-b border-r border-blue-100 px-4 py-3">
                                                        <Input
                                                            type="date"
                                                            className="h-8 w-[145px] bg-white text-xs"
                                                            value={extendValue}
                                                            onChange={e => setTempExtendDates(prev => ({ ...prev, [assignment.id]: e.target.value }))}
                                                        />
                                                    </td>
                                                    <td className="border-b border-blue-100 px-4 py-3">
                                                        <div className="flex justify-end gap-2">
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                className="h-8 text-xs"
                                                                onClick={() => updateTempAssignment(assignment.id, { endDate: extendValue })}
                                                            >
                                                                Extend
                                                            </Button>
                                                            <Button
                                                                variant="ghost"
                                                                size="sm"
                                                                className="h-8 px-2 text-red-600 hover:bg-red-50 hover:text-red-700"
                                                                onClick={() => updateTempAssignment(assignment.id, { status: 'CANCELLED' })}
                                                            >
                                                                <XCircle className="h-4 w-4" />
                                                            </Button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </CardContent>
                    )}
                </Card>
            )}

            <Card className="glass-panel overflow-hidden border-white/30">
                <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <CardTitle className="text-lg text-slate-900">Agent Assignment Table</CardTitle>
                            <p className="mt-1 text-sm text-slate-500">Click any agent row to open assigned customers.</p>
                        </div>
                        <div className="flex items-center gap-3">
                            <Button
                                variant={showClosedLoans ? "default" : "outline"}
                                onClick={() => setShowClosedLoans(!showClosedLoans)}
                                className={showClosedLoans ? "bg-slate-700 text-white hover:bg-slate-800" : "bg-white text-slate-600 hover:bg-slate-50"}
                            >
                                {showClosedLoans ? "Showing Closed Only" : "Show Closed Loans"}
                            </Button>
                            <div className="relative w-full sm:w-[340px]">
                                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                                <Input
                                    placeholder="Search agents..."
                                    className="h-10 bg-white/90 pl-9"
                                    value={agentListSearch}
                                    onChange={(e) => setAgentListSearch(e.target.value)}
                                />
                            </div>
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[1080px] border-collapse text-sm">
                                <thead>
                                    <tr className="bg-slate-50 text-slate-600">
                                        <th className="w-12 border-b border-r border-slate-200 px-3 py-3 text-center"></th>
                                        <th className="border-b border-r border-slate-200 px-4 py-3 text-left font-semibold">Agent</th>
                                        <th className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold">Customers</th>
                                        <th className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold">Selected</th>
                                        <th className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold">Principal (₹)</th>
                                        <th className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold">Collected (₹)</th>
                                        <th className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold">Balance (₹)</th>
                                        <th className="border-b border-r border-slate-200 px-4 py-3 text-center font-semibold">Temporary</th>
                                        <th className="border-b border-slate-200 px-4 py-3 text-right font-semibold">Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visibleAgents.map((agent: any) => {
                                        const rawAgentCustomers = getRawAgentCustomers(agent.id)
                                        const agentCustomers = getAgentCustomers(agent.id)
                                        const totals = getCustomerTotals(rawAgentCustomers)
                                        const selectedCount = rawAgentCustomers.filter((c: any) => selectedCustomers.includes(c.id)).length
                                        const tempCount = activeTempAssignments.filter((assignment: any) => assignment.temporaryAgentId === agent.id).length
                                        const isExpanded = expandedAgent === agent.id

                                        return (
                                            <Fragment key={agent.id}>
                                                <tr
                                                    className={`cursor-pointer transition-colors ${isExpanded ? 'bg-violet-50/80' : 'bg-white hover:bg-slate-50'}`}
                                                    onClick={() => toggleExpand(agent.id)}
                                                >
                                                    <td className="border-b border-r border-slate-200 px-3 py-3 text-center">
                                                        {isExpanded ? (
                                                            <ChevronDown className="mx-auto h-5 w-5 text-violet-600" />
                                                        ) : (
                                                            <ChevronRight className="mx-auto h-5 w-5 text-slate-400" />
                                                        )}
                                                    </td>
                                                    <td className="border-b border-r border-slate-200 px-4 py-3">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="font-bold capitalize text-slate-900">{agent.username}</span>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation()
                                                                    updateMobileReassignAccess(agent.id, !agent.canMobileReassign)
                                                                }}
                                                                disabled={accessUpdating === agent.id}
                                                                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${agent.canMobileReassign ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}
                                                            >
                                                                {accessUpdating === agent.id ? "Saving" : agent.canMobileReassign ? "Mobile reassign on" : "Mobile reassign off"}
                                                            </button>
                                                        </div>
                                                    </td>
                                                    <td className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold text-slate-800">{rawAgentCustomers.length}</td>
                                                    <td className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold text-violet-700">{selectedCount}</td>
                                                    <td className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold text-slate-900">{formatCurrency(totals.principal)}</td>
                                                    <td className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold text-emerald-600">{formatCurrency(totals.collected)}</td>
                                                    <td className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold text-blue-600">{formatCurrency(totals.balance)}</td>
                                                    <td className="border-b border-r border-slate-200 px-4 py-3 text-center">
                                                        <span className={tempCount > 0 ? "rounded-full bg-blue-100 px-2.5 py-1 text-xs font-bold text-blue-700" : "text-slate-400"}>{tempCount}</span>
                                                    </td>
                                                    <td className="border-b border-slate-200 px-4 py-3 text-right">
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            className="h-8 text-violet-600 hover:bg-violet-50 hover:text-violet-700"
                                                        >
                                                            {isExpanded ? "Close" : "Open"}
                                                        </Button>
                                                    </td>
                                                </tr>
                                                {isExpanded && (
                                                    <tr className="bg-white">
                                                        <td colSpan={10} className="border-b border-slate-200 p-4">
                                                            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                                                                <div>
                                                                    <p className="text-sm font-bold capitalize text-slate-900">{agent.username} Customers</p>
                                                                    <p className="text-xs text-slate-500">{agentCustomers.length} shown from {rawAgentCustomers.length} assigned</p>
                                                                </div>
                                                                <div className="relative w-full sm:w-[420px]">
                                                                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                                                                    <Input
                                                                        placeholder="Search customers by name, CID, or phone..."
                                                                        className="h-10 bg-slate-50 pl-9"
                                                                        value={agentSearch[agent.id] || ""}
                                                                        onChange={(e) => setAgentSearch(prev => ({ ...prev, [agent.id]: e.target.value }))}
                                                                    />
                                                                </div>
                                                            </div>
                                                            {renderCustomerTable(agentCustomers, "No customers found for this agent")}
                                                        </td>
                                                    </tr>
                                                )}
                                            </Fragment>
                                        )
                                    })}

                                    {showUnassignedRow && (() => {
                                        const unassignedSearch = agentSearch[unassignedKey]?.toLowerCase() || ""
                                        const filteredUnassigned = unassignedSearch
                                            ? unassignedCustomers.filter((c: any) =>
                                                c.name?.toLowerCase().includes(unassignedSearch) ||
                                                c.customerCode?.toLowerCase().includes(unassignedSearch) ||
                                                c.phone?.includes(unassignedSearch)
                                            )
                                            : unassignedCustomers
                                        const totals = getCustomerTotals(unassignedCustomers)
                                        const selectedCount = unassignedCustomers.filter((c: any) => selectedCustomers.includes(c.id)).length
                                        const isExpanded = expandedAgent === unassignedKey

                                        return (
                                            <Fragment key={unassignedKey}>
                                                <tr
                                                    className={`cursor-pointer transition-colors ${isExpanded ? 'bg-orange-50/80' : 'bg-white hover:bg-orange-50/30'}`}
                                                    onClick={() => toggleExpand(unassignedKey)}
                                                >
                                                    <td className="border-b border-r border-slate-200 px-3 py-3 text-center">
                                                        {isExpanded ? (
                                                            <ChevronDown className="mx-auto h-5 w-5 text-orange-600" />
                                                        ) : (
                                                            <ChevronRight className="mx-auto h-5 w-5 text-slate-400" />
                                                        )}
                                                    </td>
                                                    <td className="border-b border-r border-slate-200 px-4 py-3">
                                                        <div className="flex items-center gap-2">
                                                            <span className="font-bold text-slate-900">Unassigned Customers</span>
                                                            <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-bold uppercase text-orange-700">Needs Agent</span>
                                                        </div>
                                                    </td>
                                                    <td className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold text-slate-800">{unassignedCustomers.length}</td>
                                                    <td className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold text-violet-700">{selectedCount}</td>
                                                    <td className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold text-slate-900">{formatCurrency(totals.principal)}</td>
                                                    <td className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold text-emerald-600">{formatCurrency(totals.collected)}</td>
                                                    <td className="border-b border-r border-slate-200 px-4 py-3 text-right font-semibold text-blue-600">{formatCurrency(totals.balance)}</td>
                                                    <td className="border-b border-r border-slate-200 px-4 py-3 text-center text-slate-400">0</td>
                                                    <td className="border-b border-slate-200 px-4 py-3 text-right">
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            className="h-8 text-orange-600 hover:bg-orange-50 hover:text-orange-700"
                                                        >
                                                            {isExpanded ? "Close" : "Open"}
                                                        </Button>
                                                    </td>
                                                </tr>
                                                {isExpanded && (
                                                    <tr className="bg-white">
                                                        <td colSpan={10} className="border-b border-slate-200 p-4">
                                                            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                                                                <div>
                                                                    <p className="text-sm font-bold text-slate-900">Unassigned Customers</p>
                                                                    <p className="text-xs text-slate-500">{filteredUnassigned.length} shown from {unassignedCustomers.length} customers</p>
                                                                </div>
                                                                <div className="relative w-full sm:w-[420px]">
                                                                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                                                                    <Input
                                                                        placeholder="Search customers by name, CID, or phone..."
                                                                        className="h-10 bg-slate-50 pl-9"
                                                                        value={agentSearch[unassignedKey] || ""}
                                                                        onChange={(e) => setAgentSearch(prev => ({ ...prev, [unassignedKey]: e.target.value }))}
                                                                    />
                                                                </div>
                                                            </div>
                                                            {renderCustomerTable(filteredUnassigned, "No unassigned customers found", "Assign")}
                                                        </td>
                                                    </tr>
                                                )}
                                            </Fragment>
                                        )
                                    })()}

                                    {visibleAgents.length === 0 && !showUnassignedRow && (
                                        <tr>
                                            <td colSpan={10} className="px-4 py-10 text-center text-sm text-slate-400">No agents found</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Agent Cards */}
            <div className="hidden">
                {agents.map(agent => {
                    const agentCustomers = getAgentCustomers(agent.id)
                    const totalAssigned = customers.filter((c: any) => c.agentId === agent.id).length
                    const isExpanded = expandedAgent === agent.id

                    return (
                        <Card key={agent.id} className="glass-panel border-white/20 overflow-hidden">
                            <CardHeader
                                className="cursor-pointer hover:bg-white/10 transition-colors"
                                onClick={() => toggleExpand(agent.id)}
                            >
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        {isExpanded ? (
                                            <ChevronDown className="h-5 w-5 text-violet-600" />
                                        ) : (
                                            <ChevronRight className="h-5 w-5 text-slate-400" />
                                        )}
                                        <CardTitle className="text-lg capitalize">{agent.username}</CardTitle>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <div className="flex items-center gap-1 px-3 py-1 rounded-full bg-violet-100 text-violet-700 text-sm font-medium">
                                            <Users className="h-3.5 w-3.5" />
                                            {totalAssigned} customers
                                        </div>
                                    </div>
                                </div>
                            </CardHeader>

                            {isExpanded && (
                                <CardContent className="pt-0">
                                    <div className="mb-4 mt-2 px-1">
                                        <div className="relative">
                                            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                                            <Input 
                                                placeholder="Search customers by name, CID, or phone..." 
                                                className="pl-9 bg-slate-50 border-slate-200"
                                                value={agentSearch[agent.id] || ""}
                                                onChange={(e) => setAgentSearch(prev => ({...prev, [agent.id]: e.target.value}))}
                                                onClick={(e) => e.stopPropagation()}
                                            />
                                        </div>
                                    </div>
                                    {agentCustomers.length === 0 ? (
                                        <p className="text-sm text-slate-400 py-4 text-center">No customers found</p>
                                    ) : (
                                        <div className="border rounded-lg overflow-hidden overflow-x-auto">
                                            <table className="w-full text-sm whitespace-nowrap border-collapse">
                                                <thead>
                                                    <tr className="bg-slate-50/50">
                                                        <th className="border border-slate-200 py-2.5 px-3 w-10 text-center">
                                                            <input 
                                                                type="checkbox" 
                                                                className="rounded border-slate-300 text-violet-600 focus:ring-violet-500 w-4 h-4 cursor-pointer"
                                                                checked={agentCustomers.length > 0 && agentCustomers.every((c: any) => selectedCustomers.includes(c.id))}
                                                                onChange={() => toggleAllInList(agentCustomers)}
                                                            />
                                                        </th>
                                                        <th className="border border-slate-200 text-left py-2.5 px-3 font-semibold text-slate-600">CID</th>
                                                        <th className="border border-slate-200 text-left py-2.5 px-3 font-semibold text-slate-600">Customer Name</th>
                                                        <th className="border border-slate-200 text-left py-2.5 px-3 font-semibold text-slate-600">Issue Date</th>
                                                        <th className="border border-slate-200 text-right py-2.5 px-3 font-semibold text-slate-600">Principal (₹)</th>
                                                        <th className="border border-slate-200 text-right py-2.5 px-3 font-semibold text-slate-600">Collected (₹)</th>
                                                        <th className="border border-slate-200 text-right py-2.5 px-3 font-semibold text-slate-600">Balance (₹)</th>
                                                        <th className="border border-slate-200 text-center py-2.5 px-3 font-semibold text-slate-600">Status</th>
                                                        <th className="border border-slate-200 text-right py-2.5 px-3 font-semibold text-slate-600">Action</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {agentCustomers.map((customer: any) => {
                                                        const { principal, balance, collected, issueDate } = getCustomerLoanData(customer);
                                                        return (
                                                            <tr key={customer.id} className={`hover:bg-slate-50/50 transition-colors ${selectedCustomers.includes(customer.id) ? 'bg-violet-50/50' : ''}`}>
                                                                <td className="border border-slate-200 py-2.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                                                                    <input 
                                                                        type="checkbox" 
                                                                        className="rounded border-slate-300 text-violet-600 focus:ring-violet-500 w-4 h-4 cursor-pointer"
                                                                        checked={selectedCustomers.includes(customer.id)}
                                                                        onChange={() => toggleSelection(customer.id)}
                                                                    />
                                                                </td>
                                                                <td className="border border-slate-200 py-2.5 px-3 font-mono text-xs text-slate-500">{customer.customerCode}</td>
                                                                <td className="border border-slate-200 py-2.5 px-3 font-medium text-slate-800">{displayCustomerName(customer.name)}</td>
                                                                <td className="border border-slate-200 py-2.5 px-3 text-slate-500">{issueDate ? new Date(issueDate).toLocaleDateString('en-IN') : "—"}</td>
                                                                <td className="border border-slate-200 py-2.5 px-3 text-right font-medium">₹{principal.toLocaleString('en-IN')}</td>
                                                                <td className="border border-slate-200 py-2.5 px-3 text-right text-emerald-600 font-medium">₹{collected.toLocaleString('en-IN')}</td>
                                                                <td className="border border-slate-200 py-2.5 px-3 text-right text-blue-600 font-medium">₹{balance.toLocaleString('en-IN')}</td>
                                                                <td className="border border-slate-200 py-2.5 px-3 text-center">
                                                                    <span className={`text-[10px] uppercase font-bold tracking-wider px-2 py-1 rounded-full ${customer.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                                                                        {customer.status}
                                                                    </span>
                                                                </td>
                                                                <td className="border border-slate-200 py-2.5 px-3 text-right">
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        onClick={(e) => { e.stopPropagation(); openReassign(customer) }}
                                                                        className="text-violet-600 hover:text-violet-700 hover:bg-violet-50 h-8 px-2"
                                                                    >
                                                                        <ArrowRightLeft className="h-3.5 w-3.5 mr-1.5" /> Reassign
                                                                    </Button>
                                                                </td>
                                                            </tr>
                                                        )
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </CardContent>
                            )}
                        </Card>
                    )
                })}

                {/* Unassigned Customers */}
                {unassignedCustomers.length > 0 && (
                    <Card className="glass-panel border-orange-200/30 overflow-hidden">
                        <CardHeader>
                            <CardTitle className="text-lg text-orange-600">⚠ Unassigned Customers ({unassignedCustomers.length})</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="border rounded-lg overflow-hidden overflow-x-auto">
                                <table className="w-full text-sm whitespace-nowrap border-collapse">
                                    <thead>
                                        <tr className="bg-orange-50/50">
                                            <th className="border border-slate-200 py-2.5 px-3 w-10 text-center">
                                                <input 
                                                    type="checkbox" 
                                                    className="rounded border-slate-300 text-violet-600 focus:ring-violet-500 w-4 h-4 cursor-pointer"
                                                    checked={unassignedCustomers.length > 0 && unassignedCustomers.every((c: any) => selectedCustomers.includes(c.id))}
                                                    onChange={() => toggleAllInList(unassignedCustomers)}
                                                />
                                            </th>
                                            <th className="border border-slate-200 text-left py-2.5 px-3 font-semibold text-slate-600">CID</th>
                                            <th className="border border-slate-200 text-left py-2.5 px-3 font-semibold text-slate-600">Customer Name</th>
                                            <th className="border border-slate-200 text-left py-2.5 px-3 font-semibold text-slate-600">Issue Date</th>
                                            <th className="border border-slate-200 text-right py-2.5 px-3 font-semibold text-slate-600">Principal (₹)</th>
                                            <th className="border border-slate-200 text-right py-2.5 px-3 font-semibold text-slate-600">Balance (₹)</th>
                                            <th className="border border-slate-200 text-right py-2.5 px-3 font-semibold text-slate-600">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {unassignedCustomers.map((customer: any) => {
                                            const { principal, balance, issueDate } = getCustomerLoanData(customer);
                                            return (
                                                <tr key={customer.id} className={`hover:bg-orange-50/30 transition-colors ${selectedCustomers.includes(customer.id) ? 'bg-violet-50/50' : ''}`}>
                                                    <td className="border border-slate-200 py-2.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                                                        <input 
                                                            type="checkbox" 
                                                            className="rounded border-slate-300 text-violet-600 focus:ring-violet-500 w-4 h-4 cursor-pointer"
                                                            checked={selectedCustomers.includes(customer.id)}
                                                            onChange={() => toggleSelection(customer.id)}
                                                        />
                                                    </td>
                                                    <td className="border border-slate-200 py-2.5 px-3 font-mono text-xs text-slate-500">{customer.customerCode}</td>
                                                    <td className="border border-slate-200 py-2.5 px-3 font-medium text-slate-800">{displayCustomerName(customer.name)}</td>
                                                    <td className="border border-slate-200 py-2.5 px-3 text-slate-500">{issueDate ? new Date(issueDate).toLocaleDateString('en-IN') : "—"}</td>
                                                    <td className="border border-slate-200 py-2.5 px-3 text-right font-medium">₹{principal.toLocaleString('en-IN')}</td>
                                                    <td className="border border-slate-200 py-2.5 px-3 text-right text-blue-600 font-medium">₹{balance.toLocaleString('en-IN')}</td>
                                                    <td className="border border-slate-200 py-2.5 px-3 text-right">
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => openReassign(customer)}
                                                            className="text-orange-600 hover:text-orange-700 h-8 px-2 hover:bg-orange-50"
                                                        >
                                                            <ArrowRightLeft className="h-3.5 w-3.5 mr-1.5" /> Assign
                                                        </Button>
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </CardContent>
                    </Card>
                )}
            </div>

            {/* Reassign Dialog */}
            <Dialog open={reassignOpen} onOpenChange={setReassignOpen}>
                <DialogContent className="glass-panel">
                    <DialogHeader>
                        <DialogTitle>
                            {reassignCustomer?.agentId ? "Reassign" : "Assign"} Customer
                        </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4">
                        <div className="p-3 rounded-lg bg-slate-50/50">
                            <p className="text-sm text-slate-500">Customer</p>
                            <p className="font-medium text-slate-800">{displayCustomerName(reassignCustomer?.name)} ({reassignCustomer?.customerCode})</p>
                            <p className="mt-1 text-xs font-medium text-slate-500">
                                Current agent: {agents.find(a => a.id === reassignCurrentAgentId)?.username || "Unassigned"}
                            </p>
                        </div>
                        <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1">
                            <button
                                type="button"
                                onClick={() => {
                                    setAssignmentMode("PERMANENT")
                                    setTargetAgentId("")
                                }}
                                className={`rounded-md px-3 py-2 text-sm font-bold transition-colors ${assignmentMode === "PERMANENT" ? "bg-white text-violet-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
                            >
                                Permanent
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setAssignmentMode("TEMPORARY")
                                    setTargetAgentId("")
                                }}
                                className={`rounded-md px-3 py-2 text-sm font-bold transition-colors ${assignmentMode === "TEMPORARY" ? "bg-white text-blue-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
                            >
                                Temporary
                            </button>
                        </div>
                        <div>
                            <Label>{assignmentMode === "TEMPORARY" ? "Temporary Agent" : "New Permanent Agent"}</Label>
                            <select
                                className="w-full mt-1 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-500"
                                value={targetAgentId}
                                onChange={e => setTargetAgentId(e.target.value)}
                            >
                                <option value="">Select an agent...</option>
                                {agents
                                    .filter(a => assignmentMode === "TEMPORARY"
                                        ? a.id !== reassignCurrentAgentId
                                        : a.id !== reassignCustomer?.agentId
                                    )
                                    .map(a => (
                                        <option key={a.id} value={a.id}>
                                            {a.username} ({customers.filter((c: any) => c.agentId === a.id).length} customers)
                                        </option>
                                    ))
                                }
                            </select>
                        </div>
                        {assignmentMode === "TEMPORARY" && (
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <Label>Start Date</Label>
                                    <Input type="date" className="mt-1" value={tempStartDate} onChange={e => setTempStartDate(e.target.value)} />
                                </div>
                                <div>
                                    <Label>End Date</Label>
                                    <Input type="date" className="mt-1" value={tempEndDate} onChange={e => setTempEndDate(e.target.value)} />
                                </div>
                            </div>
                        )}
                        <div>
                            <Label>Reason</Label>
                            <Input className="mt-1" placeholder="Leave, route change, or note" value={reassignReason} onChange={e => setReassignReason(e.target.value)} />
                        </div>
                        <Button
                            onClick={handleReassign}
                            disabled={!targetAgentId || reassigning}
                            className={`w-full text-white font-medium ${assignmentMode === "TEMPORARY" ? "bg-blue-600 hover:bg-blue-700" : "bg-violet-600 hover:bg-violet-700"}`}
                        >
                            {reassigning ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                            {assignmentMode === "TEMPORARY" ? "Confirm Temporary Assignment" : reassignCustomer?.agentId ? "Confirm Permanent Reassignment" : "Confirm Permanent Assignment"}
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    )
}
