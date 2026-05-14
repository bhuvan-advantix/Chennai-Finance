export const fitGridColumns = (api: any) => {
    if (!api?.sizeColumnsToFit) return

    requestAnimationFrame(() => {
        try {
            api.sizeColumnsToFit({ defaultMinWidth: 80 })
        } catch {
            api.sizeColumnsToFit()
        }
    })
}
