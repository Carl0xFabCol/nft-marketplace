export default function Loading() {
  return (
    <div data-loading role="status" className="frame py-8 motion-safe:animate-pulse">
      <span className="sr-only">Loading marketplace</span>
      <div className="card h-64 rounded-2xl mb-8" />
      {[1, 2, 3].map(key => <div key={key} className="card h-14 mb-2 rounded-xl" />)}
    </div>
  )
}
