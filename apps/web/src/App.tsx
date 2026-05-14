import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom"
import Login from "@/pages/Login"
import Dashboard from "@/pages/Dashboard"
import Customers from "@/pages/Customers"
import Loans from "@/pages/Loans"
import Collections from "@/pages/Collections"
import Reports from "@/pages/Reports"
import Agents from "@/pages/Agents"
import RecycleBin from "@/pages/RecycleBin"
import Layout from "@/components/Layout"

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />

        {/* Protected Routes */}
        <Route element={<Layout />}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/loans" element={<Loans />} />
          <Route path="/loans/active" element={<Loans initialStatusFilter="ACTIVE" />} />
          <Route path="/loans/closed" element={<Loans initialStatusFilter="CLOSED" />} />
          <Route path="/collections" element={<Collections />} />
          <Route path="/agents" element={<Agents />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/recycle-bin" element={<RecycleBin />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
