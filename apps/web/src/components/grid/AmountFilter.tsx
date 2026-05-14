import { useCallback, useEffect, useState } from "react"
import { useGridFilter } from "ag-grid-react"

type AmountFilterType = "equals" | "lessThan" | "greaterThan" | "inRange"

const parseAmount = (value: unknown) => {
    if (value === null || value === undefined || value === "") return null

    const normalized = String(value)
        .toLowerCase()
        .replace(/₹|rs\.?|inr|,/g, "")
        .replace(/\s+/g, "")

    const match = normalized.match(/^(-?\d+(\.\d+)?)(lakh|lakhs|lac|l|k|thousand)?$/)
    if (!match) return Number.isFinite(Number(normalized)) ? Number(normalized) : null

    const amount = Number(match[1])
    const unit = match[3]
    if (!Number.isFinite(amount)) return null
    if (["lakh", "lakhs", "lac", "l"].includes(unit || "")) return amount * 100000
    if (["k", "thousand"].includes(unit || "")) return amount * 1000
    return amount
}

const getRowAmount = (props: any, data: any) => {
    const value = data?.[props.colDef?.field]
    return Number(value || 0)
}

export const AmountFilter = (props: any) => {
    const model = props.model || {}
    const [type, setType] = useState<AmountFilterType>(model.type || "equals")
    const [filter, setFilter] = useState(model.filter?.toString() || "")
    const [filterTo, setFilterTo] = useState(model.filterTo?.toString() || "")

    useEffect(() => {
        setType(model.type || "equals")
        setFilter(model.filter?.toString() || "")
        setFilterTo(model.filterTo?.toString() || "")
    }, [model.type, model.filter, model.filterTo])

    const apply = (nextType = type, nextFilter = filter, nextFilterTo = filterTo) => {
        const amount = parseAmount(nextFilter)
        const amountTo = parseAmount(nextFilterTo)

        if (amount === null) {
            props.onModelChange?.(null)
            return
        }

        props.onModelChange?.({
            type: nextType,
            filter: amount,
            filterTo: nextType === "inRange" ? amountTo : null,
        })
    }

    const closePopup = () => {
        requestAnimationFrame(() => {
            props.api?.onFilterChanged?.()
            props.hidePopup?.()
            props.api?.hidePopupMenu?.()
        })
    }

    const clear = () => {
        setType("equals")
        setFilter("")
        setFilterTo("")
        props.onModelChange?.(null)
    }

    const doesFilterPass = useCallback(({ node }: any) => {
        const amount = parseAmount(filter)
        if (amount === null) return true

        const rowAmount = getRowAmount(props, node.data)
        if (type === "lessThan") return rowAmount < amount
        if (type === "greaterThan") return rowAmount > amount
        if (type === "inRange") {
            const amountTo = parseAmount(filterTo)
            if (amountTo === null) return rowAmount >= amount
            const min = Math.min(amount, amountTo)
            const max = Math.max(amount, amountTo)
            return rowAmount >= min && rowAmount <= max
        }
        return rowAmount === amount
    }, [filter, filterTo, props, type])

    useGridFilter({ doesFilterPass })

    return (
        <div className="w-64 space-y-3 p-3 text-sm">
            <label className="block">
                <span className="mb-1 block text-[10px] font-black uppercase tracking-widest text-slate-500">Condition</span>
                <select
                    value={type}
                    onChange={event => {
                        const nextType = event.target.value as AmountFilterType
                        setType(nextType)
                        apply(nextType)
                    }}
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm font-semibold text-slate-700 outline-none focus:border-indigo-400"
                >
                    <option value="equals">Exact amount</option>
                    <option value="lessThan">Less than</option>
                    <option value="greaterThan">Greater than</option>
                    <option value="inRange">Between</option>
                </select>
            </label>

            <label className="block">
                <span className="mb-1 block text-[10px] font-black uppercase tracking-widest text-slate-500">Amount</span>
                <input
                    value={filter}
                    onChange={event => {
                        setFilter(event.target.value)
                        apply(type, event.target.value)
                    }}
                    placeholder="100000 or 1 lakh"
                    className="h-9 w-full rounded-md border border-slate-200 px-2 text-sm font-semibold text-slate-800 outline-none focus:border-indigo-400"
                />
            </label>

            {type === "inRange" && (
                <label className="block">
                    <span className="mb-1 block text-[10px] font-black uppercase tracking-widest text-slate-500">To</span>
                    <input
                        value={filterTo}
                        onChange={event => {
                            setFilterTo(event.target.value)
                            apply(type, filter, event.target.value)
                        }}
                        placeholder="200000 or 2 lakh"
                        className="h-9 w-full rounded-md border border-slate-200 px-2 text-sm font-semibold text-slate-800 outline-none focus:border-indigo-400"
                    />
                </label>
            )}

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                    type="button"
                    onMouseDown={event => event.preventDefault()}
                    onClick={event => {
                        event.preventDefault()
                        event.stopPropagation()
                        clear()
                    }}
                    className="h-8 rounded-md border border-slate-200 px-3 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                    Clear
                </button>
                <button
                    type="button"
                    onMouseDown={event => event.preventDefault()}
                    onClick={event => {
                        event.preventDefault()
                        event.stopPropagation()
                        apply()
                        closePopup()
                    }}
                    className="h-8 rounded-md bg-indigo-600 px-3 text-xs font-bold text-white hover:bg-indigo-700"
                >
                    Done
                </button>
            </div>
        </div>
    )
}
