import { Archive, IndianRupee, UserCheck, Users, WalletCards, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { CATEGORY_FILTERS, type CategoryFilter, type CategorySummaryStats } from "@/lib/categorySummary"

type CategorySummaryProps = {
    value: CategoryFilter
    onChange: (value: CategoryFilter) => void
    stats: CategorySummaryStats
    countStats?: CategorySummaryStats
    title?: string
    className?: string
}

const formatCurrency = (value: number) =>
    `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`

const categoryLabel = (value: CategoryFilter) => value === "ALL" ? "All Categories" : `Category ${value}`

function StatCard({
    icon: Icon,
    label,
    value,
    tone = "slate",
}: {
    icon: LucideIcon
    label: string
    value: string | number
    tone?: "slate" | "emerald" | "blue" | "indigo"
}) {
    const tones = {
        slate: "bg-slate-50 text-slate-700 border-slate-200",
        emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
        blue: "bg-blue-50 text-blue-700 border-blue-200",
        indigo: "bg-indigo-50 text-indigo-700 border-indigo-200",
    }

    return (
        <div className={cn("rounded-lg border p-3 shadow-sm", tones[tone])}>
            <div className="mb-2 flex items-center justify-between gap-2">
                <p className="truncate text-[10px] font-black uppercase tracking-widest opacity-75">{label}</p>
                <Icon className="h-4 w-4 shrink-0 opacity-80" />
            </div>
            <p className="truncate text-xl font-black text-slate-950">{value}</p>
        </div>
    )
}

export function CategorySummary({
    value,
    onChange,
    stats,
    countStats,
    title = "Category Summary",
    className,
}: CategorySummaryProps) {
    const buttonStats = countStats || stats

    return (
        <div className={cn("rounded-lg border border-slate-200 bg-white p-4 shadow-sm", className)}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <p className="text-[11px] font-black uppercase tracking-widest text-slate-500">{title}</p>
                    <h3 className="mt-1 text-lg font-black text-slate-950">{categoryLabel(value)}</h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {(["ALL", ...CATEGORY_FILTERS] as CategoryFilter[]).map(category => {
                        const selected = value === category
                        const count = category === "ALL" ? buttonStats.rowCount : buttonStats.categoryCounts[category]

                        return (
                            <button
                                key={category}
                                type="button"
                                onClick={() => onChange(category)}
                                className={cn(
                                    "inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-bold transition-colors",
                                    selected
                                        ? "border-indigo-300 bg-indigo-600 text-white shadow-sm"
                                        : "border-slate-200 bg-white text-slate-700 hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
                                )}
                            >
                                <span>{category === "ALL" ? "All" : category}</span>
                                <span className={cn(
                                    "rounded-full px-2 py-0.5 text-[11px] font-black",
                                    selected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
                                )}>
                                    {count}
                                </span>
                            </button>
                        )
                    })}
                </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                <StatCard icon={IndianRupee} label="Total Amount" value={formatCurrency(stats.totalAmount)} tone="emerald" />
                <StatCard icon={WalletCards} label="Total Balance" value={formatCurrency(stats.totalBalance)} tone="blue" />
                <StatCard icon={Users} label="Customers" value={stats.totalCustomers} tone="slate" />
                <StatCard icon={UserCheck} label="Active Customers" value={stats.activeCustomers} tone="indigo" />
                <StatCard icon={Archive} label="Closed Customers" value={stats.closedCustomers} tone="slate" />
            </div>
        </div>
    )
}
