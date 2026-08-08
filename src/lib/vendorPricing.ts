import { supabase } from './supabase';

export interface FlatRate { id: string; name: string; price: number; }
export interface ZoneRate { id: string; name: string; price: number; }

export interface VendorPricing {
  useCustom: boolean;
  baseFee: number;
  perMile: number;
  minCharge: number;
  maxCharge: number;
  flatRates: FlatRate[];
  zones: ZoneRate[];
  discountPct: number;
  fuelSurcharge: number;
  afterHoursFee: number;
  weekendFee: number;
  holidayFee: number;
}

export const DEFAULT_PRICING: VendorPricing = {
  useCustom: false,
  baseFee: 0, perMile: 0,
  flatRates: [],
  zones: [],
  discountPct: 0, minCharge: 0, maxCharge: 0,
  fuelSurcharge: 0, afterHoursFee: 0, weekendFee: 0, holidayFee: 0,
};

interface PricingRow {
  id?: string;
  vendor_id: string;
  use_custom: boolean;
  base_fee: number;
  per_mile: number;
  min_charge: number;
  max_charge: number;
  flat_rates: FlatRate[];
  zones: ZoneRate[];
  discount_pct: number;
  fuel_surcharge: number;
  after_hours_fee: number;
  weekend_fee: number;
  holiday_fee: number;
}

function rowToPricing(r: PricingRow): VendorPricing {
  return {
    useCustom: r.use_custom ?? false,
    baseFee: Number(r.base_fee) || 0,
    perMile: Number(r.per_mile) || 0,
    minCharge: Number(r.min_charge) || 0,
    maxCharge: Number(r.max_charge) || 0,
    flatRates: Array.isArray(r.flat_rates) ? r.flat_rates : [],
    zones: Array.isArray(r.zones) ? r.zones : [],
    discountPct: Number(r.discount_pct) || 0,
    fuelSurcharge: Number(r.fuel_surcharge) || 0,
    afterHoursFee: Number(r.after_hours_fee) || 0,
    weekendFee: Number(r.weekend_fee) || 0,
    holidayFee: Number(r.holiday_fee) || 0,
  };
}

function pricingToRow(vendorId: string, p: VendorPricing): Omit<PricingRow, 'id'> {
  return {
    vendor_id: vendorId,
    use_custom: p.useCustom,
    base_fee: p.baseFee,
    per_mile: p.perMile,
    min_charge: p.minCharge,
    max_charge: p.maxCharge,
    flat_rates: p.flatRates,
    zones: p.zones,
    discount_pct: p.discountPct,
    fuel_surcharge: p.fuelSurcharge,
    after_hours_fee: p.afterHoursFee,
    weekend_fee: p.weekendFee,
    holiday_fee: p.holidayFee,
  };
}

export async function loadVendorPricing(vendorId: string): Promise<VendorPricing> {
  const { data, error } = await supabase
    .from('vendor_pricing')
    .select('*')
    .eq('vendor_id', vendorId)
    .maybeSingle();
  if (error) throw error;
  return data ? rowToPricing(data as PricingRow) : { ...DEFAULT_PRICING };
}

export async function saveVendorPricing(vendorId: string, p: VendorPricing): Promise<VendorPricing> {
  const row = pricingToRow(vendorId, p);
  const { data, error } = await supabase
    .from('vendor_pricing')
    .upsert(row, { onConflict: 'vendor_id' })
    .select('*')
    .maybeSingle();
  if (error) throw error;
  return data ? rowToPricing(data as PricingRow) : p;
}

export function validatePricing(p: VendorPricing): string | null {
  if (p.baseFee < 0) return 'Base fee cannot be negative.';
  if (p.perMile < 0) return 'Per mile rate cannot be negative.';
  if (p.minCharge < 0) return 'Minimum charge cannot be negative.';
  if (p.maxCharge < 0) return 'Maximum charge cannot be negative.';
  if (p.discountPct < 0 || p.discountPct > 100) return 'Discount must be between 0 and 100.';
  if (p.fuelSurcharge < 0) return 'Fuel surcharge cannot be negative.';
  if (p.afterHoursFee < 0) return 'After hours fee cannot be negative.';
  if (p.weekendFee < 0) return 'Weekend fee cannot be negative.';
  if (p.holidayFee < 0) return 'Holiday fee cannot be negative.';
  for (const f of p.flatRates) if (f.price < 0) return `Flat rate "${f.name}" price cannot be negative.`;
  for (const z of p.zones) if (z.price < 0) return `Zone "${z.name}" price cannot be negative.`;
  return null;
}

export interface PriceInput {
  miles?: number;
  flatRateName?: string;
  zoneName?: string;
  isAfterHours?: boolean;
  isWeekend?: boolean;
  isHoliday?: boolean;
}

export function calculateDeliveryPrice(p: VendorPricing, input: PriceInput = {}): number {
  const miles = input.miles ?? 0;
  let amount: number;

  // 1. Flat rate (if applicable)
  if (input.flatRateName) {
    const fr = p.flatRates.find(f => f.name.toLowerCase() === input.flatRateName!.toLowerCase());
    if (fr) { amount = fr.price; }
    else { amount = p.baseFee + miles * p.perMile; }
  }
  // 2. Zone rate (if applicable)
  else if (input.zoneName) {
    const z = p.zones.find(zn => zn.name.toLowerCase() === input.zoneName!.toLowerCase());
    if (z) { amount = z.price; }
    else { amount = p.baseFee + miles * p.perMile; }
  }
  // 3. Otherwise: Base Fee + (Miles × Per Mile Rate)
  else {
    amount = p.baseFee + miles * p.perMile;
  }

  // Apply Minimum Charge
  if (p.minCharge > 0 && amount < p.minCharge) amount = p.minCharge;
  // Apply Maximum Charge
  if (p.maxCharge > 0 && amount > p.maxCharge) amount = p.maxCharge;

  // Apply Fuel Surcharge (additive)
  if (p.fuelSurcharge > 0) amount += p.fuelSurcharge;
  // Apply After Hours Fee
  if (input.isAfterHours && p.afterHoursFee > 0) amount += p.afterHoursFee;
  // Apply Weekend Fee
  if (input.isWeekend && p.weekendFee > 0) amount += p.weekendFee;
  // Apply Holiday Fee
  if (input.isHoliday && p.holidayFee > 0) amount += p.holidayFee;

  // Apply Discount
  if (p.discountPct > 0) amount = amount * (1 - p.discountPct / 100);

  return Math.round(amount * 100) / 100;
}

export async function calculatePriceForVendor(vendorId: string, input: PriceInput = {}): Promise<number> {
  const p = await loadVendorPricing(vendorId);
  if (!p.useCustom) return 0;
  return calculateDeliveryPrice(p, input);
}
