export const displayCustomerName = (name: unknown) => {
    if (typeof name !== "string") return ""
    return name.replace(/(?:\s*-\s*(?:I|II|III|IV|V|VI|VII|VIII|IX|X))+$/i, "").trim()
}
