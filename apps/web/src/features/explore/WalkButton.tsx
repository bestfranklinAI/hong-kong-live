import { Footprints } from 'lucide-react';

export function WalkButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="walk-shortcut" aria-label="Plan a walk" onClick={onClick}>
      <Footprints size={18} aria-hidden="true" /> Walk
    </button>
  );
}
