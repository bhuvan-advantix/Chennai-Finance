import { useState, useEffect } from "react"
import axios from "axios"
import { Link } from "react-router-dom"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Users, TrendingUp, AlertTriangle, Percent, BarChart3, AlertCircle, ArrowUpRight, Sun, Moon } from "lucide-react"
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, BarChart, Bar, Cell, PieChart, Pie, Legend, CartesianGrid } from 'recharts'
import { motion } from "framer-motion"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"

import { API_URL } from "@/lib/config"
import { displayCustomerName } from "@/lib/displayCustomerName"

export default function Dashboard() {
    const [stats, setStats] = useState({
        totalDisbursed: 0,
        totalOutstanding: 0,
        todaysCollection: 0,
        morningCollection: 0,
        eveningCollection: 0,
        activeCustomers: 0,
        activeLoans: 0,
        par: 0, // Portfolio at Risk
        collectionEfficiency: 0,
        avgTicketSize: 0,
        todaysExpected: 0
    })
    const [collectionTrend, setCollectionTrend] = useState<any[]>([])
    const [agentPerformance, setAgentPerformance] = useState<any[]>([])
    const [agentEfficiency, setAgentEfficiency] = useState<any[]>([])
    const [loanComposition, setLoanComposition] = useState<any[]>([])
    const [loanCompositionAmount, setLoanCompositionAmount] = useState<any[]>([])
    const [topDefaulters, setTopDefaulters] = useState<any[]>([])
    const [dataDate, setDataDate] = useState(new Date())

    const token = localStorage.getItem("token")

    useEffect(() => {
        fetchDashboardData()
    }, [])

    const fetchDashboardData = async () => {
        try {
            const config = { headers: { Authorization: `Bearer ${token}` } }

            // 1. Fetch Loans
            const loansRes = await axios.get(`${API_URL}/loans?limit=2000`, config)
            const loans = loansRes.data.data || []
            // FIX: Active includes OVERDUE for operational metrics
            const activeLoans = loans.filter((l: any) => l.status === 'ACTIVE' || l.status === 'OVERDUE')

            // 2. Fetch Collections (Last 30 Days)
            const endDate = new Date()
            const startDate = new Date()
            startDate.setDate(startDate.getDate() - 30)
            const collectionsRes = await axios.get(`${API_URL}/collections?startDate=${startDate.toISOString().split('T')[0]}&endDate=${endDate.toISOString().split('T')[0]}&limit=5000`, config)
            const collections = Array.isArray(collectionsRes.data) ? collectionsRes.data : (collectionsRes.data.data || [])

            // 3. Latest Day's Collection logic
            // Default to Today. If today has data, show today. 
            // If today has NO data, show the last available date? 
            // User asked: "Dashboard was defaulting to previous day if current date has no data, but now... why is it still showing 7th"
            // Let's bias towards TODAY if it's a working day, unless completely empty.
            // Actually, for a live dashboard, we usually want TODAY.

            const todayStr = new Date().toISOString().split('T')[0]
            let displayDate = todayStr

            // Check if we have any collections for today
            const hasTodayData = collections.some((c: any) => c.collectedAt.startsWith(todayStr))

            if (!hasTodayData && collections.length > 0) {
                // If absolutely no data for today, maybe it's early morning? 
                // User seems to PREFER showing data if available.
                // The previous logic took the "latest date in collections". 
                // If the user says "there IS data for 8th", but it showed 7th, maybe the browser timezone vs server timezone issue?
                // We will force it to use the Latest Collection Date found in the list, 
                // BUT if that date is "yesterday" and today is "today", and there IS data for "today" (maybe strict string match failed?),
                // we need to be careful.
                // Let's trust the "latest collectedAt" from the list.
                const sorted = [...collections].sort((a: any, b: any) =>
                    new Date(b.collectedAt).getTime() - new Date(a.collectedAt).getTime()
                )
                if (sorted.length > 0) {
                    displayDate = sorted[0].collectedAt.split('T')[0]
                }
            } else {
                displayDate = todayStr
            }

            setDataDate(new Date(displayDate))
            const todaysCollections = collections.filter((c: any) => c.collectedAt.startsWith(displayDate))

            const morningColl = todaysCollections
                .filter((c: any) => c.cycle === 'MORNING' || (!c.cycle))
                .reduce((sum: number, c: any) => sum + Number(c.amount), 0)

            const eveningColl = todaysCollections
                .filter((c: any) => c.cycle === 'EVENING')
                .reduce((sum: number, c: any) => sum + Number(c.amount), 0)

            // 4. Calculate Big Numbers
            const overdueLoans = loans.filter((l: any) => l.status === 'OVERDUE')
            // Total Outstanding: Sum of balance of ALL loans (Active, Overdue, Closed with balance?)
            const totalOutstanding = loans.reduce((sum: number, l: any) => sum + Number(l.balance), 0)
            const totalOverdueOutstanding = overdueLoans.reduce((sum: number, l: any) => sum + Number(l.balance), 0)

            const totalDisbursed = activeLoans.reduce((sum: number, l: any) => sum + Number(l.principal), 0)
            const activeCustomers = new Set(activeLoans.map((l: any) => l.customerId)).size // Unique customers with Active/Overdue loans

            // Expected Collection (Target)
            const todaysExpected = activeLoans.reduce((sum: number, l: any) => {
                if (l.loanType === 'DAILY') return sum + Number(l.dailyCollection || 0)
                return sum
            }, 0)

            // Zero Pay Count: How many Active/Overdue customers paid 0 today?
            const paidLoanIds = new Set(todaysCollections.map((c: any) => c.loanId))
            const zeroPayCount = activeLoans.filter((l: any) => !paidLoanIds.has(l.id)).length

            // PAR (Value based: Overdue Portfolio Balance / Total Portfolio Balance)
            const parRate = totalOutstanding > 0 ? (totalOverdueOutstanding / totalOutstanding) * 100 : 0

            // Efficiency: Today's Collection / Today's Expected
            const efficiency = todaysExpected > 0 ? ((morningColl + eveningColl) / todaysExpected) * 100 : 0

            setStats({
                totalDisbursed,
                totalOutstanding,
                todaysCollection: morningColl + eveningColl,
                morningCollection: morningColl,
                eveningCollection: eveningColl,
                activeCustomers,
                activeLoans: activeLoans.length,
                par: parRate,
                collectionEfficiency: Math.min(efficiency, 999),
                avgTicketSize: zeroPayCount,
                todaysExpected
            } as any)

            // 5. Chart: Collection Trend

            // 5. Chart: Collection Trend
            const trendMap: Record<string, number> = {}
            collections.forEach((c: any) => {
                // Fix date parsing for Safari/older browsers compatibility
                const datePart = c.collectedAt.split('T')[0]
                trendMap[datePart] = (trendMap[datePart] || 0) + Number(c.amount)
            })
            const trendData = Object.keys(trendMap).sort().map(date => {
                const d = new Date(date)
                return {
                    date: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
                    amount: trendMap[date],
                    originalDate: date // keep for sorting/key
                }
            })
            setCollectionTrend(trendData)

            // 6. Chart: Loan Composition
            // 6. Chart: Loan Composition (By Category)
            const catI = activeLoans.filter((l: any) => l.loanCategory === 'I' || l.loanCategory === 'CAT I').length
            const catII = activeLoans.filter((l: any) => l.loanCategory === 'II' || l.loanCategory === 'CAT II').length
            const catIII = activeLoans.filter((l: any) => l.loanCategory === 'III' || l.loanCategory === 'CAT III').length
            const catOthers = activeLoans.length - (catI + catII + catIII)

            setLoanComposition([
                { name: 'Category I', value: catI, color: '#8b5cf6' },
                { name: 'Category II', value: catII, color: '#06b6d4' },
                { name: 'Category III', value: catIII, color: '#f59e0b' },
                { name: 'Others', value: catOthers > 0 ? catOthers : 0, color: '#64748b' }
            ].filter(item => item.value > 0))

            // 6b. Composition by Amount
            const getPrincipal = (cat: string) => activeLoans
                .filter((l: any) => l.loanCategory === cat || l.loanCategory === `CAT ${cat}`)
                .reduce((sum: number, l: any) => sum + Number(l.principal), 0)

            const catI_Val = getPrincipal('I')
            const catII_Val = getPrincipal('II')
            const catIII_Val = getPrincipal('III')
            const catOthers_Val = activeLoans.reduce((sum: number, l: any) => sum + Number(l.principal), 0) - (catI_Val + catII_Val + catIII_Val)

            setLoanCompositionAmount([
                { name: 'Category I', value: catI_Val, color: '#8b5cf6' },
                { name: 'Category II', value: catII_Val, color: '#06b6d4' },
                { name: 'Category III', value: catIII_Val, color: '#f59e0b' },
                { name: 'Others', value: catOthers_Val > 0 ? catOthers_Val : 0, color: '#64748b' }
            ].filter(item => item.value > 0))

            // 7. Agent Collection Performance (Real Data — no routes)
            const usersRes = await axios.get(`${API_URL}/auth/users`, config)
            const agents = (usersRes.data || []).filter((u: any) => u.role === 'AGENT')

            const agentCollMap: Record<string, number> = {}
            const agentExpected: Record<string, number> = {}

            collections.forEach((c: any) => {
                const loan = loans.find((l: any) => l.id === c.loanId)
                if (loan && loan.customer?.agentId) {
                    const agentId = loan.customer.agentId
                    agentCollMap[agentId] = (agentCollMap[agentId] || 0) + Number(c.amount)
                }
            })

            // Agent performance: total collected per agent
            const agentPerfCollData = agents
                .map((a: any) => ({
                    name: a.username || a.name || 'Agent',
                    amount: Math.round(agentCollMap[a.id] || 0)
                }))
                .sort((a: any, b: any) => b.amount - a.amount)
            setAgentPerformance(agentPerfCollData)

            // 8. Agent Efficiency (Real Data)
            loans.forEach((l: any) => {
                if (l.customer?.agentId && (l.status === 'ACTIVE' || l.status === 'OVERDUE')) {
                    const agentId = l.customer.agentId
                    const monthlyDemand = l.loanType === 'MONTHLY'
                        ? Number(l.emiAmount || 0)
                        : Number(l.dailyCollection || 0) * 26
                    agentExpected[agentId] = (agentExpected[agentId] || 0) + monthlyDemand
                }
            })

            const agentPerfData = agents
                .map((a: any) => {
                    const expected = agentExpected[a.id] || 0
                    const collected = agentCollMap[a.id] || 0
                    let efficiency = 0
                    if (expected > 0) {
                        efficiency = Math.round((collected / expected) * 100)
                    }
                    return {
                        name: a.username || a.name || 'Agent',
                        amount: efficiency
                    }
                })
                .sort((a: any, b: any) => b.amount - a.amount)

            console.log('Agent Efficiency Data Final:', agentPerfData)
            setAgentEfficiency(agentPerfData)

            // 9. Top Defaulters
            const defaulters = loans
                .filter((l: any) => l.status === 'OVERDUE')
                .sort((a: any, b: any) => Number(b.balance) - Number(a.balance))
                .slice(0, 5)
                .map((l: any) => ({
                    id: l.id,
                    accountCode: l.accountCode,
                    name: displayCustomerName(l.customer?.name) || 'Unknown',
                    amount: Number(l.balance),
                    // Use endDate for overdue calculation logic
                    daysOverdue: Math.floor((new Date().getTime() - new Date(l.endDate || l.updatedAt).getTime()) / (1000 * 3600 * 24))
                }))
            setTopDefaulters(defaulters)

        } catch (error) {
            console.error("Failed to fetch dashboard data", error)
        }
    }

    return (
        <div className="space-y-6 pb-10">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight bg-gradient-to-r from-violet-600 to-cyan-600 bg-clip-text text-transparent">
                        Pulse of Finance
                    </h2>
                    <p className="text-muted-foreground">Data for: {dataDate.toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
                </div>
                <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={fetchDashboardData}>
                        Refresh Data
                    </Button>
                </div>
            </div>

            {/* Row 1: High Level Financials */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <MetricCard
                    title="Morning Collection"
                    value={`₹${stats.morningCollection.toLocaleString('en-IN')}`}
                    description="Cash inflow (AM)"
                    icon={Sun}
                    color="text-orange-500"
                    delay={0}
                />
                <MetricCard
                    title="Evening Collection"
                    value={`₹${stats.eveningCollection.toLocaleString('en-IN')}`}
                    description="Cash inflow (PM)"
                    icon={Moon}
                    color="text-indigo-500"
                    delay={0.1}
                />
                <MetricCard
                    title="Today's Collection"
                    value={`₹${stats.todaysCollection.toLocaleString('en-IN')}`}
                    description={`Target: ₹${(stats.todaysExpected || 0).toLocaleString('en-IN')}`}
                    icon={TrendingUp}
                    color="text-emerald-500"
                    delay={0.2}
                />
                <MetricCard
                    title="Total Outstanding"
                    value={`₹${stats.totalOutstanding.toLocaleString('en-IN')}`}
                    description="Risk Exposure"
                    icon={AlertTriangle}
                    color="text-amber-500"
                    delay={0.3}
                />
            </div>

            {/* Row 2: Operational Efficiency */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <MetricCard
                    title="Daily Efficiency"
                    value={`${stats.collectionEfficiency.toFixed(1)}%`}
                    description="Collected vs Daily Target"
                    icon={Percent}
                    color={stats.collectionEfficiency > 90 ? "text-emerald-500" : stats.collectionEfficiency > 70 ? "text-amber-500" : "text-red-500"}
                    delay={0.4}
                />
                <MetricCard
                    title="Portfolio at Risk (PAR)"
                    value={`${stats.par.toFixed(1)}%`}
                    description="% of Loan Value Overdue"
                    icon={AlertCircle}
                    color={stats.par < 5 ? "text-emerald-500" : "text-red-500"}
                    delay={0.5}
                />
                <MetricCard
                    title="Zero Pay Today"
                    value={stats.avgTicketSize.toString()} // Zero Pay Count
                    description="Loans with 0 Collection Today"
                    icon={BarChart3}
                    color="text-blue-500"
                    delay={0.6}
                />
                <MetricCard
                    title="Active Customers"
                    value={stats.activeCustomers.toString()}
                    description={`${stats.activeLoans} Active & Overdue Loans`}
                    icon={Users}
                    color="text-cyan-500"
                    delay={0.7}
                />
            </div>

            {/* Row 3: Charts */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-7">

                {/* Collection Trend - Takes 4 cols */}
                <Card className="col-span-4 glass-card border-none shadow-none bg-white/40">
                    <CardHeader>
                        <CardTitle>Collection Trend (30 Days)</CardTitle>
                    </CardHeader>
                    <CardContent className="pl-2">
                        <div className="h-[300px] w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={collectionTrend}>
                                    <defs>
                                        <linearGradient id="colorAmt" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.8} />
                                            <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                                        </linearGradient>
                                    </defs>
                                    <XAxis dataKey="date" stroke="#888888" fontSize={12} tickLine={false} axisLine={false} />
                                    <YAxis stroke="#888888" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `₹${value / 1000}k`} />
                                    <Tooltip
                                        contentStyle={{ backgroundColor: 'rgba(255, 255, 255, 0.8)', borderRadius: '12px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                                        formatter={(value: any) => [`₹${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, 'Amount']}
                                    />
                                    <Area type="monotone" dataKey="amount" stroke="#8b5cf6" fillOpacity={1} fill="url(#colorAmt)" />
                                </AreaChart>
                            </ResponsiveContainer>
                        </div>
                    </CardContent>
                </Card>

                {/* Top Defaulters - Takes 3 cols */}
                <Card className="col-span-3 glass-card border-none shadow-none bg-white/40">
                    <CardHeader className="flex flex-row items-center justify-between">
                        <CardTitle>Top Defaulters</CardTitle>
                        <Link to="/loans" className="text-xs text-violet-600 hover:underline flex items-center gap-1">
                            View All <ArrowUpRight className="h-3 w-3" />
                        </Link>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>AID</TableHead>
                                    <TableHead>Name</TableHead>
                                    <TableHead className="text-right">Overdue</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {topDefaulters.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={2} className="text-center text-muted-foreground">No overdue loans 🎉</TableCell>
                                    </TableRow>
                                ) : (
                                    topDefaulters.map((d) => (
                                        <TableRow key={d.id}>
                                            <TableCell className="font-mono text-[10px] font-bold text-violet-600">{d.accountCode}</TableCell>
                                            <TableCell className="font-medium">
                                                <div className="flex flex-col">
                                                    <span className="text-[12px] font-medium text-slate-700 whitespace-nowrap">{d.name}</span>
                                                    <span className="text-[10px] text-red-500 font-normal whitespace-nowrap">{d.daysOverdue} days overdue</span>
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-right font-bold text-red-600 whitespace-nowrap">₹{d.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </div>

            {/* Row 4: Agent Performance & Composition */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-7">
                <Card className="col-span-4 glass-card border-none shadow-none bg-white/40">
                    <CardHeader>
                        <CardTitle>Performance Metrics</CardTitle>
                        <CardDescription>Efficiency by Agent (Last 30 Days)</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="grid grid-cols-2 gap-4 h-[300px] w-full">
                            {/* Agent Collection Performance */}
                            <div className="h-full w-full">
                                <h4 className="text-sm font-medium text-muted-foreground mb-2 text-center">Agent Collections</h4>
                                <ResponsiveContainer width="100%" height="90%">
                                    <BarChart data={agentPerformance} layout="vertical" margin={{ left: 10, right: 10 }}>
                                        <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} strokeOpacity={0.3} />
                                        <XAxis type="number" domain={[0, 'auto']} hide />
                                        <YAxis dataKey="name" type="category" width={150} tick={{ fontSize: 10 }} interval={0} />
                                        <Tooltip cursor={{ fill: 'transparent' }} contentStyle={{ borderRadius: '8px' }} />
                                        <Bar dataKey="amount" name="Collections" radius={[0, 4, 4, 0]} barSize={20} fill="#8b5cf6" />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>

                            {/* Agent Performance (Mocked) */}
                            <div className="h-full w-full border-l border-slate-200/50 pl-4">
                                <h4 className="text-sm font-medium text-muted-foreground mb-2 text-center">Agent Efficiency</h4>
                                <ResponsiveContainer width="100%" height="90%">
                                    <BarChart data={agentEfficiency} layout="vertical" margin={{ left: 10, right: 10 }}>
                                        <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} strokeOpacity={0.3} />
                                        <XAxis type="number" domain={[0, 100]} hide />
                                        <YAxis dataKey="name" type="category" width={80} tick={{ fontSize: 11 }} interval={0} />
                                        <Tooltip cursor={{ fill: 'transparent' }} contentStyle={{ borderRadius: '8px' }} />
                                        <Bar dataKey="amount" name="Efficiency %" radius={[0, 4, 4, 0]} barSize={20} fill="#06b6d4" />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="col-span-3 glass-card border-none shadow-none bg-white/40">
                    <CardHeader>
                        <CardTitle>Loan Composition</CardTitle>
                        <CardDescription>Volume Split</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="grid grid-cols-2 gap-2 h-[300px] w-full">
                            <div className="flex flex-col items-center justify-center">
                                <h4 className="text-xs font-medium text-muted-foreground mb-2">By Volume (Count)</h4>
                                <ResponsiveContainer width="100%" height="90%">
                                    <PieChart>
                                        <Pie
                                            data={loanComposition}
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={40}
                                            outerRadius={60}
                                            paddingAngle={5}
                                            dataKey="value"
                                        >
                                            {loanComposition.map((entry, index) => (
                                                <Cell key={`cell-${index}`} fill={entry.color} />
                                            ))}
                                        </Pie>
                                        <Tooltip />
                                        <Legend verticalAlign="bottom" height={36} iconSize={8} wrapperStyle={{ fontSize: '10px' }} />
                                    </PieChart>
                                </ResponsiveContainer>
                            </div>
                            <div className="flex flex-col items-center justify-center border-l border-slate-100 pl-2">
                                <h4 className="text-xs font-medium text-muted-foreground mb-2">By Value (Principal)</h4>
                                <ResponsiveContainer width="100%" height="90%">
                                    <PieChart>
                                        <Pie
                                            data={loanCompositionAmount}
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={40}
                                            outerRadius={60}
                                            paddingAngle={5}
                                            dataKey="value"
                                        >
                                            {loanCompositionAmount.map((entry, index) => (
                                                <Cell key={`cell-${index}`} fill={entry.color} />
                                            ))}
                                        </Pie>
                                        <Tooltip formatter={(value: any) => `₹${Number(value).toLocaleString()}`} />
                                        <Legend verticalAlign="bottom" height={36} iconSize={8} wrapperStyle={{ fontSize: '10px' }} />
                                    </PieChart>
                                </ResponsiveContainer>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div >
    )
}

function MetricCard({ title, value, description, icon: Icon, color, delay }: any) {
    return (
        <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay, duration: 0.4 }}
        >
            <Card className="glass-card border-l-4 border-l-violet-500 hover:shadow-lg transition-all duration-300">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                        {title}
                    </CardTitle>
                    <Icon className={`h-4 w-4 ${color}`} />
                </CardHeader>
                <CardContent>
                    <div className="text-2xl font-bold">{value}</div>
                    <p className="text-xs text-muted-foreground mt-1">
                        {description}
                    </p>
                </CardContent>
            </Card>
        </motion.div>
    )
}
