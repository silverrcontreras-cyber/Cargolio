// ── Static regional data for the Enterprise Regional Settings module ──────────
// All data is pure and stateless. The context provider in regionalSettings.tsx
// consumes these arrays to populate dropdowns and apply presets.

export interface Country {
  code: string;
  name: string;
  flag: string;
  defaultCurrency: string;
  defaultTimezone: string;
  defaultLanguage: string;
  defaultLocale: string;
  defaultDistanceUnit: 'miles' | 'km';
  defaultWeightUnit: 'lb' | 'kg';
  defaultTempUnit: 'F' | 'C';
  defaultDateFormat: 'MM/DD/YYYY' | 'DD/MM/YYYY' | 'YYYY-MM-DD';
  defaultTimeFormat: '12h' | '24h';
  defaultFirstDayOfWeek: 'sunday' | 'monday';
  defaultPaperSize: 'letter' | 'legal' | 'a4';
}

export interface Currency {
  code: string;
  name: string;
  symbol: string;
  decimalDigits: number;
}

export interface TimezoneOption {
  value: string;
  label: string;
  group: string;
}

export interface LanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
}

export interface LocaleOption {
  code: string;
  label: string;
}

export interface RegionalPreset {
  id: string;
  label: string;
  description: string;
  settings: Omit<RegionalDefaults, 'language' | 'locale'> & { language: string; locale: string };
}

export interface RegionalDefaults {
  country: string;
  currency: string;
  timezone: string;
  language: string;
  locale: string;
  distanceUnit: 'miles' | 'km';
  weightUnit: 'lb' | 'kg';
  tempUnit: 'F' | 'C';
  dateFormat: 'MM/DD/YYYY' | 'DD/MM/YYYY' | 'YYYY-MM-DD';
  timeFormat: '12h' | '24h';
  firstDayOfWeek: 'sunday' | 'monday';
  paperSize: 'letter' | 'legal' | 'a4';
  currencyDecimals: number;
  distanceDecimals: number;
  weightDecimals: number;
}

// ── Countries ────────────────────────────────────────────────────────────────

