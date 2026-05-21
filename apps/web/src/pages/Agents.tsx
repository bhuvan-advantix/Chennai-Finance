import { Fragment, useState, useEffect } from "react"
import axios from "axios"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { UserPlus, Loader2, ChevronRight, ChevronDown, ArrowRightLeft, Users, Search, CheckSquare, CalendarClock, XCircle, UserCog, ShieldCheck, Smartphone, Ban, KeyRound, Save, Trash2, Eye, EyeOff } from "lucide-react"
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
    const [accounts, setAccounts] = useState<any[]>([])
    const [customers, setCustomers] = useState<any[]>([])
    const [tempAssignments, setTempAssignments] = useState<any[]>([])
    const [loading, setLoading] = useState(true)
    const [expandedAgent, setExpandedAgent] = useState<string | null>(null)
    const [tempAssignmentsOpen, setTempAssignmentsOpen] = useState(false)
    const [agentListSearch, setAgentListSearch] = useState("")
    const [accountSearch, setAccountSearch] = useState("")
    const [agentSearch, setAgentSearch] = useState<Record<string, string>>({})
    const [showClosedLoans, setShowClosedLoans] = useState(false)

    // Create Agent
    const [createOpen, setCreateOpen] = useState(false)
    const [newUsername, setNewUsername] = useState("")
    const [newPin, setNewPin] = useState("")
    const [newConfirmPin, setNewConfirmPin] = useState("")
    const [showNewPin, setShowNewPin] = useState(false)
    const [showNewConfirmPin, setShowNewConfirmPin] = useState(false)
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
    const [accountUpdating, setAccountUpdating] = useState<string | null>(null)
    const [accountDeleting, setAccountDeleting] = useState<string | null>(null)
    const [accountDialogOpen, setAccountDialogOpen] = useState(false)
    const [editingAccount, setEditingAccount] = useState<any>(null)
    const [editUsername, setEditUsername] = useState("")
    const [editPassword, setEditPassword] = useState("")
    const [editConfirmPassword, setEditConfirmPassword] = useState("")
    const [editPin, setEditPin] = useState("")
    const [editConfirmPin, setEditConfirmPin] = useState("")
    const [savingAccount, setSavingAccount] = useState(false)
    const [showEditPassword, setShowEditPassword] = useState(false)
    const [showEditConfirmPassword, setShowEditConfirmPassword] = useState(false)
    const [showEditPin, setShowEditPin] = useState(false)
    const [showEditConfirmPin, setShowEditConfirmPin] = useState(false)

    const token = localStorage.getItem("token")
    const headers = { Authorization: `Bearer ${token}` }
    const currentUser = (() => {
        try {
            return JSON.parse(localStorage.getItem("user") || "null")
        } catch {
            return null
        }
    })()

    const fetchData = async () => {
        setLoading(true)
        try {
            const [agentsRes, customersRes] = await Promise.all([
                axios.get(`${API_URL}/auth/users`, { headers }),
                axios.get(`${API_URL}/customers?limit=1000`, { headers }),
            ])
            const tempRes = await axios.get(`${API_URL}/customers/temp-reassignments`, { headers })
            const users = agentsRes.data || []
            setAccounts(users)
            setAgents(users.filter((u: any) => u.role === "AGENT"))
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
        if (!newUsername || !newPin || !newConfirmPin) return
        if (newPin !== newConfirmPin) {
            alert("PINs do not match")
            return
        }
        setCreating(true)
        try {
            await axios.post(`${API_URL}/auth/register`, {
                username: newUsername,
                pin: newPin,
                role: "AGENT",
            }, { headers })
            setCreateOpen(false)
            setNewUsername("")
            setNewPin("")
            setNewConfirmPin("")
            setShowNewPin(false)
            setShowNewConfirmPin(false)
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
            setAccounts(prev => prev.map((account: any) => account.id === agentId ? { ...account, ...res.data } : account))
        } catch (err: any) {
            alert(err.response?.data?.error || "Failed to update mobile access")
        } finally {
            setAccessUpdating(null)
        }
    }

    const openAccountEditor = (account: any) => {
        setEditingAccount(account)
        setEditUsername(account.username || "")
        setEditPassword("")
        setEditConfirmPassword("")
        setEditPin("")
        setEditConfirmPin("")
        setShowEditPassword(false)
        setShowEditConfirmPassword(false)
        setShowEditPin(false)
        setShowEditConfirmPin(false)
        setAccountDialogOpen(true)
    }

    const updateAccountInState = (updated: any) => {
        if (!updated) return
        setAccounts(prev => prev.map((account: any) => account.id === updated.id ? { ...account, ...updated } : account))
        setAgents(prev => prev.map((agent: any) => agent.id === updated.id ? { ...agent, ...updated } : agent))
        if (currentUser?.id === updated.id) {
            localStorage.setItem("user", JSON.stringify({ ...currentUser, username: updated.username, role: updated.role, canMobileReassign: updated.canMobileReassign }))
        }
    }

    const handleSaveAccount = async () => {
        if (!editingAccount) return
        const username = editUsername.trim()
        if (!username) {
            alert("Username is required")
            return
        }
        if (editingAccount.role === "AGENT") {
            if (!editPin || !editConfirmPin) {
                alert("Mobile PIN and confirmation are required")
                return
            }
            if (editPin !== editConfirmPin) {
                alert("PINs do not match")
                return
            }
        } else {
            if (!editPassword || !editConfirmPassword) {
                alert("Password and confirmation are required")
                return
            }
            if (editPassword !== editConfirmPassword) {
                alert("Passwords do not match")
                return
            }
        }
        setSavingAccount(true)
        try {
            const payload: any = { username }
            if (editingAccount.role === "AGENT") {
                payload.pin = editPin
            } else {
                payload.password = editPassword
            }
            const res = await axios.patch(`${API_URL}/auth/users/${editingAccount.id}/account`, payload, { headers })
            updateAccountInState(res.data)
            setAccountDialogOpen(false)
            setEditingAccount(null)
        } catch (err: any) {
            alert(err.response?.data?.error || "Failed to update account")
        } finally {
            setSavingAccount(false)
        }
    }

    const toggleAccountBlock = async (account: any) => {
        if (account.id === currentUser?.id) {
            alert("You cannot block the account you are currently using")
            return
        }
        setAccountUpdating(account.id)
        try {
            const res = await axios.patch(`${API_URL}/auth/users/${account.id}/account`, { isBlocked: !account.isBlocked }, { headers })
            updateAccountInState(res.data)
        } catch (err: any) {
            alert(err.response?.data?.error || "Failed to update block status")
        } finally {
            setAccountUpdating(null)
        }
    }

    const deleteAgentAccount = async (account: any) => {
        if (account.role !== "AGENT") {
            alert("Only agent accounts can be deleted here")
            return
        }
        const confirmed = window.confirm(`Remove login for "${account.username}"?\n\nPast customers, collections, and reports will stay safely stored. If this agent has history, the account will be archived and blocked instead of physically deleted.`)
        if (!confirmed) return

        setAccountDeleting(account.id)
        try {
            await axios.delete(`${API_URL}/auth/users/${account.id}`, { headers })
            setAccounts(prev => prev.filter((item: any) => item.id !== account.id))
            setAgents(prev => prev.filter((item: any) => item.id !== account.id))
            if (expandedAgent === account.id) setExpandedAgent(null)
        } catch (err: any) {
            alert(err.response?.data?.error || "Failed to delete agent")
        } finally {
            setAccountDeleting(null)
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
    const visibleAccounts = accounts.filter((account: any) => {
        const searchTerm = accountSearch.trim().toLowerCase()
        if (!searchTerm) return true
        return (
            account.username?.toLowerCase().includes(searchTerm) ||
            account.role?.toLowerCase().includes(searchTerm) ||
            account.id?.toLowerCase().includes(searchTerm)
        )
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
                            <DialogDescription>Agents use username and mobile PIN only.</DialogDescription>
                        </DialogHeader>
                        <form onSubmit={handleCreate} className="space-y-4">
                            <div>
                                <Label htmlFor="username">Username</Label>
                                <Input id="username" value={newUsername} onChange={e => setNewUsername(e.target.value)} required />
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div>
                                    <Label htmlFor="pin">Mobile PIN</Label>
                                    <div className="relative mt-1">
                                        <Input
                                            id="pin"
                                            type={showNewPin ? "text" : "password"}
                                            inputMode="numeric"
                                            value={newPin}
                                            onChange={e => setNewPin(e.target.value)}
                                            maxLength={6}
                                            required
                                        />
                                        <button
                                            type="button"
                                            aria-label={showNewPin ? "Hide PIN" : "Show PIN"}
                                            onClick={() => setShowNewPin(prev => !prev)}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900"
                                        >
                                            {showNewPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                        </button>
                                    </div>
                                </div>
                                <div>
                                    <Label htmlFor="confirm-pin">Confirm PIN</Label>
                                    <div className="relative mt-1">
                                        <Input
                                            id="confirm-pin"
                                            type={showNewConfirmPin ? "text" : "password"}
                                            inputMode="numeric"
                                            value={newConfirmPin}
                                            onChange={e => setNewConfirmPin(e.target.value)}
                                            maxLength={6}
                                            required
                                        />
                                        <button
                                            type="button"
                                            aria-label={showNewConfirmPin ? "Hide PIN confirmation" : "Show PIN confirmation"}
                                            onClick={() => setShowNewConfirmPin(prev => !prev)}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900"
                                        >
                                            {showNewConfirmPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                        </button>
                                    </div>
                                </div>
                            </div>
                            <Button type="submit" disabled={creating} className="w-full bg-violet-600 hover:bg-violet-700">
                                {creating ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                                Create Agent
                            </Button>
                        </form>
                    </DialogContent>
                </Dialog>
            </div>

            <Card className="glass-panel overflow-hidden border-white/30">
                <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <CardTitle className="flex items-center gap-2 text-lg text-slate-900">
                                <ShieldCheck className="h-5 w-5 text-violet-600" /> Account Access
                            </CardTitle>
                            <p className="mt-1 text-sm text-slate-500">Admin and owner can manage login details, blocking, and mobile reassignment.</p>
                        </div>
                        <div className="relative w-full sm:w-[320px]">
                            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                            <Input
                                placeholder="Search accounts..."
                                className="h-10 bg-white/90 pl-9"
                                value={accountSearch}
                                onChange={(e) => setAccountSearch(e.target.value)}
                            />
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[1040px] table-fixed border-collapse text-sm">
                                <colgroup>
                                    <col className="w-[30%]" />
                                    <col className="w-[10%]" />
                                    <col className="w-[18%]" />
                                    <col className="w-[12%]" />
                                    <col className="w-[30%]" />
                                </colgroup>
                                <thead>
                                    <tr className="bg-slate-50 text-slate-600">
                                        <th className="border-b border-r border-slate-200 px-4 py-3 text-left font-semibold">Account</th>
                                        <th className="border-b border-r border-slate-200 px-4 py-3 text-left font-semibold">Role</th>
                                        <th className="border-b border-r border-slate-200 px-4 py-3 text-center font-semibold">Mobile Reassign</th>
                                        <th className="border-b border-r border-slate-200 px-4 py-3 text-center font-semibold">Login Status</th>
                                        <th className="border-b border-slate-200 px-4 py-3 text-right font-semibold">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visibleAccounts.map((account: any) => {
                                        const isAgent = account.role === "AGENT"
                                        const isCurrent = account.id === currentUser?.id
                                        return (
                                            <tr key={account.id} className="bg-white transition-colors hover:bg-slate-50">
                                                <td className="border-b border-r border-slate-200 px-4 py-3">
                                                    <div className="flex items-center gap-3">
                                                        <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${account.isBlocked ? "bg-red-50 text-red-600" : "bg-violet-50 text-violet-600"}`}>
                                                            <UserCog className="h-4 w-4" />
                                                        </div>
                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-2">
                                                                <span className="truncate font-bold text-slate-900">{account.username}</span>
                                                                {isCurrent && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-700">You</span>}
                                                            </div>
                                                            <p className="truncate text-xs text-slate-400">ID {account.id}</p>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="border-b border-r border-slate-200 px-4 py-3">
                                                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${account.role === "AGENT" ? "bg-slate-100 text-slate-600" : "bg-violet-100 text-violet-700"}`}>
                                                        {account.role}
                                                    </span>
                                                </td>
                                                <td className="border-b border-r border-slate-200 px-4 py-3 text-center">
                                                    {isAgent ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => updateMobileReassignAccess(account.id, !account.canMobileReassign)}
                                                            disabled={accessUpdating === account.id || account.isBlocked}
                                                            className={`inline-flex min-w-[150px] items-center justify-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                                                                account.canMobileReassign
                                                                    ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
                                                                    : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                                                            } disabled:cursor-not-allowed disabled:opacity-60`}
                                                        >
                                                            {accessUpdating === account.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Smartphone className="h-3.5 w-3.5" />}
                                                            {account.canMobileReassign ? "Enabled" : "Disabled"}
                                                        </button>
                                                    ) : (
                                                        <span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700">Admin access</span>
                                                    )}
                                                </td>
                                                <td className="border-b border-r border-slate-200 px-4 py-3 text-center">
                                                    <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${account.isBlocked ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"}`}>
                                                        {account.isBlocked ? "Blocked" : "Active"}
                                                    </span>
                                                </td>
                                                <td className="border-b border-slate-200 px-4 py-3">
                                                    <div className="grid grid-cols-[112px_78px_82px] justify-end gap-2">
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            className="h-9 w-full justify-center bg-white"
                                                            onClick={() => openAccountEditor(account)}
                                                        >
                                                            <KeyRound className="mr-1 h-3.5 w-3.5" /> Edit
                                                        </Button>
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            disabled={accountUpdating === account.id || isCurrent}
                                                            onClick={() => toggleAccountBlock(account)}
                                                            className={`h-9 w-full justify-center border border-transparent ${account.isBlocked ? "text-emerald-700 hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-800" : "text-red-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700"} disabled:cursor-not-allowed disabled:opacity-50`}
                                                        >
                                                            {accountUpdating === account.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Ban className="mr-1 h-3.5 w-3.5" />}
                                                            {account.isBlocked ? "Unblock" : "Block"}
                                                        </Button>
                                                        {isAgent && (
                                                            <Button
                                                                variant="ghost"
                                                                size="sm"
                                                                disabled={accountDeleting === account.id}
                                                                onClick={() => deleteAgentAccount(account)}
                                                                className="h-9 w-full justify-center border border-transparent text-red-700 hover:border-red-200 hover:bg-red-50 hover:text-red-800 disabled:cursor-not-allowed disabled:opacity-50"
                                                            >
                                                                {accountDeleting === account.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Trash2 className="mr-1 h-3.5 w-3.5" />}
                                                                Delete
                                                            </Button>
                                                        )}
                                                        {!isAgent && (
                                                            <span className="h-9" aria-hidden="true" />
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                    {visibleAccounts.length === 0 && (
                                        <tr>
                                            <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-400">No accounts found</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </CardContent>
            </Card>

            <Dialog open={accountDialogOpen} onOpenChange={setAccountDialogOpen}>
                <DialogContent className="max-w-xl border border-slate-200 bg-white p-0 text-slate-950 shadow-2xl">
                    <DialogHeader>
                        <div className="px-6 pt-6">
                            <DialogTitle className="text-xl font-bold text-slate-950">Edit Login</DialogTitle>
                        </div>
                        <DialogDescription className="px-6 text-sm font-medium leading-6 text-slate-600">
                            {editingAccount?.role === "AGENT"
                                ? "Update the real agent login. Agents use username and mobile PIN only."
                                : "Update the real admin login. Username, password, and confirmation are required."
                            }
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-5 px-6">
                        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                            <p className="text-sm font-bold text-slate-900">{editingAccount?.username}</p>
                            <p className="text-xs font-semibold text-slate-500">{editingAccount?.role} account</p>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="edit-username" className="font-semibold text-slate-800">Username</Label>
                            <Input id="edit-username" className="h-11 bg-white text-slate-950" value={editUsername} onChange={e => setEditUsername(e.target.value)} required />
                        </div>
                        {editingAccount?.role !== "AGENT" && (
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-2">
                                    <Label htmlFor="edit-password" className="font-semibold text-slate-800">New Password</Label>
                                    <div className="relative">
                                        <Input
                                            id="edit-password"
                                            className="h-11 bg-white pr-10 text-slate-950"
                                            type={showEditPassword ? "text" : "password"}
                                            value={editPassword}
                                            onChange={e => setEditPassword(e.target.value)}
                                            placeholder="Enter password"
                                            required
                                        />
                                        <button
                                            type="button"
                                            aria-label={showEditPassword ? "Hide password" : "Show password"}
                                            onClick={() => setShowEditPassword(prev => !prev)}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900"
                                        >
                                            {showEditPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                        </button>
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="edit-confirm-password" className="font-semibold text-slate-800">Confirm Password</Label>
                                    <div className="relative">
                                        <Input
                                            id="edit-confirm-password"
                                            className="h-11 bg-white pr-10 text-slate-950"
                                            type={showEditConfirmPassword ? "text" : "password"}
                                            value={editConfirmPassword}
                                            onChange={e => setEditConfirmPassword(e.target.value)}
                                            placeholder="Confirm password"
                                            required
                                        />
                                        <button
                                            type="button"
                                            aria-label={showEditConfirmPassword ? "Hide password confirmation" : "Show password confirmation"}
                                            onClick={() => setShowEditConfirmPassword(prev => !prev)}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900"
                                        >
                                            {showEditConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                        {editingAccount?.role === "AGENT" && (
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-2">
                                    <Label htmlFor="edit-pin" className="font-semibold text-slate-800">New Mobile PIN</Label>
                                    <div className="relative">
                                        <Input
                                            id="edit-pin"
                                            className="h-11 bg-white pr-10 text-slate-950"
                                            type={showEditPin ? "text" : "password"}
                                            inputMode="numeric"
                                            maxLength={6}
                                            value={editPin}
                                            onChange={e => setEditPin(e.target.value)}
                                            placeholder="4 to 6 digits"
                                            required
                                        />
                                        <button
                                            type="button"
                                            aria-label={showEditPin ? "Hide PIN" : "Show PIN"}
                                            onClick={() => setShowEditPin(prev => !prev)}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900"
                                        >
                                            {showEditPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                        </button>
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="edit-confirm-pin" className="font-semibold text-slate-800">Confirm Mobile PIN</Label>
                                    <div className="relative">
                                        <Input
                                            id="edit-confirm-pin"
                                            className="h-11 bg-white pr-10 text-slate-950"
                                            type={showEditConfirmPin ? "text" : "password"}
                                            inputMode="numeric"
                                            maxLength={6}
                                            value={editConfirmPin}
                                            onChange={e => setEditConfirmPin(e.target.value)}
                                            placeholder="Confirm PIN"
                                            required
                                        />
                                        <button
                                            type="button"
                                            aria-label={showEditConfirmPin ? "Hide PIN confirmation" : "Show PIN confirmation"}
                                            onClick={() => setShowEditConfirmPin(prev => !prev)}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900"
                                        >
                                            {showEditConfirmPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                    <DialogFooter className="border-t border-slate-100 bg-slate-50 px-6 py-4">
                        <Button variant="outline" onClick={() => setAccountDialogOpen(false)} disabled={savingAccount} className="bg-white">Cancel</Button>
                        <Button onClick={handleSaveAccount} disabled={savingAccount} className="bg-violet-600 text-white hover:bg-violet-700">
                            {savingAccount ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                            Save Login
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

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
                                <option key={a.id} value={a.id} disabled={a.isBlocked}>{a.username}{a.isBlocked ? " (blocked)" : ""}</option>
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
                                                                disabled={accessUpdating === agent.id || agent.isBlocked}
                                                                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${agent.canMobileReassign ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}
                                                            >
                                                                {accessUpdating === agent.id ? "Saving" : agent.canMobileReassign ? "Mobile reassign on" : "Mobile reassign off"}
                                                            </button>
                                                            {agent.isBlocked && (
                                                                <span className="rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-bold text-red-700">Blocked</span>
                                                            )}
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
                                        <option key={a.id} value={a.id} disabled={a.isBlocked}>
                                            {a.username} ({customers.filter((c: any) => c.agentId === a.id).length} customers){a.isBlocked ? " - blocked" : ""}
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
