import { useState, useEffect, useCallback } from "react"
import axios from "axios"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Plus, Search, Loader2 } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { AgGridReact } from 'ag-grid-react'
import { ModuleRegistry, AllCommunityModule } from 'ag-grid-community'
import type { ColDef, CellValueChangedEvent, ValueFormatterParams } from 'ag-grid-community'
import "ag-grid-community/styles/ag-grid.css"
import "ag-grid-community/styles/ag-theme-quartz.css"

ModuleRegistry.registerModules([AllCommunityModule])

import { API_URL } from "@/lib/config"

export default function Customers() {
    const [customers, setCustomers] = useState<any[]>([])
    const [agents, setAgents] = useState<any[]>([])
    const [isDialogOpen, setIsDialogOpen] = useState(false)
    const [creating, setCreating] = useState(false)

    // Form State
    const [newName, setNewName] = useState("")
    const [newPhone, setNewPhone] = useState("")
    const [newReference, setNewReference] = useState("")
    const [selectedAgent, setSelectedAgent] = useState("")

    // Search State
    const [search, setSearch] = useState("")

    const token = localStorage.getItem("token")

    useEffect(() => {
        fetchData()
    }, [])

    const fetchData = async () => {
        try {
            const config = { headers: { Authorization: `Bearer ${token}` } }
            const [custRes, agentsRes] = await Promise.all([
                axios.get(`${API_URL}/customers?limit=1000`, config),
                axios.get(`${API_URL}/auth/users`, config)
            ])
            setCustomers(custRes.data.data)
            const agentList = agentsRes.data.filter((u: any) => u.role === "AGENT")
            setAgents(agentList)
            if (agentList.length > 0) {
                setSelectedAgent(agentList[0].id)
            }
        } catch (e) {
            console.error(e)
        }
    }

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!newName) return

        try {
            setCreating(true)
            const config = { headers: { Authorization: `Bearer ${token}` } }
            await axios.post(`${API_URL}/customers`, {
                name: newName,
                phone: newPhone,
                reference: newReference,
                agentId: selectedAgent || undefined
            }, config)

            setIsDialogOpen(false)
            setNewName("")
            setNewPhone("")
            setNewReference("")
            fetchData()
        } catch (e) {
            console.error(e)
            alert("Failed to create customer")
        } finally {
            setCreating(false)
        }
    }

    const onCellValueChanged = useCallback(async (event: CellValueChangedEvent) => {
        try {
            const config = { headers: { Authorization: `Bearer ${token}` } }

            const updateData: any = {}
            if (event.colDef.field === "name") updateData.name = event.newValue
            if (event.colDef.field === "phone") updateData.phone = event.newValue
            if (event.colDef.field === "status") updateData.status = event.newValue
            if (event.colDef.field === "reference") updateData.reference = event.newValue

            // Handle Agent Change
            if (event.colDef.field === "agentName") {
                const newAgentName = event.newValue;
                if (!newAgentName) return;

                const matchedAgent = agents.find(a => a.username === newAgentName);
                if (matchedAgent) {
                    updateData.agentId = matchedAgent.id
                } else {
                    alert("Invalid agent selected")
                    return
                }
            }

            await axios.put(`${API_URL}/customers/${event.data.id}`, updateData, config)
            fetchData()
        } catch (e) {
            console.error(e)
            alert("Failed to update customer")
            fetchData()
        }
    }, [token, agents])

    // Filtered data for grid
    const gridData = customers.filter(c =>
        c.name.toLowerCase().includes(search.toLowerCase()) ||
        c.customerCode?.toLowerCase().includes(search.toLowerCase()) ||
        c.phone?.includes(search)
    ).map(c => ({
        ...c,
        agentName: c.agent?.username || ''
    }))

    const agentOptions = agents.map(a => a.username)

    const colDefs: ColDef[] = [
        { field: "customerCode", headerName: "CID", width: 100, cellStyle: { fontWeight: 'bold', color: '#6366f1' } },
        { field: "name", headerName: "Customer Name", flex: 1.5, filter: true, editable: true },
        { field: "reference", headerName: "Description", flex: 1.5, editable: true },
        { field: "phone", headerName: "Phone", flex: 1, editable: true },
        {
            field: "agentName",
            headerName: "Agent",
            flex: 1,
            editable: true,
            cellEditor: 'agSelectCellEditor',
            cellEditorParams: { values: agentOptions },
        },
        {
            field: "status",
            headerName: "Status",
            width: 120,
            editable: true,
            cellEditor: 'agSelectCellEditor',
            cellEditorParams: { values: ['ACTIVE', 'INACTIVE', 'CLOSED', 'PENDING'] },
            cellRenderer: (p: any) => {
                const colors: any = {
                    'ACTIVE': 'bg-green-100 text-green-700 border-green-200',
                    'CLOSED': 'bg-blue-100 text-blue-700 border-blue-200',
                    'PENDING': 'bg-amber-100 text-amber-700 border-amber-200',
                    'INACTIVE': 'bg-red-100 text-red-700 border-red-200'
                }
                return (
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${colors[p.value] || 'bg-gray-100'}`}>
                        {p.value}
                    </span>
                )
            }
        },
        {
            field: "createdAt",
            headerName: "Joined",
            flex: 1,
            valueFormatter: (p: ValueFormatterParams) => p.value ? new Date(p.value).toLocaleDateString('en-IN') : '-'
        }
    ]

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">Customers</h2>
                    <p className="text-muted-foreground">Manage your customer base here. Click cells to edit.</p>
                </div>
                <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                    <DialogTrigger asChild>
                        <Button>
                            <Plus className="mr-2 h-4 w-4" /> Add Customer
                        </Button>
                    </DialogTrigger>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>Add New Customer</DialogTitle>
                            <DialogDescription>Create a new customer profile and assign to an agent.</DialogDescription>
                        </DialogHeader>
                        <form onSubmit={handleCreate} className="space-y-4 py-4">
                            <div className="space-y-2">
                                <Label>Full Name</Label>
                                <Input value={newName} onChange={e => setNewName(e.target.value)} placeholder="e.g. Kumar Vel" required />
                            </div>
                            <div className="space-y-2">
                                <Label>Phone Number</Label>
                                <Input value={newPhone} onChange={e => setNewPhone(e.target.value)} placeholder="9876543210" />
                            </div>
                            <div className="space-y-2">
                                <Label>Description</Label>
                                <Input value={newReference} onChange={e => setNewReference(e.target.value)} placeholder="e.g. Shop Reference or Area" />
                            </div>
                            <div className="space-y-2">
                                <Label>Agent</Label>
                                <select
                                    className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm"
                                    value={selectedAgent}
                                    onChange={e => setSelectedAgent(e.target.value)}
                                >
                                    <option value="">No agent (assign later)</option>
                                    {agents.map((a: any) => (
                                        <option key={a.id} value={a.id}>{a.username}</option>
                                    ))}
                                </select>
                            </div>
                            <DialogFooter>
                                <Button type="submit" disabled={creating}>
                                    {creating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Create Customer"}
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>
            </div>

            <Card>
                <CardHeader>
                    <div className="flex items-center justify-between">
                        <CardTitle>Customer List</CardTitle>
                        <div className="relative w-72">
                            <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input placeholder="Search customers..." className="pl-8" value={search} onChange={e => setSearch(e.target.value)} />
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
                            stopEditingWhenCellsLoseFocus={true}
                        />
                    </div>
                </CardContent>
            </Card>
        </div>
    )
}
