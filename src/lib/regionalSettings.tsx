import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { supabase } from './supabase';
import {
  DEFAULT_REGIONAL_SETTINGS, getCountry, getCurrency,
  type RegionalDefaults,
} from './regionalData';

// ── Types ──────────────────────────────────────────────────────────────────────

export type RegionalSettings = RegionalDefaults;

interface RegionalContextValue {
  settings: RegionalSettings;
  loading: boolean;
  refresh: () => Promise<void>;
  // Central formatting service
  formatCurrency: (amount: number, opts?: { decimals?: number }) => string;
  formatDate: (date: string | Date | null, opts?: { withTime?: boolean }) => string;
  formatTime: (date: string | Date | null) => string;
  formatNumber: (value: number, opts?: { decimals?: number }) => string;
  formatDistance: (value: number, opts?: { decimals?: number }) => string;
  formatWeight: (value: number, opts?: { decimals?: number }) => string;
  formatTemperature: (value: number, opts?: { decimals?: number }) => string;
}

const RegionalContext = createContext<RegionalContextValue>({
  settings: DEFAULT_REGIONAL_SETTINGS,
  loading: true,
  refresh: async () => {},
  formatCurrency: () => '',
  formatDate: () => '',
  formatTime: () => '',
  formatNumber: () => '',
  formatDistance: () => '',
  formatWeight: () => '',
  formatTemperature: () => '',
});

export function useRegionalSettings() {
  return useContext(RegionalContext);
}

// ── Key mapping: app_settings keys → RegionalSettings fields ───────────────────

const KEY_MAP: Record<keyof RegionalSettings, string> = {
  country: 'reg_country',
  currency: 'reg_currency',
  timezone: 'reg_timezone',
  language: 'reg_language',
  locale: 'reg_locale',
  distanceUnit: 'reg_distance_unit',
  weightUnit: 'reg_weight_unit',
  tempUnit: 'reg_temp_unit',
  dateFormat: 'reg_date_format',
  timeFormat: 'reg_time_format',
  firstDayOfWeek: 'reg_first_day_of_week',
  paperSize: 'reg_paper_size',
  currencyDecimals: 'reg_currency_decimals',
  distanceDecimals: 'reg_distance_decimals',
  weightDecimals: 'reg_weight_decimals',
};



// ── Parsing helpers ─────────────────────────────────────────────────────────────

function parseSettings(rows: { key: string; value: string }[]): RegionalSettings {
  const map: Record<string, string> = {};
  rows.forEach(r => { map[r.key] = r.value; });

  const getStr = (key: keyof RegionalSettings, fallback: string): string => {
    const dbKey = KEY_MAP[key];
    const raw = map[dbKey];
    if (raw === undefined || raw === '') return fallback;
    return raw;
  };

  const getInt = (key: keyof RegionalSettings, fallback: number): number => {
    const dbKey = KEY_MAP[key];
    const raw = map[dbKey];
    if (raw === undefined || raw === '') return fallback;
    const parsed = parseInt(raw, 10);
    return isNaN(parsed) ? fallback : parsed;
  };

  const s: RegionalSettings = { ...DEFAULT_REGIONAL_SETTINGS };
  s.country = getStr('country', DEFAULT_REGIONAL_SETTINGS.country);
  s.currency = getStr('currency', DEFAULT_REGIONAL_SETTINGS.currency);
  s.timezone = getStr('timezone', DEFAULT_REGIONAL_SETTINGS.timezone);
  s.language = getStr('language', DEFAULT_REGIONAL_SETTINGS.language);
  s.locale = getStr('locale', DEFAULT_REGIONAL_SETTINGS.locale);
  s.distanceUnit = getStr('distanceUnit', DEFAULT_REGIONAL_SETTINGS.distanceUnit) as RegionalSettings['distanceUnit'];
  s.weightUnit = getStr('weightUnit', DEFAULT_REGIONAL_SETTINGS.weightUnit) as RegionalSettings['weightUnit'];
  s.tempUnit = getStr('tempUnit', DEFAULT_REGIONAL_SETTINGS.tempUnit) as RegionalSettings['tempUnit'];
  s.dateFormat = getStr('dateFormat', DEFAULT_REGIONAL_SETTINGS.dateFormat) as RegionalSettings['dateFormat'];
  s.timeFormat = getStr('timeFormat', DEFAULT_REGIONAL_SETTINGS.timeFormat) as RegionalSettings['timeFormat'];
  s.firstDayOfWeek = getStr('firstDayOfWeek', DEFAULT_REGIONAL_SETTINGS.firstDayOfWeek) as RegionalSettings['firstDayOfWeek'];
  s.paperSize = getStr('paperSize', DEFAULT_REGIONAL_SETTINGS.paperSize) as RegionalSettings['paperSize'];
  s.currencyDecimals = getInt('currencyDecimals', DEFAULT_REGIONAL_SETTINGS.currencyDecimals);
  s.distanceDecimals = getInt('distanceDecimals', DEFAULT_REGIONAL_SETTINGS.distanceDecimals);
  s.weightDecimals = getInt('weightDecimals', DEFAULT_REGIONAL_SETTINGS.weightDecimals);
  return s;
}

