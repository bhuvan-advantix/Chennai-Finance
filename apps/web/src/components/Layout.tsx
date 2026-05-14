import { useState } from "react"
import { Outlet, Navigate, Link, useLocation } from "react-router-dom"
import { Wallet, Users, CalendarDays, LogOut, FileText, UserCog, LayoutDashboard, Trash2, CheckCircle2, Archive } from "lucide-react"
import { Button } from "@/components/ui/button"

const sidebarItems = [
    { icon: LayoutDashboard, label: "Dashboard", href: "/dashboard" },
    { icon: Wallet, label: "Loans", href: "/loans" },
    { icon: CheckCircle2, label: "Active Loans", href: "/loans/active" },
    { icon: Archive, label: "Closed Loans", href: "/loans/closed" },
    { icon: Users, label: "Customers", href: "/customers" },
    { icon: CalendarDays, label: "Collections", href: "/collections" },
    { icon: UserCog, label: "Agents", href: "/agents" },
    { icon: FileText, label: "Reports", href: "/reports" },
    { icon: Trash2, label: "Recycle Bin", href: "/recycle-bin" },
]

function SidebarItem({ to, icon: Icon, label, active }: any) {
    return (
        <Link to={to}>
            <div className={`flex items-center gap-3 rounded-lg px-3 py-2 transition-all ${active ? 'bg-violet-600 text-white font-semibold shadow-md' : 'text-slate-300 hover:text-white hover:bg-white/10'}`}>
                <Icon className={`h-4 w-4 ${active ? 'text-white' : 'text-slate-400'}`} />
                {label}
            </div>
        </Link>
    )
}

export default function Layout() {
    const token = localStorage.getItem("token")
    const user = localStorage.getItem("user") ? JSON.parse(localStorage.getItem("user")!) : null
    const location = useLocation()
    const [isSidebarOpen, setIsSidebarOpen] = useState(true)

    if (!token) {
        return <Navigate to="/login" replace />
    }

    const logout = () => {
        localStorage.removeItem("token")
        localStorage.removeItem("user")
        window.location.reload()
    }

    return (
        <div className={`grid min-h-screen w-full bg-transparent transition-all duration-300 ${isSidebarOpen ? 'md:grid-cols-[220px_1fr] lg:grid-cols-[280px_1fr]' : 'grid-cols-[0px_1fr]'}`}>
            <div className={`border-r border-[#ffffff1a] bg-[#1e1b4b]/80 backdrop-blur-md text-white md:block overflow-hidden transition-all duration-300 ${isSidebarOpen ? 'w-full opacity-100' : 'w-0 opacity-0'}`}>
                <div className="flex h-full max-h-screen flex-col gap-2 w-[280px]">
                    <div className="flex h-14 items-center border-b border-[#ffffff1a] px-4 lg:h-[60px] lg:px-6">
                        <Link to="/loans" className="flex items-center gap-2 font-semibold">
                            <Wallet className="h-6 w-6 text-violet-300" />
                            <span className="text-lg">Chennai Finance</span>
                        </Link>
                    </div>
                    <div className="flex-1 pt-4">
                        <nav className="grid items-start px-2 text-sm font-medium lg:px-4 space-y-1">
                            {sidebarItems.map((item) => (
                                <SidebarItem
                                    key={item.href}
                                    to={item.href}
                                    icon={item.icon}
                                    label={item.label}
                                    active={location.pathname === item.href || (item.href !== "/loans" && item.href !== "/" && location.pathname.startsWith(item.href))}
                                />
                            ))}
                        </nav>
                    </div>
                </div>
            </div>
            <div className="flex flex-col relative overflow-hidden">
                {/* Decorative Blobs for Liveliness */}
                <div className="absolute top-[-10%] right-[-5%] w-[500px] h-[500px] rounded-full bg-cyan-400/20 blur-[100px] pointer-events-none" />
                <div className="absolute bottom-[-10%] left-[-5%] w-[500px] h-[500px] rounded-full bg-pink-400/20 blur-[100px] pointer-events-none" />
                <header className="flex h-14 items-center gap-4 border-b border-white/20 bg-white/40 backdrop-blur-md px-4 lg:h-[60px] lg:px-6 sticky top-0 z-10 glass-panel border-none shadow-sm h-[60px] m-4 rounded-2xl transition-all duration-300">
                    <div className="w-full flex-1">
                        {/* Breadcrumb or Search could go here */}
                    </div>
                    <div className="flex items-center gap-4">
                        <span className="text-sm font-medium text-slate-800">{user?.username}</span>
                        <Button variant="ghost" size="icon" onClick={logout} title="Logout" className="hover:bg-violet-100 text-slate-700">
                            <LogOut className="h-5 w-5" />
                        </Button>
                    </div>
                </header>
                <main className="flex flex-1 flex-col gap-4 p-4 lg:gap-6 lg:p-6 pt-0">
                    <Outlet context={{ isSidebarOpen, setIsSidebarOpen }} />
                </main>
            </div>
        </div>
    )
}
