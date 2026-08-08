import { cn } from '../lib/utils';

export interface AddressValue {
  street: string;
  suite: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  notes: string;
}

export const EMPTY_ADDRESS: AddressValue = {
  street: '',
  suite: '',
  city: '',
  state: '',
  zip: '',
  country: 'United States',
  notes: '',
};

/** Compose a human-readable single-line address string for storage. */
export function composeAddress(a: AddressValue): string {
  const line1 = [a.street.trim(), a.suite.trim()].filter(Boolean).join(', ');
  const line2Parts: string[] = [];
  if (a.city.trim()) line2Parts.push(a.city.trim());
  const stateZip = [a.state.trim(), a.zip.trim()].filter(Boolean).join(' ');
  if (stateZip) line2Parts.push(stateZip);
  const line2 = line2Parts.join(', ');
  const country = a.country.trim() !== 'United States' ? a.country.trim() : '';
  return [line1, line2, country].filter(Boolean).join(', ');
}

/** Load a stored single-line address string into AddressValue (street only). */
export function parseAddress(raw: string): AddressValue {
  return { ...EMPTY_ADDRESS, street: raw };
}

interface AddressFieldsProps {
  value: AddressValue;
  onChange: (field: keyof AddressValue, val: string) => void;
  notesLabel?: string;
  showNotes?: boolean;
  fieldCls?: string;
  labelCls?: string;
  className?: string;
}

const US_STATES = [
  'Alabama','Alaska','Arizona','Arkansas','California','Colorado','Connecticut',
  'Delaware','Florida','Georgia','Hawaii','Idaho','Illinois','Indiana','Iowa',
  'Kansas','Kentucky','Louisiana','Maine','Maryland','Massachusetts','Michigan',
  'Minnesota','Mississippi','Missouri','Montana','Nebraska','Nevada',
  'New Hampshire','New Jersey','New Mexico','New York','North Carolina',
  'North Dakota','Ohio','Oklahoma','Oregon','Pennsylvania','Rhode Island',
  'South Carolina','South Dakota','Tennessee','Texas','Utah','Vermont',
  'Virginia','Washington','West Virginia','Wisconsin','Wyoming',
  'District of Columbia',
];

export default function AddressFields({
  value,
  onChange,
  notesLabel = 'Notes',
  showNotes = true,
  fieldCls,
  labelCls,
  className,
}: AddressFieldsProps) {
  const fc = fieldCls ?? 'w-full bg-[#0b0e14] border border-[#1e2836] rounded-lg py-2 px-3 text-sm text-white placeholder-dark-600 outline-none focus:border-blue-500/50 transition-colors';
  const lc = labelCls ?? 'text-[10px] font-semibold text-dark-500 uppercase tracking-wider block mb-1';

  return (
    <div className={cn('space-y-2.5', className)}>
      {/* Street Address */}
      <div>
        <label className={lc}>Street Address *</label>
        <input
          value={value.street}
          onChange={e => onChange('street', e.target.value)}
          placeholder="123 Main Street"
          className={fc}
          autoComplete="address-line1"
          data-field-type="street"
        />
      </div>

      {/* Suite */}
      <div>
        <label className={lc}>Suite / Unit / Apt</label>
        <input
          value={value.suite}
          onChange={e => onChange('suite', e.target.value)}
          placeholder="Suite 200"
          className={fc}
          autoComplete="address-line2"
          data-field-type="suite"
        />
      </div>

      {/* City / State / ZIP on one row */}
      <div className="grid grid-cols-5 gap-2">
        <div className="col-span-2">
          <label className={lc}>City</label>
          <input
            value={value.city}
            onChange={e => onChange('city', e.target.value)}
            placeholder="San Diego"
            className={fc}
            autoComplete="address-level2"
            data-field-type="city"
          />
        </div>
        <div>
          <label className={lc}>State</label>
          <select
            value={value.state}
            onChange={e => onChange('state', e.target.value)}
            className={fc}
            data-field-type="state"
          >
            <option value="">State</option>
            {US_STATES.map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="col-span-2">
          <label className={lc}>ZIP Code</label>
          <input
            value={value.zip}
            onChange={e => onChange('zip', e.target.value)}
            placeholder="92121"
            className={fc}
            autoComplete="postal-code"
            data-field-type="zip"
            maxLength={10}
          />
        </div>
      </div>

      {/* Country */}
      <div>
        <label className={lc}>Country</label>
        <select
          value={value.country}
          onChange={e => onChange('country', e.target.value)}
          className={fc}
          data-field-type="country"
        >
          <option value="United States">United States</option>
          <option value="Canada">Canada</option>
          <option value="Mexico">Mexico</option>
          <option value="Other">Other</option>
        </select>
      </div>

      {/* Notes */}
      {showNotes && (
        <div>
          <label className={lc}>{notesLabel}</label>
          <input
            value={value.notes}
            onChange={e => onChange('notes', e.target.value)}
            placeholder="Gate code, floor, loading dock instructions…"
            className={fc}
          />
        </div>
      )}
    </div>
  );
}