// ── Date formatting helper ──────────────────────────────────────────────────────

function applyDateFormat(date: Date, format: string): string {
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const yyyy = String(date.getFullYear());
  if (format === 'YYYY-MM-DD') return `${yyyy}-${mm}-${dd}`;
  if (format === 'DD/MM/YYYY') return `${dd}/${mm}/${yyyy}`;
  return `${mm}/${dd}/${yyyy}`;
}

// ── Provider ─────────────────────────────────────────────────────────────────────

export function RegionalSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<RegionalSettings>(DEFAULT_REGIONAL_SETTINGS);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const { data, error } = await supabase
      .from('app_settings')
      .select('key, value')
      .in('key', Object.values(KEY_MAP));

    if (error) {
      console.error('[regional] load error:', error.message);
      setLoading(false);
      return;
    }

    if (data && data.length > 0) {
      setSettings(parseSettings(data));
    } else {
      // No regional keys yet — fall back to the legacy time_zone key if present
      const { data: legacyRows } = await supabase
        .from('app_settings')
        .select('key, value')
        .in('key', ['time_zone', 'timezone', 'currency', 'date_format']);

      if (legacyRows && legacyRows.length > 0) {
        const legacy: Record<string, string> = {};
        legacyRows.forEach(r => { legacy[r.key] = r.value; });
        const merged: RegionalSettings = { ...DEFAULT_REGIONAL_SETTINGS };
        if (legacy['time_zone'] || legacy['timezone']) {
          merged.timezone = legacy['time_zone'] || legacy['timezone'];
        }
        if (legacy['currency']) merged.currency = legacy['currency'];
        if (legacy['date_format']) {
          merged.dateFormat = legacy['date_format'] as RegionalSettings['dateFormat'];
        }
        setSettings(merged);
      } else {
        setSettings(DEFAULT_REGIONAL_SETTINGS);
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // ── Central formatting service ─────────────────────────────────────────────────

  const formatCurrency = useCallback((amount: number, opts?: { decimals?: number }): string => {
    const decimals = opts?.decimals ?? settings.currencyDecimals;
    try {
      return new Intl.NumberFormat(settings.locale, {
        style: 'currency',
        currency: settings.currency,
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }).format(amount || 0);
    } catch {
      const sym = getCurrency(settings.currency)?.symbol ?? '$';
      return `${sym}${(amount || 0).toFixed(decimals)}`;
    }
  }, [settings.currency, settings.locale, settings.currencyDecimals]);

  const formatNumber = useCallback((value: number, opts?: { decimals?: number }): string => {
    const decimals = opts?.decimals ?? 0;
    try {
      return new Intl.NumberFormat(settings.locale, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }).format(value || 0);
    } catch {
      return (value || 0).toFixed(decimals);
    }
  }, [settings.locale]);

  const formatDate = useCallback((date: string | Date | null, opts?: { withTime?: boolean }): string => {
    if (!date) return '—';
    const d = typeof date === 'string' ? new Date(date) : date;
    if (isNaN(d.getTime())) return '—';

    // Use the timezone by converting to the target timezone's local time
    let displayDate = d;
    if (settings.timezone && settings.timezone !== 'UTC') {
      try {
        const tzString = d.toLocaleString('en-US', { timeZone: settings.timezone });
        displayDate = new Date(tzString);
      } catch {
        displayDate = d;
      }
    }

    const datePart = applyDateFormat(displayDate, settings.dateFormat);

    if (opts?.withTime) {
      const timePart = settings.timeFormat === '24h'
        ? displayDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
        : displayDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
      return `${datePart} ${timePart}`;
    }
    return datePart;
  }, [settings.dateFormat, settings.timeFormat, settings.timezone]);

  const formatTime = useCallback((date: string | Date | null): string => {
    if (!date) return '—';
    const d = typeof date === 'string' ? new Date(date) : date;
    if (isNaN(d.getTime())) return '—';

    let displayDate = d;
    if (settings.timezone && settings.timezone !== 'UTC') {
      try {
        const tzString = d.toLocaleString('en-US', { timeZone: settings.timezone });
        displayDate = new Date(tzString);
      } catch {
        displayDate = d;
      }
    }

    return settings.timeFormat === '24h'
      ? displayDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
      : displayDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  }, [settings.timeFormat, settings.timezone]);

  const formatDistance = useCallback((value: number, opts?: { decimals?: number }): string => {
    const decimals = opts?.decimals ?? settings.distanceDecimals;
    const unit = settings.distanceUnit === 'miles' ? 'mi' : 'km';
    const formatted = new Intl.NumberFormat(settings.locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value || 0);
    return `${formatted} ${unit}`;
  }, [settings.distanceUnit, settings.locale, settings.distanceDecimals]);

  const formatWeight = useCallback((value: number, opts?: { decimals?: number }): string => {
    const decimals = opts?.decimals ?? settings.weightDecimals;
    const unit = settings.weightUnit === 'lb' ? 'lb' : 'kg';
    const formatted = new Intl.NumberFormat(settings.locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value || 0);
    return `${formatted} ${unit}`;
  }, [settings.weightUnit, settings.locale, settings.weightDecimals]);

  const formatTemperature = useCallback((value: number, opts?: { decimals?: number }): string => {
    const decimals = opts?.decimals ?? 0;
    const unit = settings.tempUnit === 'F' ? '°F' : '°C';
    return `${(value || 0).toFixed(decimals)}${unit}`;
  }, [settings.tempUnit]);

  return (
    <RegionalContext.Provider value={{
      settings,
      loading,
      refresh,
      formatCurrency,
      formatDate,
      formatTime,
      formatNumber,
      formatDistance,
      formatWeight,
      formatTemperature,
    }}>
      {children}
    </RegionalContext.Provider>
  );
}

