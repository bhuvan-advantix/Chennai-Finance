export const CATEGORY_FILTERS = ["I", "II", "III"] as const

export type CategoryFilter = "ALL" | (typeof CATEGORY_FILTERS)[number]

export type CategorySummaryStats = {
    totalAmount: number
    totalBalance: number
    totalCustomers: number
    activeCustomers: number
    closedCustomers: number
    rowCount: number
    categoryCounts: Record<(typeof CATEGORY_FILTERS)[number], number>
}

type CategorySummaryOptions<T> = {
    category: (row: T) => unknown
    customerId: (row: T) => unknown
    status: (row: T) => unknown
    amount: (row: T) => unknown
    balance: (row: T) => unknown
}

const toNumber = (value: unknown) => Number(value || 0)

const normalizeStatus = (value: unknown) => String(value || "").toUpperCase()

const isActiveStatus = (status: string) => ["ACTIVE", "OVERDUE"].includes(status)

export function buildCategorySummaryStats<T>(
    rows: T[],
    options: CategorySummaryOptions<T>
): CategorySummaryStats {
    const customerIds = new Set<string>()
    const activeCustomerIds = new Set<string>()
    const closedCustomerIds = new Set<string>()
    const categoryCounts = CATEGORY_FILTERS.reduce((acc, category) => {
        acc[category] = 0
        return acc
    }, {} as Record<(typeof CATEGORY_FILTERS)[number], number>)

    let totalAmount = 0
    let totalBalance = 0

    rows.forEach((row, index) => {
        const category = String(options.category(row) || "")
        if (category in categoryCounts) {
            categoryCounts[category as (typeof CATEGORY_FILTERS)[number]] += 1
        }

        const customerId = String(options.customerId(row) || `row-${index}`)
        const status = normalizeStatus(options.status(row))

        customerIds.add(customerId)
        if (isActiveStatus(status)) activeCustomerIds.add(customerId)
        if (status === "CLOSED") closedCustomerIds.add(customerId)

        totalAmount += toNumber(options.amount(row))
        totalBalance += toNumber(options.balance(row))
    })

    return {
        totalAmount,
        totalBalance,
        totalCustomers: customerIds.size,
        activeCustomers: activeCustomerIds.size,
        closedCustomers: closedCustomerIds.size,
        rowCount: rows.length,
        categoryCounts,
    }
}
