export type Tool = 'select' | 'pen' | 'highlighter' | 'eraser' | 'text' | 'card';
export type Direction = 'ltr' | 'rtl';
export type Point = { x: number; y: number };
export type BaseAnnotation = { id: string; page: number; color: string };
export type StrokeAnnotation = BaseAnnotation & { kind: 'stroke'; tool: 'pen' | 'highlighter'; points: Point[]; thickness: number };
export type SelectionAnnotation = BaseAnnotation & { kind: 'selection'; rects: { x: number; y: number; width: number; height: number }[] };
export type TextAnnotation = BaseAnnotation & { kind: 'text'; x: number; y: number; width: number; height: number; text: string; fontSize: number; align: 'left' | 'center' | 'right' | 'justify'; direction: Direction; fontFamily?: string; background?: string };
export type CardAnnotation = BaseAnnotation & { kind: 'card'; x: number; y: number; width: number; title: string; body: string; collapsed: boolean; direction: Direction };
export type Annotation = StrokeAnnotation | SelectionAnnotation | TextAnnotation | CardAnnotation;
export type OpenedPdf = { name: string; path: string; base64: string; annotations: string; pageCount: number };
export type Provider = 'mymemory' | 'libre' | 'deepl';
import type { UiLanguage } from './i18n';
export type Settings = { provider: Provider; libreEndpoint: string; libreKey: string; deeplKey: string; language: UiLanguage };
export const DEFAULT_SETTINGS: Settings = { provider: 'mymemory', libreEndpoint: '', libreKey: '', deeplKey: '', language: 'en' };
export const COLORS = [
  { name: 'Amber Yellow', value: '#f7ca52' }, { name: 'Neon Lime', value: '#a6ea59' },
  { name: 'Cyan', value: '#4dcde2' }, { name: 'Rose Pink', value: '#ef83b0' },
  { name: 'Tangerine Orange', value: '#ff9d5c' }, { name: 'Violet', value: '#a88bea' },
  { name: 'Teal', value: '#57c7aa' }, { name: 'Coral', value: '#f57b77' },
  { name: 'Lavender', value: '#c9a7ed' }, { name: 'Gold', value: '#dfad48' },
];
export const TEXT_FONTS = [
  { name: 'System UI', value: 'system', css: 'system-ui, Arial, sans-serif' },
  { name: 'Cairo', value: 'cairo', css: 'Cairo, "Noto Sans Arabic", Arial, sans-serif' },
  { name: 'Tajawal', value: 'tajawal', css: 'Tajawal, "Noto Sans Arabic", Arial, sans-serif' },
  { name: 'Arial / Sans', value: 'arial', css: 'Arial, "Noto Sans Arabic", sans-serif' },
  { name: 'Serif', value: 'serif', css: 'Georgia, "Noto Naskh Arabic", serif' },
  { name: 'Monospace', value: 'mono', css: 'Consolas, "Courier New", monospace' },
] as const;
export const TEXT_BACKGROUNDS = [
  { name: 'Transparent', value: 'transparent', foreground: '#202735' },
  { name: 'Paper', value: '#ffffff', foreground: '#202735' },
  { name: 'Warm ivory', value: '#fff6e8', foreground: '#30291f' },
  { name: 'Soft blue', value: '#eaf1ff', foreground: '#1d3152' },
  { name: 'Soft mint', value: '#e6f5ef', foreground: '#1d3c32' },
  { name: 'Charcoal', value: '#30394a', foreground: '#f6f8fc' },
  { name: 'Midnight', value: '#182332', foreground: '#f6f8fc' },
] as const;
export const textFont = (value?: string) => TEXT_FONTS.find(font => font.value === value) || TEXT_FONTS[0];
export const textBackground = (value?: string) => TEXT_BACKGROUNDS.find(background => background.value === value) || TEXT_BACKGROUNDS[1];
export const LANGUAGES = [
  { code: 'auto', label: 'Auto Detect' }, { code: 'ar', label: 'العربية' },
  { code: 'en', label: 'English' }, { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' }, { code: 'es', label: 'Español' },
  { code: 'tr', label: 'Türkçe' }, { code: 'it', label: 'Italiano' },
  { code: 'pt', label: 'Português' }, { code: 'ru', label: 'Русский' },
];
