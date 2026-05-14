import { useEffect, useState, useCallback } from 'react'
import axios from 'axios'
import { Trash2, RefreshCw, RotateCcw, Loader2, Trash } from 'lucide-react'
import { Button } from '../components/ui/button'
import { API_URL } from '@/lib/config'

export default function RecycleBin() {
    const [logs, setLogs] = useState<any[]>([])
    const [loading, setLoading] = useState(true)
    const [restoring, setRestoring] = useState<string | null>(null)
    const [deleting, setDeleting] = useState<string | null>(null)
    const token = localStorage.getItem('token')

    const fetchLogs = useCallback(async () => {
        try {
            setLoading(true)
            const config = { headers: { Authorization: `Bearer ${token}` } }
            const res = await axios.get(`${API_URL}/audit-log`, config)
            setLogs(res.data || [])
        } catch (e) {
            console.error(e)
        } finally {
            setLoading(false)
        }
    }, [token])

    useEffect(() => {
        fetchLogs()
    }, [fetchLogs])

    const handleRestore = async (logId: string, entityName: string) => {
        if (!confirm(`Restore "${entityName}"? This will add it back to the database.`)) return
        try {
            setRestoring(logId)
            const config = { headers: { Authorization: `Bearer ${token}` } }
            await axios.post(`${API_URL}/audit-log/${logId}/restore`, {}, config)
            alert(`✅ Restored successfully!`)
            fetchLogs()
        } catch (e: any) {
            alert('❌ Restore failed: ' + (e.response?.data?.error || e.message))
        } finally {
            setRestoring(null)
        }
    }

    const handleDeletePermanently = async (logId: string, entityName: string) => {
        if (!confirm(`Permanently delete "${entityName}"? This action CANNOT be undone.`)) return
        try {
            setDeleting(logId)
            const config = { headers: { Authorization: `Bearer ${token}` } }
            await axios.delete(`${API_URL}/audit-log/${logId}`, config)
            alert(`🗑️ Deleted permanently!`)
            fetchLogs()
        } catch (e: any) {
            alert('❌ Delete failed: ' + (e.response?.data?.error || e.message))
        } finally {
            setDeleting(null)
        }
    }

    const entityBadge = (entity: string) => {
        const colors: Record<string, string> = {
            LOAN: 'bg-blue-100 text-blue-700 border-blue-200',
            CUSTOMER: 'bg-emerald-100 text-emerald-700 border-emerald-200',
            COLLECTION: 'bg-orange-100 text-orange-700 border-orange-200',
        }
        return (
            <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${colors[entity] || 'bg-gray-100 text-gray-700'}`}>
                {entity}
            </span>
        )
    }

    return (
        <div className="p-6 space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                        <Trash2 className="h-6 w-6 text-red-500" />
                        Recycle Bin
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Records deleted by workers. Click Restore to bring them back exactly as they were.
                    </p>
                </div>
                <Button variant="outline" onClick={fetchLogs} disabled={loading}>
                    <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
                    Refresh
                </Button>
            </div>

            {/* Table */}
            <div className="rounded-xl border border-slate-200 overflow-hidden shadow-sm bg-white">
                {loading ? (
                    <div className="flex items-center justify-center p-12 text-slate-500">
                        <Loader2 className="h-6 w-6 animate-spin mr-2" />
                        Loading deleted records...
                    </div>
                ) : logs.length === 0 ? (
                    <div className="flex flex-col items-center justify-center p-16 text-slate-400">
                        <Trash2 className="h-12 w-12 mb-3 opacity-30" />
                        <p className="text-lg font-medium">Recycle Bin is empty</p>
                        <p className="text-sm mt-1">Nothing has been deleted yet.</p>
                    </div>
                ) : (
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200">
                            <tr>
                                <th className="text-left px-4 py-3 font-semibold text-slate-600">Type</th>
                                <th className="text-left px-4 py-3 font-semibold text-slate-600">Name</th>
                                <th className="text-left px-4 py-3 font-semibold text-slate-600">Deleted By</th>
                                <th className="text-left px-4 py-3 font-semibold text-slate-600">Deleted At</th>
                                <th className="text-left px-4 py-3 font-semibold text-slate-600">Principal</th>
                                <th className="text-right px-4 py-3 font-semibold text-slate-600">Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            {logs.map((log, i) => {
                                const snap = log.snapshot as any
                                const principal = snap?.principal
                                    ? `₹${Number(snap.principal).toLocaleString('en-IN')}`
                                    : log.entity === 'CUSTOMER' && snap?.loans?.length > 0
                                        ? `₹${snap.loans.reduce((s: number, l: any) => s + Number(l.principal || 0), 0).toLocaleString('en-IN')}`
                                        : '—'

                                return (
                                    <tr key={log.id} className={`border-b border-slate-100 hover:bg-slate-50 ${i % 2 === 0 ? '' : 'bg-slate-50/50'}`}>
                                        <td className="px-4 py-3">{entityBadge(log.entity)}</td>
                                        <td className="px-4 py-3 font-medium text-slate-800">{log.entityName || '—'}</td>
                                        <td className="px-4 py-3 text-slate-500">{log.deletedBy || '—'}</td>
                                        <td className="px-4 py-3 text-slate-500">
                                            {new Date(log.createdAt).toLocaleString('en-IN')}
                                        </td>
                                        <td className="px-4 py-3 font-semibold text-slate-700">{principal}</td>
                                        <td className="px-4 py-3 text-right">
                                            <div className="flex items-center justify-end gap-2">
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className="border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                                                    disabled={restoring === log.id || deleting === log.id}
                                                    onClick={() => handleRestore(log.id, log.entityName)}
                                                >
                                                    {restoring === log.id
                                                        ? <Loader2 className="h-3 w-3 animate-spin mr-1" />
                                                        : <RotateCcw className="h-3 w-3 mr-1" />
                                                    }
                                                    Restore
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className="border-red-200 text-red-600 hover:bg-red-50"
                                                    disabled={restoring === log.id || deleting === log.id}
                                                    onClick={() => handleDeletePermanently(log.id, log.entityName)}
                                                >
                                                    {deleting === log.id
                                                        ? <Loader2 className="h-3 w-3 animate-spin mr-1" />
                                                        : <Trash className="h-3 w-3 mr-1" />
                                                    }
                                                    Delete
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                )}
            </div>

            <p className="text-xs text-slate-400 text-center">
                {logs.length > 0 ? `${logs.length} deleted record${logs.length > 1 ? 's' : ''} waiting to be restored.` : ''}
            </p>
        </div>
    )
}
