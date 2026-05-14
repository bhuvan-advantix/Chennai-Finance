import { useState, useEffect, useCallback, useMemo } from "react"
import axios from "axios"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Plus, Search, Loader2, Trash2 } from "lucide-react"
// removed card unused import
import { AgGridReact } from 'ag-grid-react'
import { ModuleRegistry, AllCommunityModule } from 'ag-grid-community'
import type { ColDef, CellValueChangedEvent, ValueFormatterParams } from 'ag-grid-community'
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

export default function Customers() {
    const [customers, setCustomers] = useState<any[]>([])
    const [agents, setAgents] = useState<any[]>([])
    const [isDialogOpen, setIsDialogOpen] = useState(false)
    const [creating, setCreating] = useState(false)

    // Selection
    const [selectedRows, setSelectedRows] = useState<any[]>([])
    const [gridApi, setGridApi] = useState<any>(null)
    const [batchAgent, setBatchAgent] = useState("")
    const [batchCategory, setBatchCategory] = useState("")
    const [isBatchUpdating, setIsBatchUpdating] = useState(false)
    const [loanDetailCustomer, setLoanDetailCustomer] = useState<any | null>(null)
    const [selectedDetailLoans, setSelectedDetailLoans] = useState<Set<string>>(new Set())

    // Form State
    const [newName, setNewName] = useState("")
    const [newPhone, setNewPhone] = useState("")
    const [newReference, setNewReference] = useState("")
    const [selectedAgent, setSelectedAgent] = useState<string>("")
    const [newPrincipal, setNewPrincipal] = useState<string>("")

    const [search, setSearch] = useState("")

    // Filters
    const [exactDateFilter, setExactDateFilter] = useState<string>('')
    const [monthFilter, setMonthFilter] = useState<string>('')
    const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL')
    const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE_AND_OVERDUE' | 'CLOSED'>('ALL')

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
            const res = await axios.post(`${API_URL}/customers`, {
                name: newName,
                phone: newPhone,
                reference: newReference,
                agentId: selectedAgent || undefined,
                status: 'ACTIVE'
            }, config)

            if (newPrincipal && Number(newPrincipal) > 0) {
                await axios.post(`${API_URL}/loans`, {
                    customerId: res.data.id,
                    loanType: 'INTEREST_ONLY',
                    principal: Number(newPrincipal),
                    interestRate: 0,
                    startDate: new Date().toISOString()
                }, config)
            }

            setIsDialogOpen(false)
            setNewName("")
            setNewPhone("")
            setNewReference("")
            setNewPrincipal("")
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

            if (event.colDef.field === "principal") {
                const newPrincipalVal = Number(event.newValue) || 0;
                if (event.data.loans && event.data.loans.length > 0) {
                    // Update existing loan principal
                    await axios.put(`${API_URL}/loans/${event.data.loans[0].id}`, { principal: newPrincipalVal }, config)
                    fetchData()
                } else if (newPrincipalVal > 0) {
                    // No loan yet - create a simple INTEREST_ONLY loan (open balance, no daily collections)
                    await axios.post(`${API_URL}/loans`, {
                        customerId: event.data.id,
                        loanType: 'INTEREST_ONLY',
                        principal: newPrincipalVal,
                        interestRate: 0,
                        startDate: new Date().toISOString()
                    }, config)
                    fetchData()
                }
            } else {
                const updateData: any = {}
                if (event.colDef.field === "name") updateData.name = event.newValue
                if (event.colDef.field === "phone") updateData.phone = event.newValue
                if (event.colDef.field === "status") updateData.status = event.newValue
                if (event.colDef.field === "reference") updateData.reference = event.newValue

                // Handle Agent Change
                if (event.colDef.field === "agentName") {
                    const newAgentName = event.newValue;
                    if (!newAgentName || newAgentName === '-') {
                        updateData.agentId = null;
                    } else {
                        const matchedAgent = agents.find(a => a.username === newAgentName);
                        if (matchedAgent) {
                            updateData.agentId = matchedAgent.id
                        } else {
                            alert("Invalid agent selected")
                            return
                        }
                    }
                }

                await axios.put(`${API_URL}/customers/${event.data.id}`, updateData, config)
                // Name changes must trigger a full re-fetch so the grouping logic (which
                // groups by normalised name) immediately merges / splits rows correctly.
                // Other field edits (phone, status, agent) skip the refresh to avoid
                // stealing focus while the user is still editing.
                if (event.colDef.field === 'name') {
                    fetchData()
                }
            }
        } catch (e) {
            console.error(e)
            alert("Failed to update customer")
            fetchData() // Revert to server logic if failed
        }
    }, [token, agents])

    const availableMonths = useMemo(() => {
        const months = new Set<string>();
        customers.forEach(c => {
            ;(c.loans || []).forEach((loan: any) => {
                const date = loan.startDate;
                if (!date) return;
                const d = new Date(date);
                months.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
            })
        });
        return Array.from(months).sort().reverse();
    }, [customers]);

    const loanMatchesDateFilters = useCallback((loan: any) => {
        const dateObj = loan?.startDate ? new Date(loan.startDate) : null;
        if (!dateObj) return !monthFilter && !exactDateFilter;

        if (monthFilter) {
            const rowMonth = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}`;
            if (rowMonth !== monthFilter) return false;
        }

        if (exactDateFilter) {
            const localIsoDate = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
            if (localIsoDate !== exactDateFilter) return false;
        }

        return true;
    }, [monthFilter, exactDateFilter])

    const groupedCustomers = useMemo(() => {
        const groupedMap = new Map<string, any>();
        customers.forEach(c => {
            const baseName = displayCustomerName(c.name);
            const lowerBase = baseName.toLowerCase();
            
            if (!groupedMap.has(lowerBase)) {
                groupedMap.set(lowerBase, {
                    ...c,
                    name: baseName, // Use the base name for the group
                    loans: [...(c.loans || [])],
                    originalIds: [c.id] // Keep track of original ids if needed
                });
            } else {
                const existing = groupedMap.get(lowerBase);
                existing.loans.push(...(c.loans || []));
                existing.originalIds.push(c.id);
            }
        });
        return Array.from(groupedMap.values());
    }, [customers]);

    const categoryLoanRows = useMemo(() => {
        return groupedCustomers.flatMap(c => {
            return (c.loans || [])
                .filter((loan: any) => loanMatchesDateFilters(loan))
                .map((loan: any) => ({
                    id: loan.id,
                    customerId: c.id,
                    customerStatus: c.status,
                    loanStatus: loan.status || c.status,
                    category: loan.loanCategory || '-',
                    principal: Number(loan.principal || 0),
                    balance: Number(loan.balance || 0),
                }))
        })
    }, [groupedCustomers, loanMatchesDateFilters])

    const categoryBaseRows = useMemo(() => {
        return groupedCustomers.map(c => {
            const visibleLoans = (c.loans || []).filter((loan: any) => {
                if (!loanMatchesDateFilters(loan)) return false
                if (categoryFilter !== 'ALL' && loan.loanCategory !== categoryFilter) return false
                return true
            })
            const principal = visibleLoans.reduce((sum: number, loan: any) => sum + Number(loan.principal || 0), 0);
            const balance = visibleLoans.reduce((sum: number, loan: any) => sum + Number(loan.balance || 0), 0);
            const collected = Math.max(0, principal - balance);
            const categorySet = Array.from(new Set(visibleLoans.map((loan: any) => loan.loanCategory || '-')))
            
            return {
                ...c,
                loans: visibleLoans,
                agentName: c.agent?.username || '',
                issueDate: visibleLoans.length > 0 ? visibleLoans[0].startDate : null,
                closeDate: visibleLoans.length > 0 ? visibleLoans[0].endDate : null,
                principal,
                balance,
                collected,
                category: categoryFilter !== 'ALL' ? categoryFilter : (categorySet.length === 1 ? categorySet[0] : categorySet.length > 1 ? 'Mix' : '-')
            };
        }).filter(c => {
            return c.loans.length > 0;
        })
    }, [groupedCustomers, loanMatchesDateFilters, categoryFilter]);

    const categoryButtonStats = useMemo(() => buildCategorySummaryStats(categoryLoanRows, {
        category: row => row.category,
        customerId: row => row.customerId,
        status: row => row.loanStatus,
        amount: row => row.principal,
        balance: row => row.balance,
    }), [categoryLoanRows])

    const statusCounts = useMemo(() => {
        let active = 0;
        let closed = 0;
        categoryBaseRows.forEach(c => {
            const hasActiveLoan = c.loans.some((l: any) => l.status !== 'CLOSED')
            if (hasActiveLoan) active++;
            else closed++;
        });
        return { all: categoryBaseRows.length, active, closed };
    }, [categoryBaseRows])

    // Filtered data for grid
    const gridData = useMemo(() => {
        return categoryBaseRows.filter(c => {
            const hasActiveLoan = c.loans.some((l: any) => l.status !== 'CLOSED')
            if (statusFilter === 'ACTIVE_AND_OVERDUE') return hasActiveLoan;
            if (statusFilter === 'CLOSED') return !hasActiveLoan;
            return true;
        })
    }, [categoryBaseRows, statusFilter])

    const categorySummaryRows = useMemo(() => {
        return categoryLoanRows.filter(row => {
            if (categoryFilter === 'ALL') return true
            return row.category === categoryFilter
        })
    }, [categoryLoanRows, categoryFilter])

    const categorySummaryStats = useMemo(() => buildCategorySummaryStats(categorySummaryRows, {
        category: row => row.category,
        customerId: row => row.customerId,
        status: row => row.loanStatus,
        amount: row => row.principal,
        balance: row => row.balance,
    }), [categorySummaryRows])

    const agentOptions = useMemo(() => agents.map(a => a.username), [agents])

    const getActiveLoans = useCallback((row: any) => {
        return (row?.loans || []).filter((loan: any) => (loan.status || 'ACTIVE') !== 'CLOSED')
    }, [])

    const formatCurrency = useCallback((value: any) => {
        const amount = Number(value || 0)
        return `₹${amount.toLocaleString('en-IN')}`
    }, [])

    const formatDate = useCallback((value: any) => {
        return value ? new Date(value).toLocaleDateString('en-IN') : '-'
    }, [])

    const onSelectionChanged = useCallback((event: any) => {
        setSelectedRows(event.api.getSelectedRows())
    }, []);

    const onCellClicked = useCallback((event: any) => {
        if (event.colDef.field === "sno" && event.node) {
            const target = event.event?.target as HTMLElement;
            // Prevent double-toggle if they perfectly clicked the native AG Grid checkbox
            if (target && !target.closest('.ag-checkbox') && !target.closest('input')) {
                event.node.setSelected(!event.node.isSelected());
            }
        }
    }, []);

    const selectedStats = useMemo(() => {
        const totalPrincipal = selectedRows.reduce((sum, row) => sum + (row.principal || 0), 0);
        const totalBalance = selectedRows.reduce((sum, row) => sum + (row.balance || 0), 0);
        const totalCollected = selectedRows.reduce((sum, row) => sum + (row.collected || 0), 0);
        return { count: selectedRows.length, principal: totalPrincipal, balance: totalBalance, collected: totalCollected };
    }, [selectedRows]);

    const handleDeleteSelected = async () => {
        if (!window.confirm(`Are you sure you want to delete ${selectedRows.length} selected customer(s)?`)) return
        try {
            const config = { headers: { Authorization: `Bearer ${token}` } }
            await Promise.all(selectedRows.map((row: any) => 
                axios.delete(`${API_URL}/customers/${row.id}`, config)
            ))
            setSelectedRows([])
            if (gridApi) gridApi.deselectAll()
            fetchData()
        } catch (e) {
            console.error(e)
            alert("Failed to delete selected customers")
        }
    }

    const handleBatchAssign = async () => {
        if (!batchAgent && !batchCategory) return
        if (!window.confirm(`Are you sure you want to update ${selectedRows.length} selected customer(s)?`)) return
        try {
            setIsBatchUpdating(true)
            const config = { headers: { Authorization: `Bearer ${token}` } }
            await Promise.all(selectedRows.map(async (row: any) => {
                if (batchAgent) {
                    await axios.put(`${API_URL}/customers/${row.id}`, { agentId: batchAgent }, config)
                }
                if (batchCategory && row.loans && row.loans.length > 0) {
                    await Promise.all(row.loans.map((loan: any) =>
                        axios.put(`${API_URL}/loans/${loan.id}`, { loanCategory: batchCategory }, config)
                    ))
                }
            }))
            setSelectedRows([])
            if (gridApi) gridApi.deselectAll()
            setBatchAgent("")
            setBatchCategory("")
            fetchData()
        } catch (e) {
            console.error(e)
            alert("Failed to update customers")
        } finally {
            setIsBatchUpdating(false)
        }
    }


    const colDefs: ColDef[] = useMemo(() => [
        {
            field: "sno",
            headerName: "S.No",
            width: 75,
            checkboxSelection: true,
            headerCheckboxSelection: true,
            headerCheckboxSelectionFilteredOnly: true,
            pinned: 'left',
            sortable: false,
            filter: false,
            resizable: false,
            valueGetter: (p: any) => p.node?.rowIndex != null ? p.node.rowIndex + 1 : '',
            cellRenderer: (p: any) => {
                const num = p.node?.rowIndex != null ? p.node.rowIndex + 1 : '';
                return <span style={{ color: '#94a3b8', fontSize: '11px', fontWeight: 600, marginLeft: '2px' }}>{num}</span>;
            },
            cellStyle: { borderRight: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '2px' } as any
        },
        { field: "customerCode", headerName: "CID", width: 100, filter: 'agTextColumnFilter', cellStyle: { fontWeight: 'bold', color: '#6366f1', borderRight: '1px solid #e2e8f0' } as any },
        { field: "name", headerName: "Customer Name", flex: 1.5, filter: 'agTextColumnFilter', editable: true, valueFormatter: (p: any) => displayCustomerName(p.value), cellStyle: { borderRight: '1px solid #e2e8f0' } as any },
        { field: "phone", headerName: "Phone", width: 110, filter: 'agTextColumnFilter', editable: true, cellStyle: { borderRight: '1px solid #e2e8f0' } as any },
        {
            field: "category",
            headerName: "Cat.",
            width: 70,
            filter: SelectFilter,
            filterParams: { values: ['-', 'I', 'II', 'III', 'Mix'] },
            cellStyle: { textAlign: 'center', fontWeight: 600, borderRight: '1px solid #e2e8f0' } as any
        },
        {
            field: "loanCount",
            headerName: "Loans",
            width: 125,
            sortable: false,
            filter: false,
            valueGetter: (p: any) => (p.data?.loans || []).length,
            cellRenderer: (p: any) => {
                const count = (p.data?.loans || []).length
                if (!count) return <span className="text-slate-400">-</span>
                return (
                    <button
                        type="button"
                        className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                        onClick={(event) => {
                            event.stopPropagation()
                            setLoanDetailCustomer(p.data)
                        }}
                    >
                        {count} {count === 1 ? 'loan' : 'loans'}
                    </button>
                )
            },
            cellStyle: { borderRight: '1px solid #e2e8f0', display: 'flex', alignItems: 'center' } as any
        },
        {
            field: "principal",
            headerName: "Principal",
            width: 115,
            editable: (p: any) => (p.data?.loans?.length || 0) <= 1,
            filter: AmountFilter,
            type: 'numericColumn',
            valueFormatter: (p: any) => p.value ? `₹${Number(p.value).toLocaleString('en-IN')}` : '-',
            cellStyle: { fontWeight: 600, borderRight: '1px solid #e2e8f0' } as any
        },
        {
            field: "balance",
            headerName: "Balance",
            width: 115,
            filter: AmountFilter,
            type: 'numericColumn',
            valueFormatter: (p: any) => p.value != null ? `₹${Number(p.value).toLocaleString('en-IN')}` : '-',
            cellStyle: { color: '#0369a1', fontWeight: 600, borderRight: '1px solid #e2e8f0' } as any
        },
        {
            field: "collected",
            headerName: "Collected",
            width: 115,
            valueFormatter: (p: any) => p.value != null ? `₹${Number(p.value).toLocaleString('en-IN')}` : '-',
            cellStyle: { color: '#16a34a', fontWeight: 600, borderRight: '1px solid #e2e8f0' } as any
        },
        {
            field: "agentName",
            headerName: "Agent",
            flex: 1,
            filter: SelectFilter,
            editable: true,
            cellEditor: 'agSelectCellEditor',
            cellEditorParams: { values: ['-', ...agentOptions] },
            cellStyle: { color: '#6366f1', borderRight: '1px solid #e2e8f0' } as any,
            cellRenderer: (p: any) => p.value || '-'
        },
        {
            field: "status",
            headerName: "Status",
            width: 120,
            filter: SelectFilter,
            filterParams: { values: ['Active & Overdue', 'ACTIVE', 'INACTIVE', 'CLOSED', 'PENDING'] },
            editable: true,
            cellEditor: 'agSelectCellEditor',
            cellEditorParams: { values: ['ACTIVE', 'INACTIVE', 'CLOSED', 'PENDING'] },
            cellStyle: { borderRight: '1px solid #e2e8f0' } as any,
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
            field: "issueDate",
            headerName: "Issue Date",
            width: 120,
            valueFormatter: (p: ValueFormatterParams) => p.value ? new Date(p.value).toLocaleDateString('en-IN') : '-',
            cellStyle: { color: '#64748b', borderRight: '1px solid #e2e8f0' } as any
        },
        {
            field: "closeDate",
            headerName: "Close Date",
            width: 120,
            valueFormatter: (p: ValueFormatterParams) => p.value ? new Date(p.value).toLocaleDateString('en-IN') : '-',
            cellStyle: { color: '#64748b', borderRight: '1px solid #e2e8f0' } as any
        },
        {
            field: "createdAt",
            headerName: "Joined",
            flex: 1,
            valueFormatter: (p: ValueFormatterParams) => p.value ? new Date(p.value).toLocaleDateString('en-IN') : '-',
            cellStyle: { color: '#64748b' } as any
        }
    ], [agentOptions, getActiveLoans])

    const defaultColDef = useMemo(() => ({
        filter: 'agTextColumnFilter',
        floatingFilter: false,
        sortable: true,
        resizable: true,
        minWidth: 100,
        cellStyle: { borderRight: '1px solid #e2e8f0' } as any
    }), []);

    const detailLoans = loanDetailCustomer ? (loanDetailCustomer.loans || []) : []

    // Status color map — driven by actual status, no hardcoding
    const loanStatusColors: Record<string, string> = {
        'ACTIVE':   'border-green-200 bg-green-50 text-green-700',
        'OVERDUE':  'border-orange-200 bg-orange-50 text-orange-700',
        'CLOSED':   'border-blue-200 bg-blue-50 text-blue-700',
        'INACTIVE': 'border-red-200 bg-red-50 text-red-700',
        'PENDING':  'border-amber-200 bg-amber-50 text-amber-700',
    }

    // Which loans are used for summary — selected if any ticked, else all
    const summaryLoans = selectedDetailLoans.size > 0
        ? detailLoans.filter((l: any) => selectedDetailLoans.has(l.id))
        : detailLoans
    const activeDetailLoans = detailLoans.filter((l: any) => !['CLOSED', 'INACTIVE'].includes(l.status || ''))

    const detailPrincipal  = summaryLoans.reduce((s: number, l: any) => s + Number(l.principal || 0), 0)
    const detailBalance    = summaryLoans.reduce((s: number, l: any) => s + Number(l.balance || 0), 0)
    const detailCollected  = Math.max(0, detailPrincipal - detailBalance)
    const activePrincipal  = activeDetailLoans.reduce((s: number, l: any) => s + Number(l.principal || 0), 0)
    const activeBalance    = activeDetailLoans.reduce((s: number, l: any) => s + Number(l.balance || 0), 0)

    const toggleDetailLoan = (id: string) => {
        setSelectedDetailLoans(prev => {
            const next = new Set(prev)
            next.has(id) ? next.delete(id) : next.add(id)
            return next
        })
    }
    const toggleAllDetailLoans = () => {
        setSelectedDetailLoans(prev =>
            prev.size === detailLoans.length ? new Set() : new Set(detailLoans.map((l: any) => l.id))
        )
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">Customers</h2>
                    <p className="text-muted-foreground">Manage your customer base here.</p>
                </div>
                <div className="flex items-center gap-3">
                    {selectedRows.length > 0 && (
                        <div className="flex items-center gap-2 animate-in fade-in zoom-in-95 duration-200">
                            <select 
                                className="h-9 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                                value={batchAgent}
                                onChange={e => setBatchAgent(e.target.value)}
                            >
                                <option value="">Assign Agent...</option>
                                {agents.map((a: any) => (
                                    <option key={a.id} value={a.id}>{a.username}</option>
                                ))}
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
                                disabled={isBatchUpdating || (!batchAgent && !batchCategory)}
                            >
                                {isBatchUpdating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                Apply to {selectedRows.length}
                            </Button>

                            <div className="w-px h-6 bg-slate-200 mx-1"></div>

                            <Button variant="destructive" size="sm" className="h-9" onClick={handleDeleteSelected}>
                                <Trash2 className="mr-2 h-4 w-4" /> Delete ({selectedRows.length})
                            </Button>
                        </div>
                    )}
                <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                    <DialogTrigger asChild>
                        <Button className="bg-indigo-600 hover:bg-indigo-700">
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
                                <Label>Principal Amount (₹)</Label>
                                <Input type="number" value={newPrincipal} onChange={e => setNewPrincipal(e.target.value)} placeholder="e.g. 10000" />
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
            </div>

            <Dialog open={!!loanDetailCustomer} onOpenChange={(open) => { if (!open) { setLoanDetailCustomer(null); setSelectedDetailLoans(new Set()); } }}>
                <DialogContent className="max-w-5xl">
                    <DialogHeader>
                        <DialogTitle>{displayCustomerName(loanDetailCustomer?.name) || 'Customer'} Loans</DialogTitle>
                        <DialogDescription>
                            {detailLoans.length} {detailLoans.length === 1 ? 'loan' : 'loans'} •
                            {selectedDetailLoans.size > 0 ? ` Showing totals for ${selectedDetailLoans.size} selected` : ' Showing totals for all'}
                        </DialogDescription>
                    </DialogHeader>

                    {/* Summary cards — update based on selection */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="col-span-2 grid grid-cols-3 gap-3">
                            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3">
                                <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-700">Principal</p>
                                <p className="mt-1 text-xl font-black text-emerald-700">{formatCurrency(detailPrincipal)}</p>
                            </div>
                            <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3">
                                <p className="text-[11px] font-bold uppercase tracking-widest text-blue-700">Balance</p>
                                <p className="mt-1 text-xl font-black text-blue-700">{formatCurrency(detailBalance)}</p>
                            </div>
                            <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3">
                                <p className="text-[11px] font-bold uppercase tracking-widest text-green-700">Collected</p>
                                <p className="mt-1 text-xl font-black text-green-700">{formatCurrency(detailCollected)}</p>
                            </div>
                        </div>
                        {/* Active-only row */}
                        {activeDetailLoans.length > 0 && selectedDetailLoans.size === 0 && (
                            <div className="col-span-2 grid grid-cols-2 gap-3">
                                <div className="rounded-lg border border-green-100 bg-green-50/50 px-4 py-2 flex items-center justify-between">
                                    <p className="text-[11px] font-bold uppercase tracking-widest text-green-600">Active Principal ({activeDetailLoans.length} loans)</p>
                                    <p className="text-lg font-extrabold text-green-700">{formatCurrency(activePrincipal)}</p>
                                </div>
                                <div className="rounded-lg border border-blue-100 bg-blue-50/50 px-4 py-2 flex items-center justify-between">
                                    <p className="text-[11px] font-bold uppercase tracking-widest text-blue-600">Active Balance</p>
                                    <p className="text-lg font-extrabold text-blue-700">{formatCurrency(activeBalance)}</p>
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="max-h-[380px] overflow-auto rounded-lg border border-slate-200">
                        <table className="w-full text-sm">
                            <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wider text-slate-500 z-10">
                                <tr>
                                    <th className="border-b px-2 py-2 text-center w-8">
                                        <input
                                            type="checkbox"
                                            className="cursor-pointer accent-indigo-600"
                                            checked={selectedDetailLoans.size === detailLoans.length && detailLoans.length > 0}
                                            onChange={toggleAllDetailLoans}
                                        />
                                    </th>
                                    <th className="border-b px-2 py-2 text-center w-8">#</th>
                                    <th className="border-b px-3 py-2 text-left">Issue Date</th>
                                    <th className="border-b px-3 py-2 text-left">End Date</th>
                                    <th className="border-b px-3 py-2 text-left">Type</th>
                                    <th className="border-b px-3 py-2 text-left">Cat.</th>
                                    <th className="border-b px-3 py-2 text-right">Principal</th>
                                    <th className="border-b px-3 py-2 text-right">Balance</th>
                                    <th className="border-b px-3 py-2 text-right">Collected</th>
                                    <th className="border-b px-3 py-2 text-right">Rate</th>
                                    <th className="border-b px-3 py-2 text-left">Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {detailLoans.map((loan: any, idx: number) => {
                                    const principal = Number(loan.principal || 0)
                                    const balance = Number(loan.balance || 0)
                                    const status = loan.status || 'ACTIVE'
                                    const isSelected = selectedDetailLoans.has(loan.id)
                                    const statusColor = loanStatusColors[status] || 'border-slate-200 bg-slate-50 text-slate-700'
                                    // Row tint based on status
                                    const rowBg = status === 'CLOSED' ? 'bg-blue-50/30'
                                        : status === 'OVERDUE' ? 'bg-orange-50/30'
                                        : status === 'INACTIVE' ? 'bg-red-50/20'
                                        : ''
                                    return (
                                        <tr
                                            key={loan.id}
                                            className={`border-b last:border-b-0 cursor-pointer transition-colors hover:bg-indigo-50/30 ${isSelected ? 'bg-indigo-50' : rowBg}`}
                                            onClick={() => toggleDetailLoan(loan.id)}
                                        >
                                            <td className="px-2 py-2 text-center" onClick={e => e.stopPropagation()}>
                                                <input
                                                    type="checkbox"
                                                    className="cursor-pointer accent-indigo-600"
                                                    checked={isSelected}
                                                    onChange={() => toggleDetailLoan(loan.id)}
                                                />
                                            </td>
                                            <td className="px-2 py-2 text-center text-[11px] font-semibold text-slate-400">{idx + 1}</td>
                                            <td className="px-3 py-2 font-medium text-slate-700">{formatDate(loan.startDate)}</td>
                                            <td className="px-3 py-2 font-medium text-slate-700">{formatDate(loan.endDate)}</td>
                                            <td className="px-3 py-2 text-slate-700">{loan.loanType || '-'}</td>
                                            <td className="px-3 py-2 text-slate-700">{loan.loanCategory || '-'}</td>
                                            <td className="px-3 py-2 text-right font-bold text-slate-900">{formatCurrency(principal)}</td>
                                            <td className="px-3 py-2 text-right font-bold text-blue-700">{formatCurrency(balance)}</td>
                                            <td className="px-3 py-2 text-right font-bold text-green-700">{formatCurrency(Math.max(0, principal - balance))}</td>
                                            <td className="px-3 py-2 text-right font-bold text-indigo-700">{Number(loan.interestRate || 0).toFixed(2)}%</td>
                                            <td className="px-3 py-2">
                                                <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${statusColor}`}>
                                                    {status}
                                                </span>
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                </DialogContent>
            </Dialog>

            <CategorySummary
                value={categoryFilter}
                onChange={setCategoryFilter}
                stats={categorySummaryStats}
                countStats={categoryButtonStats}
                title="Customers Category Filter"
            />

            {/* Selection Banner */}
            {selectedStats.count > 0 && (
                <div className="flex items-center gap-6 rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-blue-50 px-5 py-4 mb-2 shadow-sm animate-in fade-in slide-in-from-top-2">
                    <div className="flex items-center gap-4 border-r border-indigo-200 pr-8">
                        <div className="bg-indigo-100 p-2.5 rounded-full text-indigo-700">
                            <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="9 11 12 14 22 4"/></svg>
                        </div>
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-widest text-indigo-500">Selected Customers</p>
                            <p className="text-xl font-black text-indigo-950">
                                {selectedStats.count}
                            </p>
                        </div>
                    </div>
                    
                    <div className="flex flex-1 items-center justify-around">
                        <div className="text-center">
                            <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500 mb-0.5">Total Principal</p>
                            <p className="text-2xl font-extrabold text-emerald-600">₹{selectedStats.principal.toLocaleString('en-IN')}</p>
                        </div>
                        <div className="h-10 w-px bg-indigo-200"></div>
                        <div className="text-center">
                            <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500 mb-0.5">Total Balance</p>
                            <p className="text-2xl font-extrabold text-blue-700">₹{selectedStats.balance.toLocaleString('en-IN')}</p>
                        </div>
                        <div className="h-10 w-px bg-indigo-200"></div>
                        <div className="text-center">
                            <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500 mb-0.5">Total Collected</p>
                            <p className="text-2xl font-extrabold text-green-600">₹{selectedStats.collected.toLocaleString('en-IN')}</p>
                        </div>
                    </div>
                </div>
            )}

            <div className="rounded-xl border bg-white shadow-sm overflow-hidden flex flex-col pt-3">
                <div className="px-4 pb-3 flex items-center justify-between flex-wrap gap-3 bg-white">
                    <div className="flex items-center gap-4">
                        <h3 className="font-semibold text-lg text-slate-800">All Customers</h3>
                        <span className="bg-indigo-100 text-indigo-700 text-xs font-bold px-2 py-0.5 rounded-full">
                            {gridData.length} TOTAL
                        </span>
                    </div>
                
                    <div className="flex items-center gap-3 flex-wrap">
                        {/* Status Buttons */}
                        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
                            {[
                                { value: 'ALL', label: 'All', count: statusCounts.all },
                                { value: 'ACTIVE_AND_OVERDUE', label: 'Active & Overdue', count: statusCounts.active },
                                { value: 'CLOSED', label: 'Closed', count: statusCounts.closed },
                            ].map(option => {
                                const isSelected = statusFilter === option.value
                                return (
                                    <button
                                        key={option.value}
                                        type="button"
                                        onClick={() => setStatusFilter(option.value as any)}
                                        className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-semibold transition-all ${
                                            isSelected
                                                ? 'bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200'
                                                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                                        }`}
                                    >
                                        {option.label}
                                        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                                            isSelected ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-200 text-slate-500'
                                        }`}>
                                            {option.count}
                                        </span>
                                    </button>
                                )
                            })}
                        </div>

                        {/* Filters */}
                        <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden bg-white shadow-sm h-10">
                            <div className="flex items-center px-3 border-r border-slate-200 h-full bg-slate-50 relative group">
                                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-2">Issue Date</span>
                                <input 
                                    type="date" 
                                    className="border-none bg-transparent text-sm font-medium outline-none text-indigo-700 cursor-pointer w-[120px]"
                                    value={exactDateFilter}
                                    onChange={e => setExactDateFilter(e.target.value)}
                                />
                            </div>
                            <div className="flex items-center px-2 h-full hover:bg-slate-50 transition-colors">
                                <select
                                    className="border-none bg-transparent text-sm font-semibold outline-none text-slate-700 cursor-pointer w-40 px-2"
                                    value={monthFilter}
                                    onChange={e => setMonthFilter(e.target.value)}
                                >
                                    <option value="">All Issue Months</option>
                                    {availableMonths.map(m => {
                                        const [yr, mn] = m.split('-')
                                        const label = new Date(Number(yr), Number(mn) - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' })
                                        return <option key={m} value={m}>{label}</option>
                                    })}
                                </select>
                            </div>
                        </div>

                        {/* Search */}
                        <div className="flex items-center border rounded-lg overflow-hidden bg-slate-50 h-10">
                            <div className="flex items-center px-4 h-full bg-white min-w-[220px]">
                                <Search className="h-4 w-4 text-slate-400 mr-2" />
                                <input 
                                    type="text"
                                    placeholder="Search customers..." 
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
                        quickFilterText={search}
                        pagination={true}
                        paginationPageSize={100}
                        paginationPageSizeSelector={[100, 200, 500]}
                        rowSelection="multiple"
                        suppressRowClickSelection={true}
                        onSelectionChanged={onSelectionChanged}
                        onCellClicked={onCellClicked}
                        onCellValueChanged={onCellValueChanged}
                        onGridReady={(params) => {
                            setGridApi(params.api)
                            fitGridColumns(params.api)
                        }}
                        onFirstDataRendered={(params) => fitGridColumns(params.api)}
                        onGridSizeChanged={(params) => fitGridColumns(params.api)}
                        stopEditingWhenCellsLoseFocus={true}
                        getRowId={(params) => params.data.id}
                        defaultColDef={defaultColDef}
                        rowHeight={35}
                        headerHeight={40}
                    />
                </div>
            </div>
        </div>
    )
}