export const COUNTRIES: Country[] = [
  { code: 'US', name: 'United States', flag: 'us', defaultCurrency: 'USD', defaultTimezone: 'America/New_York', defaultLanguage: 'en', defaultLocale: 'en-US', defaultDistanceUnit: 'miles', defaultWeightUnit: 'lb', defaultTempUnit: 'F', defaultDateFormat: 'MM/DD/YYYY', defaultTimeFormat: '12h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'letter' },
  { code: 'CA', name: 'Canada', flag: 'ca', defaultCurrency: 'CAD', defaultTimezone: 'America/Toronto', defaultLanguage: 'en', defaultLocale: 'en-CA', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '12h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'letter' },
  { code: 'GB', name: 'United Kingdom', flag: 'gb', defaultCurrency: 'GBP', defaultTimezone: 'Europe/London', defaultLanguage: 'en', defaultLocale: 'en-GB', defaultDistanceUnit: 'miles', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'AU', name: 'Australia', flag: 'au', defaultCurrency: 'AUD', defaultTimezone: 'Australia/Sydney', defaultLanguage: 'en', defaultLocale: 'en-AU', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '12h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'DE', name: 'Germany', flag: 'de', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Berlin', defaultLanguage: 'de', defaultLocale: 'de-DE', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD.MM.YYYY' as 'MM/DD/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'FR', name: 'France', flag: 'fr', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Paris', defaultLanguage: 'fr', defaultLocale: 'fr-FR', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'ES', name: 'Spain', flag: 'es', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Madrid', defaultLanguage: 'es', defaultLocale: 'es-ES', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'IT', name: 'Italy', flag: 'it', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Rome', defaultLanguage: 'it', defaultLocale: 'it-IT', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'NL', name: 'Netherlands', flag: 'nl', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Amsterdam', defaultLanguage: 'nl', defaultLocale: 'nl-NL', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'MX', name: 'Mexico', flag: 'mx', defaultCurrency: 'MXN', defaultTimezone: 'America/Mexico_City', defaultLanguage: 'es', defaultLocale: 'es-MX', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '12h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'letter' },
  { code: 'BR', name: 'Brazil', flag: 'br', defaultCurrency: 'BRL', defaultTimezone: 'America/Sao_Paulo', defaultLanguage: 'pt', defaultLocale: 'pt-BR', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'a4' },
  { code: 'JP', name: 'Japan', flag: 'jp', defaultCurrency: 'JPY', defaultTimezone: 'Asia/Tokyo', defaultLanguage: 'ja', defaultLocale: 'ja-JP', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'YYYY-MM-DD', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'a4' },
  { code: 'IN', name: 'India', flag: 'in', defaultCurrency: 'INR', defaultTimezone: 'Asia/Kolkata', defaultLanguage: 'en', defaultLocale: 'en-IN', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '12h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'CN', name: 'China', flag: 'cn', defaultCurrency: 'CNY', defaultTimezone: 'Asia/Shanghai', defaultLanguage: 'zh', defaultLocale: 'zh-CN', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'YYYY-MM-DD', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'AE', name: 'United Arab Emirates', flag: 'ae', defaultCurrency: 'AED', defaultTimezone: 'Asia/Dubai', defaultLanguage: 'en', defaultLocale: 'en-AE', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '12h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'a4' },
  { code: 'SG', name: 'Singapore', flag: 'sg', defaultCurrency: 'SGD', defaultTimezone: 'Asia/Singapore', defaultLanguage: 'en', defaultLocale: 'en-SG', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'CH', name: 'Switzerland', flag: 'ch', defaultCurrency: 'CHF', defaultTimezone: 'Europe/Zurich', defaultLanguage: 'de', defaultLocale: 'de-CH', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD.MM.YYYY' as 'MM/DD/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'NZ', name: 'New Zealand', flag: 'nz', defaultCurrency: 'NZD', defaultTimezone: 'Pacific/Auckland', defaultLanguage: 'en', defaultLocale: 'en-NZ', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '12h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'IE', name: 'Ireland', flag: 'ie', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Dublin', defaultLanguage: 'en', defaultLocale: 'en-IE', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'ZA', name: 'South Africa', flag: 'za', defaultCurrency: 'ZAR', defaultTimezone: 'Africa/Johannesburg', defaultLanguage: 'en', defaultLocale: 'en-ZA', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'YYYY-MM-DD', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'a4' },
  { code: 'SE', name: 'Sweden', flag: 'se', defaultCurrency: 'SEK', defaultTimezone: 'Europe/Stockholm', defaultLanguage: 'sv', defaultLocale: 'sv-SE', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'YYYY-MM-DD', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'NO', name: 'Norway', flag: 'no', defaultCurrency: 'NOK', defaultTimezone: 'Europe/Oslo', defaultLanguage: 'no', defaultLocale: 'nb-NO', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD.MM.YYYY' as 'MM/DD/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'DK', name: 'Denmark', flag: 'dk', defaultCurrency: 'DKK', defaultTimezone: 'Europe/Copenhagen', defaultLanguage: 'da', defaultLocale: 'da-DK', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD.MM.YYYY' as 'MM/DD/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'FI', name: 'Finland', flag: 'fi', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Helsinki', defaultLanguage: 'fi', defaultLocale: 'fi-FI', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD.MM.YYYY' as 'MM/DD/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'PL', name: 'Poland', flag: 'pl', defaultCurrency: 'PLN', defaultTimezone: 'Europe/Warsaw', defaultLanguage: 'pl', defaultLocale: 'pl-PL', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD.MM.YYYY' as 'MM/DD/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'TR', name: 'Turkey', flag: 'tr', defaultCurrency: 'TRY', defaultTimezone: 'Europe/Istanbul', defaultLanguage: 'tr', defaultLocale: 'tr-TR', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD.MM.YYYY' as 'MM/DD/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'SA', name: 'Saudi Arabia', flag: 'sa', defaultCurrency: 'SAR', defaultTimezone: 'Asia/Riyadh', defaultLanguage: 'ar', defaultLocale: 'ar-SA', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '12h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'a4' },
  { code: 'AR', name: 'Argentina', flag: 'ar', defaultCurrency: 'ARS', defaultTimezone: 'America/Argentina/Buenos_Aires', defaultLanguage: 'es', defaultLocale: 'es-AR', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'a4' },
  { code: 'CL', name: 'Chile', flag: 'cl', defaultCurrency: 'CLP', defaultTimezone: 'America/Santiago', defaultLanguage: 'es', defaultLocale: 'es-CL', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'a4' },
  { code: 'CO', name: 'Colombia', flag: 'co', defaultCurrency: 'COP', defaultTimezone: 'America/Bogota', defaultLanguage: 'es', defaultLocale: 'es-CO', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '12h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'letter' },
  { code: 'PE', name: 'Peru', flag: 'pe', defaultCurrency: 'PEN', defaultTimezone: 'America/Lima', defaultLanguage: 'es', defaultLocale: 'es-PE', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '12h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'a4' },
  { code: 'EG', name: 'Egypt', flag: 'eg', defaultCurrency: 'EGP', defaultTimezone: 'Africa/Cairo', defaultLanguage: 'ar', defaultLocale: 'ar-EG', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '12h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'a4' },
  { code: 'NG', name: 'Nigeria', flag: 'ng', defaultCurrency: 'NGN', defaultTimezone: 'Africa/Lagos', defaultLanguage: 'en', defaultLocale: 'en-NG', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '12h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'KE', name: 'Kenya', flag: 'ke', defaultCurrency: 'KES', defaultTimezone: 'Africa/Nairobi', defaultLanguage: 'en', defaultLocale: 'en-KE', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '12h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'a4' },
  { code: 'TH', name: 'Thailand', flag: 'th', defaultCurrency: 'THB', defaultTimezone: 'Asia/Bangkok', defaultLanguage: 'th', defaultLocale: 'th-TH', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'a4' },
  { code: 'ID', name: 'Indonesia', flag: 'id', defaultCurrency: 'IDR', defaultTimezone: 'Asia/Jakarta', defaultLanguage: 'id', defaultLocale: 'id-ID', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'a4' },
  { code: 'PH', name: 'Philippines', flag: 'ph', defaultCurrency: 'PHP', defaultTimezone: 'Asia/Manila', defaultLanguage: 'en', defaultLocale: 'en-PH', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'MM/DD/YYYY', defaultTimeFormat: '12h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'a4' },
  { code: 'MY', name: 'Malaysia', flag: 'my', defaultCurrency: 'MYR', defaultTimezone: 'Asia/Kuala_Lumpur', defaultLanguage: 'en', defaultLocale: 'en-MY', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '12h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'a4' },
  { code: 'VN', name: 'Vietnam', flag: 'vn', defaultCurrency: 'VND', defaultTimezone: 'Asia/Ho_Chi_Minh', defaultLanguage: 'vi', defaultLocale: 'vi-VN', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'KR', name: 'South Korea', flag: 'kr', defaultCurrency: 'KRW', defaultTimezone: 'Asia/Seoul', defaultLanguage: 'ko', defaultLocale: 'ko-KR', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'YYYY-MM-DD', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'a4' },
  { code: 'IL', name: 'Israel', flag: 'il', defaultCurrency: 'ILS', defaultTimezone: 'Asia/Jerusalem', defaultLanguage: 'he', defaultLocale: 'he-IL', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD.MM.YYYY' as 'MM/DD/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'sunday', defaultPaperSize: 'a4' },
  { code: 'PT', name: 'Portugal', flag: 'pt', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Lisbon', defaultLanguage: 'pt', defaultLocale: 'pt-PT', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'AT', name: 'Austria', flag: 'at', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Vienna', defaultLanguage: 'de', defaultLocale: 'de-AT', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD.MM.YYYY' as 'MM/DD/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'BE', name: 'Belgium', flag: 'be', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Brussels', defaultLanguage: 'nl', defaultLocale: 'nl-BE', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD.MM.YYYY' as 'MM/DD/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'CZ', name: 'Czech Republic', flag: 'cz', defaultCurrency: 'CZK', defaultTimezone: 'Europe/Prague', defaultLanguage: 'cs', defaultLocale: 'cs-CZ', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD.MM.YYYY' as 'MM/DD/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'GR', name: 'Greece', flag: 'gr', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Athens', defaultLanguage: 'el', defaultLocale: 'el-GR', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD/MM/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'HU', name: 'Hungary', flag: 'hu', defaultCurrency: 'HUF', defaultTimezone: 'Europe/Budapest', defaultLanguage: 'hu', defaultLocale: 'hu-HU', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'YYYY.MM.DD.' as 'MM/DD/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'RO', name: 'Romania', flag: 'ro', defaultCurrency: 'RON', defaultTimezone: 'Europe/Bucharest', defaultLanguage: 'ro', defaultLocale: 'ro-RO', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD.MM.YYYY' as 'MM/DD/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'RU', name: 'Russia', flag: 'ru', defaultCurrency: 'RUB', defaultTimezone: 'Europe/Moscow', defaultLanguage: 'ru', defaultLocale: 'ru-RU', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD.MM.YYYY' as 'MM/DD/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
  { code: 'UA', name: 'Ukraine', flag: 'ua', defaultCurrency: 'UAH', defaultTimezone: 'Europe/Kyiv', defaultLanguage: 'uk', defaultLocale: 'uk-UA', defaultDistanceUnit: 'km', defaultWeightUnit: 'kg', defaultTempUnit: 'C', defaultDateFormat: 'DD.MM.YYYY' as 'MM/DD/YYYY', defaultTimeFormat: '24h', defaultFirstDayOfWeek: 'monday', defaultPaperSize: 'a4' },
];

// ── Currencies ────────────────────────────────────────────────────────────────

export const CURRENCIES: Currency[] = [
  { code: 'USD', name: 'US Dollar', symbol: '$', decimalDigits: 2 },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$', decimalDigits: 2 },
  { code: 'EUR', name: 'Euro', symbol: '€', decimalDigits: 2 },
  { code: 'GBP', name: 'British Pound', symbol: '£', decimalDigits: 2 },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', decimalDigits: 2 },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$', decimalDigits: 2 },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥', decimalDigits: 0 },
  { code: 'CNY', name: 'Chinese Yuan', symbol: '¥', decimalDigits: 2 },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹', decimalDigits: 2 },
  { code: 'MXN', name: 'Mexican Peso', symbol: '$', decimalDigits: 2 },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$', decimalDigits: 2 },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF', decimalDigits: 2 },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', decimalDigits: 2 },
  { code: 'AED', name: 'UAE Dirham', symbol: 'د.إ', decimalDigits: 2 },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr', decimalDigits: 2 },
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr', decimalDigits: 2 },
  { code: 'DKK', name: 'Danish Krone', symbol: 'kr', decimalDigits: 2 },
  { code: 'PLN', name: 'Polish Zloty', symbol: 'zł', decimalDigits: 2 },
  { code: 'CZK', name: 'Czech Koruna', symbol: 'Kč', decimalDigits: 2 },
  { code: 'HUF', name: 'Hungarian Forint', symbol: 'Ft', decimalDigits: 0 },
  { code: 'RON', name: 'Romanian Leu', symbol: 'lei', decimalDigits: 2 },
  { code: 'TRY', name: 'Turkish Lira', symbol: '₺', decimalDigits: 2 },
  { code: 'ZAR', name: 'South African Rand', symbol: 'R', decimalDigits: 2 },
  { code: 'SAR', name: 'Saudi Riyal', symbol: '﷼', decimalDigits: 2 },
  { code: 'THB', name: 'Thai Baht', symbol: '฿', decimalDigits: 2 },
  { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp', decimalDigits: 0 },
  { code: 'PHP', name: 'Philippine Peso', symbol: '₱', decimalDigits: 2 },
  { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM', decimalDigits: 2 },
  { code: 'VND', name: 'Vietnamese Dong', symbol: '₫', decimalDigits: 0 },
  { code: 'KRW', name: 'South Korean Won', symbol: '₩', decimalDigits: 0 },
  { code: 'ILS', name: 'Israeli Shekel', symbol: '₪', decimalDigits: 2 },
  { code: 'CLP', name: 'Chilean Peso', symbol: '$', decimalDigits: 0 },
  { code: 'COP', name: 'Colombian Peso', symbol: '$', decimalDigits: 0 },
  { code: 'PEN', name: 'Peruvian Sol', symbol: 'S/', decimalDigits: 2 },
  { code: 'ARS', name: 'Argentine Peso', symbol: '$', decimalDigits: 2 },
  { code: 'EGP', name: 'Egyptian Pound', symbol: '£', decimalDigits: 2 },
  { code: 'NGN', name: 'Nigerian Naira', symbol: '₦', decimalDigits: 2 },
  { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh', decimalDigits: 2 },
  { code: 'UAH', name: 'Ukrainian Hryvnia', symbol: '₴', decimalDigits: 2 },
  { code: 'RUB', name: 'Russian Ruble', symbol: '₽', decimalDigits: 2 },
];

// ── Timezones (curated, grouped by region) ─────────────────────────────────────

export const TIMEZONES: TimezoneOption[] = [
  // North America
  { value: 'America/New_York', label: 'Eastern Time (ET)', group: 'North America' },
  { value: 'America/Chicago', label: 'Central Time (CT)', group: 'North America' },
  { value: 'America/Denver', label: 'Mountain Time (MT)', group: 'North America' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (PT)', group: 'North America' },
  { value: 'America/Anchorage', label: 'Alaska Time', group: 'North America' },
  { value: 'Pacific/Honolulu', label: 'Hawaii Time', group: 'North America' },
  { value: 'America/Toronto', label: 'Eastern Time (Canada)', group: 'North America' },
  { value: 'America/Vancouver', label: 'Pacific Time (Canada)', group: 'North America' },
  { value: 'America/Mexico_City', label: 'Mexico City', group: 'North America' },
  // South America
  { value: 'America/Sao_Paulo', label: 'São Paulo (BRT)', group: 'South America' },
  { value: 'America/Argentina/Buenos_Aires', label: 'Buenos Aires (ART)', group: 'South America' },
  { value: 'America/Santiago', label: 'Santiago (CLT)', group: 'South America' },
  { value: 'America/Bogota', label: 'Bogota (COT)', group: 'South America' },
  { value: 'America/Lima', label: 'Lima (PET)', group: 'South America' },
  // Europe
  { value: 'Europe/London', label: 'London (GMT/BST)', group: 'Europe' },
  { value: 'Europe/Dublin', label: 'Dublin (IST)', group: 'Europe' },
  { value: 'Europe/Berlin', label: 'Berlin / Vienna / Rome', group: 'Europe' },
  { value: 'Europe/Paris', label: 'Paris / Madrid', group: 'Europe' },
  { value: 'Europe/Amsterdam', label: 'Amsterdam / Brussels', group: 'Europe' },
  { value: 'Europe/Zurich', label: 'Zurich / Geneva', group: 'Europe' },
  { value: 'Europe/Stockholm', label: 'Stockholm / Oslo', group: 'Europe' },
  { value: 'Europe/Copenhagen', label: 'Copenhagen', group: 'Europe' },
  { value: 'Europe/Helsinki', label: 'Helsinki', group: 'Europe' },
  { value: 'Europe/Warsaw', label: 'Warsaw', group: 'Europe' },
  { value: 'Europe/Prague', label: 'Prague', group: 'Europe' },
  { value: 'Europe/Athens', label: 'Athens / Bucharest', group: 'Europe' },
  { value: 'Europe/Moscow', label: 'Moscow', group: 'Europe' },
  { value: 'Europe/Istanbul', label: 'Istanbul', group: 'Europe' },
  { value: 'Europe/Kyiv', label: 'Kyiv', group: 'Europe' },
  { value: 'Europe/Lisbon', label: 'Lisbon', group: 'Europe' },
  // Asia / Middle East
  { value: 'Asia/Dubai', label: 'Dubai (GST)', group: 'Asia / Middle East' },
  { value: 'Asia/Riyadh', label: 'Riyadh', group: 'Asia / Middle East' },
  { value: 'Asia/Tokyo', label: 'Tokyo (JST)', group: 'Asia / Middle East' },
  { value: 'Asia/Shanghai', label: 'Shanghai / Beijing (CST)', group: 'Asia / Middle East' },
  { value: 'Asia/Seoul', label: 'Seoul (KST)', group: 'Asia / Middle East' },
  { value: 'Asia/Singapore', label: 'Singapore (SGT)', group: 'Asia / Middle East' },
  { value: 'Asia/Kolkata', label: 'India (IST)', group: 'Asia / Middle East' },
  { value: 'Asia/Bangkok', label: 'Bangkok (ICT)', group: 'Asia / Middle East' },
  { value: 'Asia/Manila', label: 'Manila (PHT)', group: 'Asia / Middle East' },
  { value: 'Asia/Kuala_Lumpur', label: 'Kuala Lumpur (MYT)', group: 'Asia / Middle East' },
  { value: 'Asia/Ho_Chi_Minh', label: 'Ho Chi Minh City (ICT)', group: 'Asia / Middle East' },
  { value: 'Asia/Jerusalem', label: 'Jerusalem (IST)', group: 'Asia / Middle East' },
  // Oceania
  { value: 'Australia/Sydney', label: 'Sydney (AEDT)', group: 'Oceania' },
  { value: 'Australia/Melbourne', label: 'Melbourne (AEDT)', group: 'Oceania' },
  { value: 'Australia/Perth', label: 'Perth (AWST)', group: 'Oceania' },
  { value: 'Pacific/Auckland', label: 'Auckland (NZDT)', group: 'Oceania' },
  // Africa
  { value: 'Africa/Cairo', label: 'Cairo (EET)', group: 'Africa' },
  { value: 'Africa/Lagos', label: 'Lagos (WAT)', group: 'Africa' },
  { value: 'Africa/Johannesburg', label: 'Johannesburg (SAST)', group: 'Africa' },
  { value: 'Africa/Nairobi', label: 'Nairobi (EAT)', group: 'Africa' },
  // Universal
  { value: 'UTC', label: 'UTC', group: 'Universal' },
];

// ── Languages ──────────────────────────────────────────────────────────────────

export const LANGUAGES: LanguageOption[] = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch' },
  { code: 'it', label: 'Italian', nativeLabel: 'Italiano' },
  { code: 'pt', label: 'Portuguese', nativeLabel: 'Português' },
  { code: 'nl', label: 'Dutch', nativeLabel: 'Nederlands' },
  { code: 'sv', label: 'Swedish', nativeLabel: 'Svenska' },
  { code: 'no', label: 'Norwegian', nativeLabel: 'Norsk' },
  { code: 'da', label: 'Danish', nativeLabel: 'Dansk' },
  { code: 'fi', label: 'Finnish', nativeLabel: 'Suomi' },
  { code: 'pl', label: 'Polish', nativeLabel: 'Polski' },
  { code: 'cs', label: 'Czech', nativeLabel: 'Čeština' },
  { code: 'el', label: 'Greek', nativeLabel: 'Ελληνικά' },
  { code: 'hu', label: 'Hungarian', nativeLabel: 'Magyar' },
  { code: 'ro', label: 'Romanian', nativeLabel: 'Română' },
  { code: 'tr', label: 'Turkish', nativeLabel: 'Türkçe' },
  { code: 'ru', label: 'Russian', nativeLabel: 'Русский' },
  { code: 'uk', label: 'Ukrainian', nativeLabel: 'Українська' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語' },
  { code: 'ko', label: 'Korean', nativeLabel: '한국어' },
  { code: 'zh', label: 'Chinese', nativeLabel: '中文' },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية' },
  { code: 'he', label: 'Hebrew', nativeLabel: 'עברית' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'th', label: 'Thai', nativeLabel: 'ไทย' },
  { code: 'vi', label: 'Vietnamese', nativeLabel: 'Tiếng Việt' },
  { code: 'id', label: 'Indonesian', nativeLabel: 'Bahasa Indonesia' },
  { code: 'ms', label: 'Malay', nativeLabel: 'Bahasa Melayu' },
  { code: 'fil', label: 'Filipino', nativeLabel: 'Filipino' },
];

// ── Locales ────────────────────────────────────────────────────────────────────

export const LOCALES: LocaleOption[] = [
  { code: 'en-US', label: 'English (United States)' },
  { code: 'en-CA', label: 'English (Canada)' },
  { code: 'en-GB', label: 'English (United Kingdom)' },
  { code: 'en-AU', label: 'English (Australia)' },
  { code: 'en-NZ', label: 'English (New Zealand)' },
  { code: 'en-IE', label: 'English (Ireland)' },
  { code: 'en-IN', label: 'English (India)' },
  { code: 'en-SG', label: 'English (Singapore)' },
  { code: 'en-PH', label: 'English (Philippines)' },
  { code: 'en-MY', label: 'English (Malaysia)' },
  { code: 'en-NG', label: 'English (Nigeria)' },
  { code: 'en-KE', label: 'English (Kenya)' },
  { code: 'en-ZA', label: 'English (South Africa)' },
  { code: 'en-AE', label: 'English (UAE)' },
  { code: 'es-ES', label: 'Spanish (Spain)' },
  { code: 'es-MX', label: 'Spanish (Mexico)' },
  { code: 'es-AR', label: 'Spanish (Argentina)' },
  { code: 'es-CL', label: 'Spanish (Chile)' },
  { code: 'es-CO', label: 'Spanish (Colombia)' },
  { code: 'es-PE', label: 'Spanish (Peru)' },
  { code: 'fr-FR', label: 'French (France)' },
  { code: 'fr-CA', label: 'French (Canada)' },
  { code: 'de-DE', label: 'German (Germany)' },
  { code: 'de-AT', label: 'German (Austria)' },
  { code: 'de-CH', label: 'German (Switzerland)' },
  { code: 'it-IT', label: 'Italian (Italy)' },
  { code: 'pt-PT', label: 'Portuguese (Portugal)' },
  { code: 'pt-BR', label: 'Portuguese (Brazil)' },
  { code: 'nl-NL', label: 'Dutch (Netherlands)' },
  { code: 'nl-BE', label: 'Dutch (Belgium)' },
  { code: 'sv-SE', label: 'Swedish (Sweden)' },
  { code: 'nb-NO', label: 'Norwegian Bokmål (Norway)' },
  { code: 'da-DK', label: 'Danish (Denmark)' },
  { code: 'fi-FI', label: 'Finnish (Finland)' },
  { code: 'pl-PL', label: 'Polish (Poland)' },
  { code: 'cs-CZ', label: 'Czech (Czech Republic)' },
  { code: 'el-GR', label: 'Greek (Greece)' },
  { code: 'hu-HU', label: 'Hungarian (Hungary)' },
  { code: 'ro-RO', label: 'Romanian (Romania)' },
  { code: 'tr-TR', label: 'Turkish (Turkey)' },
  { code: 'ru-RU', label: 'Russian (Russia)' },
  { code: 'uk-UA', label: 'Ukrainian (Ukraine)' },
  { code: 'ja-JP', label: 'Japanese (Japan)' },
  { code: 'ko-KR', label: 'Korean (South Korea)' },
  { code: 'zh-CN', label: 'Chinese (Simplified, China)' },
  { code: 'ar-SA', label: 'Arabic (Saudi Arabia)' },
  { code: 'ar-EG', label: 'Arabic (Egypt)' },
  { code: 'he-IL', label: 'Hebrew (Israel)' },
  { code: 'hi-IN', label: 'Hindi (India)' },
  { code: 'th-TH', label: 'Thai (Thailand)' },
  { code: 'vi-VN', label: 'Vietnamese (Vietnam)' },
  { code: 'id-ID', label: 'Indonesian (Indonesia)' },
  { code: 'ms-MY', label: 'Malay (Malaysia)' },
  { code: 'fil-PH', label: 'Filipino (Philippines)' },
];

// ── Regional Presets ───────────────────────────────────────────────────────────

export const REGIONAL_PRESETS: RegionalPreset[] = [
  {
    id: 'us',
    label: 'United States',
    description: 'USD, Miles, Pounds, Fahrenheit, MM/DD/YYYY, 12h, Letter',
    settings: {
      country: 'US', currency: 'USD', timezone: 'America/New_York', language: 'en', locale: 'en-US',
      distanceUnit: 'miles', weightUnit: 'lb', tempUnit: 'F', dateFormat: 'MM/DD/YYYY',
      timeFormat: '12h', firstDayOfWeek: 'sunday', paperSize: 'letter',
      currencyDecimals: 2, distanceDecimals: 1, weightDecimals: 1,
    },
  },
  {
    id: 'ca',
    label: 'Canada',
    description: 'CAD, Kilometers, Kilograms, Celsius, DD/MM/YYYY, 12h, Letter',
    settings: {
      country: 'CA', currency: 'CAD', timezone: 'America/Toronto', language: 'en', locale: 'en-CA',
      distanceUnit: 'km', weightUnit: 'kg', tempUnit: 'C', dateFormat: 'DD/MM/YYYY',
      timeFormat: '12h', firstDayOfWeek: 'sunday', paperSize: 'letter',
      currencyDecimals: 2, distanceDecimals: 1, weightDecimals: 1,
    },
  },
  {
    id: 'uk',
    label: 'United Kingdom',
    description: 'GBP, Miles, Kilograms, Celsius, DD/MM/YYYY, 24h, A4',
    settings: {
      country: 'GB', currency: 'GBP', timezone: 'Europe/London', language: 'en', locale: 'en-GB',
      distanceUnit: 'miles', weightUnit: 'kg', tempUnit: 'C', dateFormat: 'DD/MM/YYYY',
      timeFormat: '24h', firstDayOfWeek: 'monday', paperSize: 'a4',
      currencyDecimals: 2, distanceDecimals: 1, weightDecimals: 1,
    },
  },
  {
    id: 'eu',
    label: 'Europe',
    description: 'EUR, Kilometers, Kilograms, Celsius, DD/MM/YYYY, 24h, A4',
    settings: {
      country: 'DE', currency: 'EUR', timezone: 'Europe/Berlin', language: 'en', locale: 'en-IE',
      distanceUnit: 'km', weightUnit: 'kg', tempUnit: 'C', dateFormat: 'DD/MM/YYYY',
      timeFormat: '24h', firstDayOfWeek: 'monday', paperSize: 'a4',
      currencyDecimals: 2, distanceDecimals: 1, weightDecimals: 1,
    },
  },
];

// ── Default settings (US) ──────────────────────────────────────────────────────

export const DEFAULT_REGIONAL_SETTINGS: RegionalDefaults = {
  country: 'US',
  currency: 'USD',
  timezone: 'America/New_York',
  language: 'en',
  locale: 'en-US',
  distanceUnit: 'miles',
  weightUnit: 'lb',
  tempUnit: 'F',
  dateFormat: 'MM/DD/YYYY',
  timeFormat: '12h',
  firstDayOfWeek: 'sunday',
  paperSize: 'letter',
  currencyDecimals: 2,
  distanceDecimals: 1,
  weightDecimals: 1,
};

// ── Helper: get country by code ─────────────────────────────────────────────────

export function getCountry(code: string): Country | undefined {
  return COUNTRIES.find(c => c.code === code);
}

// ── Helper: get currency by code ────────────────────────────────────────────────

export function getCurrency(code: string): Currency | undefined {
  return CURRENCIES.find(c => c.code === code);
}
