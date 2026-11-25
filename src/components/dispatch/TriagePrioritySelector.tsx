import { Check } from 'lucide-react';
import type { EmergencyPriority } from '@/data/triagePriority';

const priorities: { value: EmergencyPriority; label: string; category: string; colors: string }[] = [
  { value: 6, label: 'Pure Green', category: 'Pure Green', colors: 'bg-green-700 border-green-800 text-white' },
  { value: 5, label: 'Light Green', category: 'Light Green', colors: 'bg-lime-600 border-lime-700 text-white' },
  { value: 4, label: 'Yellow / Amber', category: 'Yellow / Amber', colors: 'bg-amber-300 border-amber-400 text-navy-950' },
  { value: 3, label: 'Orange-Red', category: 'Orange-Red', colors: 'bg-orange-500 border-orange-600 text-white' },
  { value: 2, label: 'Existing category', category: 'Pure Red', colors: 'bg-rose-600 border-rose-700 text-white' },
  { value: 1, label: 'Highest urgency', category: 'Pure Red', colors: 'bg-red-700 border-red-800 text-white' },
];

export function TriagePrioritySelector({ value, onChange }: { value: EmergencyPriority | null; onChange: (value: EmergencyPriority) => void }) {
  return (
    <fieldset>
      <legend className="mb-3 text-sm font-semibold text-navy-900">Select triage priority</legend>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {priorities.map((priority) => {
          const selected = value === priority.value;
          return (
            <button
              key={priority.value}
              type="button"
              aria-pressed={selected}
              aria-label={`Priority ${priority.value}: ${priority.label}, ${priority.category}`}
              onClick={() => onChange(priority.value)}
              className={`relative flex min-h-[88px] flex-col items-center justify-center rounded-xl border-2 px-2 py-3 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 ${priority.colors} ${selected ? 'ring-2 ring-navy-950 ring-offset-2 shadow-md' : 'opacity-90 hover:opacity-100 hover:-translate-y-0.5'}`}
            >
              {selected && <Check size={15} aria-hidden="true" className="absolute right-1.5 top-1.5" />}
              <span className="text-[10px] font-bold tracking-wide">PRIORITY</span>
              <span className="mt-1 text-3xl font-bold leading-none">{priority.value}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-navy-500">Priority 1 is the highest urgency and uses Pure Red. Under the requested shift, priority 2 also maps to the existing Pure Red category.</p>
    </fieldset>
  );
}
