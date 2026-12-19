export function ModalSkeleton() {
  return (
    <div className="overlay" aria-busy="true" aria-label="Loading card">
      <div className="modal skel-modal">
        <div className="skel" style={{ width: 90, height: 24 }} />
        <div className="skel" style={{ width: '70%', height: 34, margin: '16px 0 22px' }} />
        <div className="skel" style={{ height: 96 }} />
        <div className="skel" style={{ height: 14, width: '40%', margin: '22px 0 10px' }} />
        <div className="skel" style={{ height: 36 }} />
      </div>
    </div>
  )
}

export function PanelSkeleton() {
  return (
    <aside className="insights" aria-busy="true" aria-label="Loading insights">
      <div className="skel" style={{ width: 120, height: 26, marginBottom: 18 }} />
      <div className="skel" style={{ width: 120, height: 120, borderRadius: '50%', margin: '0 auto 20px' }} />
      <div className="stat-grid">{[0, 1, 2, 3].map((i) => <div key={i} className="skel" style={{ height: 66 }} />)}</div>
    </aside>
  )
}