// ── Save helper (used by Settings page) ─────────────────────────────────────────

export async function saveRegionalSettings(settings: RegionalSettings): Promise<boolean> {
  const rows = Object.entries(KEY_MAP).map(([field, dbKey]) => ({
    key: dbKey,
    value: String(settings[field as keyof RegionalSettings]),
    updated_at: new Date().toISOString(),
  }));

  const { error } = await supabase
    .from('app_settings')
    .upsert(rows, { onConflict: 'tenant_id,key' });

  if (error) {
    console.error('[regional] save error:', error.message);
    return false;
  }
  return true;
}

// ── Country defaults helper ─────────────────────────────────────────────────────

export function getCountryDefaults(countryCode: string): Partial<RegionalSettings> {
  const country = getCountry(countryCode);
  if (!country) return {};
  return {
    country: country.code,
    currency: country.defaultCurrency,
    timezone: country.defaultTimezone,
    language: country.defaultLanguage,
    locale: country.defaultLocale,
    distanceUnit: country.defaultDistanceUnit,
    weightUnit: country.defaultWeightUnit,
    tempUnit: country.defaultTempUnit,
    dateFormat: country.defaultDateFormat,
    timeFormat: country.defaultTimeFormat,
    firstDayOfWeek: country.defaultFirstDayOfWeek,
    paperSize: country.defaultPaperSize,
  };
}
