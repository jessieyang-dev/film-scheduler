import { Routes, Route } from 'react-router-dom'
import Navbar from './components/Navbar'
import MovieManager from './pages/MovieManager'
import Suggestions from './pages/Suggestions'

export default function App() {
  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main className="container mx-auto px-4 py-6 max-w-6xl">
        <Routes>
          <Route path="/" element={<MovieManager />} />
<Route path="/suggestions" element={<Suggestions />} />
        </Routes>
      </main>
    </div>
  )
}
