import React from 'react';

export function PageHeading({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return <div className="pulse-section-heading">
    <div><h1>{title}</h1>{description && <p>{description}</p>}</div>
    {actions && <div className="pulse-section-actions">{actions}</div>}
  </div>;
}

interface Segment<Id extends string> {
  id: Id;
  label: string;
  accessibleLabel?: string;
}

export function SegmentedControl<Id extends string>({ label, value, options, onChange }: {
  label: string;
  value: Id;
  options: ReadonlyArray<Segment<Id>>;
  onChange: (value: Id) => void;
}) {
  return <div className="pulse-segments" role="group" aria-label={label}>
    {options.map(option => <button key={option.id} type="button" aria-label={option.accessibleLabel} aria-pressed={value === option.id} onClick={() => onChange(option.id)}>{option.label}</button>)}
  </div>;
}
