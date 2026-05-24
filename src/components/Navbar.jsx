import { NavLink } from 'react-router-dom'

export default function Navbar() {
  const linkClass = ({ isActive }) =>
    `px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
      isActive
        ? 'bg-orange-500 text-white'
        : 'text-gray-600 hover:text-orange-500 hover:bg-orange-50'
    }`

  return (
    <nav className="bg-white border-b border-gray-200 shadow-sm sticky top-0 z-20">
      <div className="container mx-auto px-4 max-w-6xl">
        <div className="flex items-center justify-between h-14 gap-4">
          <div className="flex flex-col shrink-0 leading-tight">
            <span className="text-base font-bold text-orange-500">影展排片助手</span>
            <span className="text-[10px] text-gray-400">影展場次規劃工具</span>
          </div>
          <div className="flex gap-1 overflow-x-auto">
            <NavLink to="/" className={linkClass} end>我的片單</NavLink>
            <NavLink to="/suggestions" className={linkClass}>排片建議</NavLink>
          </div>
        </div>
      </div>
    </nav>
  )
}
