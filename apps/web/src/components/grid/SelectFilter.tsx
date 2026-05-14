import { useCallback, useEffect, useMemo, useState } from "react"
import { useGridFilter } from "ag-grid-react"

const getDisplayValue = (props: any, data: any) => {
    let raw = data?.[props.colDef?.field] ?? ""
    if (props.colDef?.valueFormatter) {
        raw = props.colDef.valueFormatter({
            value: raw,
            data,
            node: undefined,
            api: props.api,
            column: props.column,
            colDef: props.colDef,
            context: props.context,
        })
    }
    return raw == null ? "" : String(raw)
}

export const SelectFilter = (props: any) => {
    const selectedFromModel = props.model?.value ?? ""
    const [selected, setSelected] = useState<string>(selectedFromModel)
    const [derivedOptions, setDerivedOptions] = useState<string[]>([])

    useEffect(() => {
        setSelected(selectedFromModel)
    }, [selectedFromModel])

    const staticOptions = useMemo(() => {
        const values = props.colDef?.filterParams?.values || props.values || []
        return Array.from(new Set<string>(values.map((value: any) => String(value)))).filter(Boolean)
    }, [props.colDef?.filterParams?.values, props.values])

    useEffect(() => {
        if (staticOptions.length > 0 || !props.api) return

        const extract = () => {
            const values = new Set<string>()
            props.api.forEachNode((node: any) => {
                const value = getDisplayValue(props, node.data)
                if (value) values.add(value)
            })
            setDerivedOptions(Array.from(values).sort((a, b) => a.localeCompare(b)))
        }

        extract()
        props.api.addEventListener?.("rowDataUpdated", extract)
        props.api.addEventListener?.("filterChanged", extract)
        return () => {
            props.api.removeEventListener?.("rowDataUpdated", extract)
            props.api.removeEventListener?.("filterChanged", extract)
        }
    }, [props, staticOptions.length])

    const applyValue = (value: string) => {
        setSelected(value)
        props.onModelChange?.(value ? { value } : null)
        requestAnimationFrame(() => {
            props.api?.onFilterChanged?.()
            props.hidePopup?.()
            props.api?.hidePopupMenu?.()
        })
    }

    const doesFilterPass = useCallback(({ node }: any) => {
        if (!selected) return true

        const value = getDisplayValue(props, node.data)
        if (selected === "-" && value === "") return true
        if (selected === "Active & Overdue") return value === "ACTIVE" || value === "OVERDUE"
        return value === selected
    }, [props, selected])

    useGridFilter({ doesFilterPass })

    const options = staticOptions.length > 0 ? staticOptions : derivedOptions

    return (
        <div style={{ minWidth: 180, maxHeight: 320, overflowY: "auto", padding: "4px 0", userSelect: "none" }}>
            <FilterOption active={selected === ""} label="-- All --" onSelect={() => applyValue("")} />
            {options.map((value) => (
                <FilterOption key={value} active={selected === value} label={value} onSelect={() => applyValue(value)} />
            ))}
        </div>
    )
}

const FilterOption = ({ active, label, onSelect }: { active: boolean; label: string; onSelect: () => void }) => (
    <button
        type="button"
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            onSelect()
        }}
        style={{
            display: "block",
            width: "100%",
            border: 0,
            borderBottom: label === "-- All --" ? "1px solid #e5e7eb" : 0,
            background: active ? "#eef2ff" : "transparent",
            color: active ? "#4f46e5" : "#374151",
            cursor: "pointer",
            fontSize: 13,
            fontWeight: active ? 700 : 400,
            padding: "8px 14px",
            textAlign: "left",
        }}
        onMouseEnter={(event) => {
            if (!active) event.currentTarget.style.background = "#f3f4f6"
        }}
        onMouseLeave={(event) => {
            if (!active) event.currentTarget.style.background = "transparent"
        }}
    >
        {label}
    </button>
)
