export const MOVIE_COLORS = [
  { bg: 'bg-blue-500',   text: 'text-white' },
  { bg: 'bg-emerald-500', text: 'text-white' },
  { bg: 'bg-violet-500', text: 'text-white' },
  { bg: 'bg-rose-500',   text: 'text-white' },
  { bg: 'bg-amber-400',  text: 'text-white' },
  { bg: 'bg-pink-500',   text: 'text-white' },
  { bg: 'bg-teal-500',   text: 'text-white' },
  { bg: 'bg-indigo-500', text: 'text-white' },
  { bg: 'bg-orange-500', text: 'text-white' },
  { bg: 'bg-cyan-500',   text: 'text-white' },
]

export const MOVIE_DOT_COLORS = [
  'bg-blue-500', 'bg-emerald-500', 'bg-violet-500', 'bg-rose-500',
  'bg-amber-400', 'bg-pink-500', 'bg-teal-500', 'bg-indigo-500',
  'bg-orange-500', 'bg-cyan-500',
]

export function getMovieColor(index) {
  return MOVIE_COLORS[index % MOVIE_COLORS.length]
}

export function getMovieDotColor(index) {
  return MOVIE_DOT_COLORS[index % MOVIE_DOT_COLORS.length]
}
