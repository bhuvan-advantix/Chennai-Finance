import { useState, useEffect } from "react"
import axios from "axios"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { UserPlus, Loader2, ChevronRight, ChevronDown, ArrowRightLeft, Users } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

import { API_URL } from "@/lib/config"

export default function Agents() {
    const [agents, setAgents] = useState<any[]>([])
    const [customers, setCustomers] = useState<any[]>([])
    const [loading, setLoading] = useState(true)
    const [expandedAgent, setExpandedAgent] = useState<string | null>(null)

    // Create Agent
    const [createOpen, setCreateOpen] = useState(false)
    const [newUsername, setNewUsername] = useState("")
    const [newPassword, setNewPassword] = useState("")
    const [newPin, setNewPin] = useState("")
    const [creating, setCreating] = useState(false)

    // Reassign Customer
    const [reassignOpen, setReassignOpen] = useState(false)
    const [reassignCustomer, setReassignCustomer] = useState<any>(null)
    const [targetAgentId, setTargetAgentId] = useState("")
    const [reassigning, setReassigning] = useState(false)

    const token = localStorage.getItem("token")
    const headers = { Authorization: `Bearer ${token}` }

    const fetchData = async () => {
        setLoading(true)
        try {
            const [agentsRes, customersRes] = await Promise.all([
                axios.get(`${API_URL}/auth/users`, { headers }),
                axios.get(`${API_URL}/customers?limit=500`, { headers }),
            ])
            setAgents(agentsRes.data.filter((u: any) => u.role === "AGENT"))
            setCustomers(customersRes.data.data || customersRes.data)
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
        setReassigning(true)
        try {
            await axios.put(`${API_URL}/customers/${reassignCustomer.id}/reassign`, {
                agentId: targetAgentId,
            }, { headers })
            setReassignOpen(false)
            setReassignCustomer(null)
            setTargetAgentId("")
            fetchData()
        } catch (err: any) {
            alert(err.response?.data?.error || "Failed to reassign customer")
        } finally {
            setReassigning(false)
        }
    }

    const openReassign = (customer: any) => {
        setReassignCustomer(customer)
        setTargetAgentId("")
        setReassignOpen(true)
    }

    const toggleExpand = (agentId: string) => {
        setExpandedAgent(expandedAgent === agentId ? null : agentId)
    }

    const getAgentCustomers = (agentId: string) => {
        return customers.filter((c: any) => c.agentId === agentId)
    }

    const unassignedCustomers = customers.filter((c: any) => !c.agentId)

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
                        <Button className="bg-violet-600 hover:bg-violet-700 text-white">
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
                                <Label htmlFor="pin">PIN (optional)</Label>
                                <Input id="pin" value={newPin} onChange={e => setNewPin(e.target.value)} maxLength={6} />
                            </div>
                            <Button type="submit" disabled={creating} className="w-full bg-violet-600 hover:bg-violet-700">
                                {creating ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                                Create Agent
                            </Button>
                        </form>
                    </DialogContent>
                </Dialog>
            </div>

            {/* Agent Cards */}
            <div className="space-y-4">
                {agents.map(agent => {
                    const agentCustomers = getAgentCustomers(agent.id)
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
                                            {agentCustomers.length} customers
                                        </div>
                                    </div>
                                </div>
                            </CardHeader>

                            {isExpanded && (
                                <CardContent className="pt-0">
                                    {agentCustomers.length === 0 ? (
                                        <p className="text-sm text-slate-400 py-4 text-center">No customers assigned</p>
                                    ) : (
                                        <div className="border rounded-lg overflow-hidden">
                                            <table className="w-full text-sm">
                                                <thead>
                                                    <tr className="bg-slate-50/50">
                                                        <th className="text-left py-2 px-3 font-medium text-slate-600">CID</th>
                                                        <th className="text-left py-2 px-3 font-medium text-slate-600">Customer Name</th>
                                                        <th className="text-left py-2 px-3 font-medium text-slate-600">Phone</th>
                                                        <th className="text-left py-2 px-3 font-medium text-slate-600">Status</th>
                                                        <th className="text-right py-2 px-3 font-medium text-slate-600">Action</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {agentCustomers.map((customer: any) => (
                                                        <tr key={customer.id} className="border-t border-slate-100 hover:bg-slate-50/30">
                                                            <td className="py-2 px-3 font-mono text-xs text-slate-500">{customer.customerCode}</td>
                                                            <td className="py-2 px-3 font-medium text-slate-800">{customer.name}</td>
                                                            <td className="py-2 px-3 text-slate-500">{customer.phone || "—"}</td>
                                                            <td className="py-2 px-3">
                                                                <span className={`text-xs px-2 py-0.5 rounded-full ${customer.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                                                                    {customer.status}
                                                                </span>
                                                            </td>
                                                            <td className="py-2 px-3 text-right">
                                                                <Button
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    onClick={(e) => { e.stopPropagation(); openReassign(customer) }}
                                                                    className="text-violet-600 hover:text-violet-700 hover:bg-violet-50"
                                                                >
                                                                    <ArrowRightLeft className="h-3.5 w-3.5 mr-1" /> Reassign
                                                                </Button>
                                                            </td>
                                                        </tr>
                                                    ))}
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
                            <div className="border rounded-lg overflow-hidden">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="bg-orange-50/50">
                                            <th className="text-left py-2 px-3 font-medium text-slate-600">CID</th>
                                            <th className="text-left py-2 px-3 font-medium text-slate-600">Customer Name</th>
                                            <th className="text-right py-2 px-3 font-medium text-slate-600">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {unassignedCustomers.map((customer: any) => (
                                            <tr key={customer.id} className="border-t border-slate-100">
                                                <td className="py-2 px-3 font-mono text-xs text-slate-500">{customer.customerCode}</td>
                                                <td className="py-2 px-3 font-medium text-slate-800">{customer.name}</td>
                                                <td className="py-2 px-3 text-right">
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => openReassign(customer)}
                                                        className="text-orange-600 hover:text-orange-700"
                                                    >
                                                        <ArrowRightLeft className="h-3.5 w-3.5 mr-1" /> Assign
                                                    </Button>
                                                </td>
                                            </tr>
                                        ))}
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
                            <p className="font-medium text-slate-800">{reassignCustomer?.name} ({reassignCustomer?.customerCode})</p>
                        </div>
                        <div>
                            <Label>Select Agent</Label>
                            <select
                                className="w-full mt-1 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                                value={targetAgentId}
                                onChange={e => setTargetAgentId(e.target.value)}
                            >
                                <option value="">Select an agent...</option>
                                {agents
                                    .filter(a => a.id !== reassignCustomer?.agentId)
                                    .map(a => (
                                        <option key={a.id} value={a.id}>
                                            {a.username} ({getAgentCustomers(a.id).length} customers)
                                        </option>
                                    ))
                                }
                            </select>
                        </div>
                        <Button
                            onClick={handleReassign}
                            disabled={!targetAgentId || reassigning}
                            className="w-full bg-violet-600 hover:bg-violet-700"
                        >
                            {reassigning ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                            {reassignCustomer?.agentId ? "Reassign" : "Assign"} Customer
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    )
}
