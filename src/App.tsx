import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Document, pdfjs } from 'react-pdf';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDownToLine, BookOpen, Check, ChevronLeft, ChevronRight, FilePlus2, FileText, FolderOpen, Highlighter, Languages, Maximize2, Minus, Moon, MousePointer2, PanelLeftClose, PanelLeftOpen, PenLine, Plus, RotateCcw, Save, Settings2, StickyNote, Sun, Trash2, Type, X } from 'lucide-react';
import type { Annotation, OpenedPdf, Settings, Tool } from './types';
import { COLORS, DEFAULT_SETTINGS } from './types';
import { exportOverlay } from './exportOverlay';
import PdfCanvas from './PdfCanvas';
import TranslateSidebar from './TranslateSidebar';
import Thumbnail from './Thumbnail';
import 'react-pdf/dist/Page/TextLayer.css';
import 'react-pdf/dist/Page/AnnotationLayer.css';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
type PdfProxy = Parameters<NonNullable<React.ComponentProps<typeof Document>['onLoadSuccess']>>[0];
type OutlineItem = { title: string; dest: string | unknown[] | null; items?: OutlineItem[] };
type SelectionInfo = { text: string; page: number; rects: { x: number; y: number; width: number; height: number }[]; top: number; left: number };
const uid = () => crypto.randomUUID();
const flattenOutline = (items: OutlineItem[], depth = 0): { item: OutlineItem; depth: number }[] => items.flatMap(item => [{ item, depth }, ...flattenOutline(item.items || [], depth + 1)]);

function readSettings(): Settings {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem('lumen-settings') || '{}') }; }
  catch { return DEFAULT_SETTINGS; }
}

export default function App() {
  const [opened, setOpened] = useState<OpenedPdf | null>(null);
  const [pdf, setPdf] = useState<PdfProxy | null>(null);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [pageSize, setPageSize] = useState({ width: 612, height: 792 });
  const [viewport, setViewport] = useState({ width: 900, height: 700 });
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState<'width' | 'page' | 'custom'>('width');
  const [drawer, setDrawer] = useState(true);
  const [drawerTab, setDrawerTab] = useState<'pages' | 'outline'>('pages');
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const outlineRows = useMemo(() => flattenOutline(outline), [outline]);
  const [dark, setDark] = useState(true);
  const [documentDark, setDocumentDark] = useState(false);
  const [tool, setTool] = useState<Tool>('select');
  const [color, setColor] = useState(COLORS[0].value);
  const [thickness, setThickness] = useState(5);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [history, setHistory] = useState<Annotation[][]>([]);
  const [dirty, setDirty] = useState(false);
  const [selection, setSelection] = useState<SelectionInfo | null>(null);
  const [activeTextBoxId, setActiveTextBoxId] = useState<string | null>(null);
  const [translateOpen, setTranslateOpen] = useState(false);
  const [source, setSource] = useState('auto');
  const [target, setTarget] = useState('ar');
  const [detected, setDetected] = useState('');
  const [translated, setTranslated] = useState('');
  const [translationSource, setTranslationSource] = useState('');
  const [translationError, setTranslationError] = useState('');
  const [translating, setTranslating] = useState(false);
  const [settings, setSettings] = useState<Settings>(readSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const viewerRef = useRef<HTMLDivElement>(null);
  const translationCounter = useRef(0);
  const revision = useRef(0);
  const ar = settings.language === 'ar';

  const notify = useCallback((message: string) => { setToast(message); window.setTimeout(() => setToast(''), 3000); }, []);
  useEffect(() => { const { libreKey: _libreKey, deeplKey: _deeplKey, ...preferences } = settings; localStorage.setItem('lumen-settings', JSON.stringify(preferences)); }, [settings]);
  useEffect(() => {
    if (!viewerRef.current) return;
    const observer = new ResizeObserver(entries => { const box = entries[0].contentRect; setViewport({ width: box.width, height: box.height }); });
    observer.observe(viewerRef.current); return () => observer.disconnect();
  }, [opened]);
  const renderedWidth = Math.max(220, Math.round(pageSize.width * (fit === 'width' ? Math.max(0.25, (viewport.width - 104) / pageSize.width) : fit === 'page' ? Math.min((viewport.width - 104) / pageSize.width, (viewport.height - 100) / pageSize.height) : zoom)));
  useEffect(() => setSelection(null), [renderedWidth]);
  const effectiveZoom = Math.round(renderedWidth / pageSize.width * 100);
  const file = useMemo(() => opened ? { data: Uint8Array.from(atob(opened.base64), char => char.charCodeAt(0)) } : null, [opened?.base64]);

  const loadPath = useCallback(async (path: string) => {
    if (!path.toLowerCase().endsWith('.pdf')) { notify('Choose a PDF file'); return; }
    setBusy(true);
    try {
      const doc = await invoke<OpenedPdf>('open_pdf', { path });
      setOpened(doc); setPdf(null); setPage(1); setPageInput('1'); setAnnotations(JSON.parse(doc.annotations) as Annotation[]);
      revision.current = 0; setHistory([]); setDirty(false); setSelection(null); setActiveTextBoxId(null); setTranslated(''); setTranslationSource(''); setTranslateOpen(false); setFit('width');
      notify(ar ? 'تم فتح الملف' : 'Document opened');
    } catch (error) { notify(String(error)); }
    finally { setBusy(false); }
  }, [notify, ar]);
  const chooseFile = useCallback(async () => {
    try { const path = await openDialog({ multiple: false, filters: [{ name: 'PDF documents', extensions: ['pdf'] }] }); if (typeof path === 'string') await loadPath(path); }
    catch (error) { notify(String(error)); }
  }, [loadPath, notify]);
  useEffect(() => {
    if (!isTauri()) return;
    invoke<string | null>('initial_file').then(path => { if (path) void loadPath(path); }).catch(() => {});
    const appWindow = getCurrentWebviewWindow();
    let unlisten: (() => void) | undefined;
    appWindow.onDragDropEvent(event => {
      const payload = event.payload as { type: string; paths?: string[] };
      if (payload.type === 'drop' && payload.paths?.[0]) void loadPath(payload.paths[0]);
    }).then(fn => unlisten = fn).catch(() => {});
    return () => unlisten?.();
  }, []);
  useEffect(() => {
    if (!pdf) return;
    pdf.getPage(page).then(proxy => { const view = proxy.getViewport({ scale: 1 }); setPageSize({ width: view.width, height: view.height }); }).catch(error => notify(String(error)));
  }, [pdf, page, notify]);
  function documentLoaded(proxy: PdfProxy) {
    setPdf(proxy);
    proxy.getOutline().then(value => setOutline((value || []) as unknown as OutlineItem[])).catch(() => setOutline([]));
  }
  function jump(value: number) { if (!opened) return; const next = Math.max(1, Math.min(opened.pageCount, value)); setPage(next); setPageInput(String(next)); setSelection(null); setActiveTextBoxId(null); }
  async function jumpOutline(item: OutlineItem) {
    if (!pdf || !item.dest) return;
    try { const destination = typeof item.dest === 'string' ? await pdf.getDestination(item.dest) : item.dest; if (!destination) return; const index = await pdf.getPageIndex(destination[0] as never); jump(index + 1); }
    catch { notify('Could not open outline location'); }
  }
  function mutate(next: Annotation[]) { revision.current++; setHistory(old => [...old.slice(-39), annotations]); setAnnotations(next); setDirty(true); }
  function addAnnotation(item: Annotation) { mutate([...annotations, item]); }
  function updateAnnotation(id: string, patch: Partial<Annotation>) { revision.current++; setAnnotations(old => old.map(item => item.id === id ? { ...item, ...patch } as Annotation : item)); setDirty(true); }
  function eraseAnnotation(id: string) { if (annotations.some(item => item.id === id)) mutate(annotations.filter(item => item.id !== id)); if (activeTextBoxId === id) setActiveTextBoxId(null); }
  useEffect(() => { if (activeTextBoxId && !annotations.some(item => item.id === activeTextBoxId)) setActiveTextBoxId(null); }, [activeTextBoxId, annotations]);
  function undo() { if (!history.length) return; revision.current++; setAnnotations(history.at(-1)!); setHistory(history.slice(0, -1)); setDirty(true); notify(ar ? 'تم التراجع' : 'Undone'); }
  function validPdfSelection(selectedPage: number, root: HTMLElement) {
    const selected = window.getSelection();
    const layer = root.querySelector('.react-pdf__Page__textContent');
    return selected && !selected.isCollapsed && selected.rangeCount > 0 && selected.toString().trim().length > 0 && layer?.contains(selected.anchorNode) && layer?.contains(selected.focusNode) && selectedPage === page ? selected : null;
  }
  function captureSelection(selectedPage: number, root: HTMLElement) {
    if (tool !== 'select') { setSelection(null); return; }
    const range = validPdfSelection(selectedPage, root); const text = range?.toString().trim();
    if (!range || !text) { setSelection(null); return; }
    const bounds = root.getBoundingClientRect();
    const rects = Array.from(range.getRangeAt(0).getClientRects()).filter(rect => rect.width > 0 && rect.height > 0 && rect.left < bounds.right && rect.right > bounds.left && rect.top < bounds.bottom && rect.bottom > bounds.top).map(rect => ({ x: Math.max(0, (rect.left - bounds.left) / bounds.width), y: Math.max(0, (rect.top - bounds.top) / bounds.height), width: Math.min(1, rect.width / bounds.width), height: Math.min(1, rect.height / bounds.height) }));
    if (!rects.length) { setSelection(null); return; }
    const last = Array.from(range.getRangeAt(0).getClientRects()).at(-1)!;
    setSelection({ text, page: selectedPage, rects, top: Math.max(80, last.top - 47), left: Math.min(window.innerWidth - 190, Math.max(12, last.left)) });
  }
  useEffect(() => {
    const onSelectionChange = () => {
      if (!selection) return;
      const root = viewerRef.current?.querySelector('.pdf-page');
      if (!(root instanceof HTMLElement) || !validPdfSelection(selection.page, root)) setSelection(null);
    };
    const onPointerDown = (event: PointerEvent) => {
      const element = event.target instanceof Element ? event.target : null;
      if (!element?.closest('[data-text-box-id]')) setActiveTextBoxId(null);
      if (!element?.closest('.selection-pill')) setSelection(null);
    };
    document.addEventListener('selectionchange', onSelectionChange);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => { document.removeEventListener('selectionchange', onSelectionChange); document.removeEventListener('pointerdown', onPointerDown, true); };
  });
  function highlightSelection() {
    if (!selection) return;
    mutate([...annotations, { id: uid(), page: selection.page, color, kind: 'selection', rects: selection.rects }]);
    window.getSelection()?.removeAllRanges(); setSelection(null); notify(ar ? 'تم التظليل' : 'Highlighted selection');
  }
  const translate = useCallback(async (value?: string) => {
    const text = value || selection?.text || translationSource;
    if (!text) return;
    setTranslationSource(text); setTranslateOpen(true); setTranslated(''); setTranslationError(''); setTranslating(true);
    const token = ++translationCounter.current;
    try {
      const result = await invoke<{ text: string; detectedLanguage?: string }>('translate_text', { request: { text, source, target, provider: settings.provider, endpoint: settings.libreEndpoint, apiKey: settings.provider === 'libre' ? settings.libreKey : settings.deeplKey } });
      if (token === translationCounter.current) { setTranslated(result.text); setDetected(result.detectedLanguage || ''); }
    } catch (error) { if (token === translationCounter.current) setTranslationError(String(error)); }
    finally { if (token === translationCounter.current) setTranslating(false); }
  }, [selection, translationSource, source, target, settings]);
  function translateSelection() { if (!selection) return; void translate(selection.text); window.getSelection()?.removeAllRanges(); setSelection(null); }
  function swapLanguages() { const nextSource = target; setTarget(source === 'auto' ? (detected || 'en') : source); setSource(nextSource); if (translated) { setTranslationSource(translated); setTranslated(''); } }
  function insertTranslationTextBox() {
    if (!opened || !translated.trim()) return;
    const root = viewerRef.current?.querySelector('.pdf-page');
    const viewportBounds = viewerRef.current?.getBoundingClientRect();
    const bounds = root?.getBoundingClientRect();
    const width = 0.38, height = 0.16;
    const visibleLeft = bounds && viewportBounds ? Math.max(bounds.left, viewportBounds.left) : 0;
    const visibleTop = bounds && viewportBounds ? Math.max(bounds.top, viewportBounds.top) : 0;
    const x = bounds ? Math.max(0.02, Math.min(1 - width - 0.02, (visibleLeft - bounds.left + 28) / bounds.width)) : 0.08;
    const y = bounds ? Math.max(0.02, Math.min(1 - height - 0.02, (visibleTop - bounds.top + 40) / bounds.height)) : 0.1;
    const id = uid();
    addAnnotation({ id, page, color, kind: 'text', x, y, width, height, text: translated, fontSize: 16, align: target === 'ar' ? 'right' : 'left', direction: target === 'ar' ? 'rtl' : 'ltr', fontFamily: target === 'ar' ? 'cairo' : 'system', background: '#ffffff' });
    setActiveTextBoxId(id); setTool('select'); setSelection(null);
    notify(ar ? 'أُدرجت الترجمة في مربع نص' : 'Translation inserted in a text box');
  }
  const saveDocument = useCallback(async (asNew: boolean) => {
    if (!opened || !pdf || busy) return;
    let outputPath = opened.path;
    if (asNew) {
      const selected = await saveDialog({ defaultPath: opened.path.replace(/\.pdf$/i, '-annotated.pdf'), filters: [{ name: 'PDF documents', extensions: ['pdf'] }] });
      if (!selected) return;
      outputPath = selected.toLowerCase().endsWith('.pdf') ? selected : `${selected}.pdf`;
    }
    setBusy(true);
    try {
      const savedRevision = revision.current;
      const annotatedPages = [...new Set(annotations.map(item => item.page))];
      const overlays = [];
      for (const number of annotatedPages) {
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        const pageProxy = await pdf.getPage(number);
        const view = pageProxy.view;
        const width = view[2] - view[0], height = view[3] - view[1];
        const visual = pageProxy.getViewport({ scale: 1 });
        overlays.push({ page: number, pngBase64: exportOverlay(annotations, number, visual.width, visual.height), rotation: pageProxy.rotate, x: view[0], y: view[1], width, height });
      }
      await invoke('save_pdf', { request: { sourceBase64: opened.base64, outputPath, annotations: JSON.stringify(annotations), overlays } });
      if (asNew) setOpened(old => old ? { ...old, path: outputPath, name: outputPath.split(/[\\/]/).at(-1) || old.name } : old);
      if (revision.current === savedRevision) setDirty(false);
      notify(asNew ? (ar ? 'تم الحفظ كملف جديد' : 'Saved as new file') : (ar ? 'تم الحفظ' : 'Saved'));
    } catch (error) { notify(String(error)); }
    finally { setBusy(false); }
  }, [opened, pdf, busy, annotations, notify, ar]);
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      const command = event.ctrlKey || event.metaKey;
      if (command && event.key.toLowerCase() === 's') { event.preventDefault(); void saveDocument(event.shiftKey); }
      if (command && event.key.toLowerCase() === 'z') { event.preventDefault(); undo(); }
      if (event.key === 'Escape') { setSettingsOpen(false); setSelection(null); setActiveTextBoxId(null); setTranslateOpen(false); }
      if (event.key === 'PageDown' && !(event.target instanceof HTMLInputElement)) jump(page + 1);
      if (event.key === 'PageUp' && !(event.target instanceof HTMLInputElement)) jump(page - 1);
    }
    window.addEventListener('keydown', keydown); return () => window.removeEventListener('keydown', keydown);
  });
  const tools: { id: Tool; icon: typeof MousePointer2; label: string }[] = [
    { id: 'select', icon: MousePointer2, label: ar ? 'تحديد' : 'Select' }, { id: 'highlighter', icon: Highlighter, label: ar ? 'تظليل' : 'Highlight' },
    { id: 'pen', icon: PenLine, label: ar ? 'قلم' : 'Pen' }, { id: 'eraser', icon: Trash2, label: ar ? 'ممحاة' : 'Eraser' },
    { id: 'text', icon: Type, label: ar ? 'مربع نصي' : 'Text box' }, { id: 'card', icon: StickyNote, label: ar ? 'كارت للنص' : 'Text card' },
  ];

  return <div className={`app-shell ${dark ? 'theme-dark' : 'theme-light'}`}>
    <header className="topbar">
      <div className="brand"><span className="brand-mark"><BookOpen size={20} strokeWidth={2.1}/></span><span>Lumen<span className="brand-dot">.</span></span></div>
      <div className="header-divider"/>
      <button className="top-button open-button" onClick={chooseFile} title="Open PDF"><FolderOpen size={17}/><span>{ar ? 'فتح PDF' : 'Open PDF'}</span></button>
      <div className="document-title" title={opened?.path || ''}><FileText size={16}/><span>{opened?.name || (ar ? 'لا يوجد ملف مفتوح' : 'No document open')}</span>{dirty && <span className="dirty-dot" title="Unsaved changes"/>}</div>
      <div className="header-spacer"/>
      <button className="icon-button top-action" onClick={() => setDark(!dark)} title={dark ? 'Light interface' : 'Dark interface'} aria-label="Toggle interface theme">{dark ? <Sun size={18}/> : <Moon size={18}/>}</button>
      <button className={`top-button ${documentDark ? 'pressed' : ''}`} onClick={() => setDocumentDark(!documentDark)} title="Toggle document dark mode" aria-pressed={documentDark}><Moon size={16}/><span>{ar ? 'وضع القراءة' : 'Page dark'}</span></button>
      <button className={`top-button ${translateOpen ? 'pressed' : ''}`} onClick={() => setTranslateOpen(!translateOpen)} title="Translate sidebar" aria-pressed={translateOpen}><Languages size={17}/><span>{ar ? 'ترجمة' : 'Translate'}</span></button>
      <div className="header-divider"/>
      <button className="icon-button top-action" title="Settings" aria-label="Settings" onClick={() => setSettingsOpen(true)}><Settings2 size={18}/></button>
      <button className="save-button" onClick={() => void saveDocument(false)} disabled={!opened || busy} title="Save (Ctrl/Cmd+S)"><Save size={16}/><span>{ar ? 'حفظ' : 'Save'}</span></button>
      <button className="icon-button top-action" onClick={() => void saveDocument(true)} disabled={!opened || busy} title="Save As (Ctrl/Cmd+Shift+S)" aria-label="Save as"><ArrowDownToLine size={18}/></button>
    </header>
    <div className="workspace">
      {opened && file ? <Document file={file} onLoadSuccess={documentLoaded} onLoadError={error => notify(error.message)} loading={<div className="document-loading"><div className="loading-ring"/><span>{ar ? 'جارٍ فتح المستند…' : 'Opening document…'}</span></div>} className="document-frame">
        <AnimatePresence initial={false}>{drawer && <motion.aside className="page-drawer" initial={{ width: 0, opacity: 0 }} animate={{ width: 202, opacity: 1 }} exit={{ width: 0, opacity: 0 }} transition={{ type: 'spring', stiffness: 360, damping: 36 }}>
          <div className="drawer-inner"><div className="drawer-head"><span>{ar ? 'المستند' : 'DOCUMENT'}</span><button className="icon-button" title="Close drawer" aria-label="Close drawer" onClick={() => setDrawer(false)}><PanelLeftClose size={17}/></button></div><div className="drawer-tabs"><button className={drawerTab === 'pages' ? 'active' : ''} onClick={() => setDrawerTab('pages')}>{ar ? 'الصفحات' : 'Pages'}</button><button className={drawerTab === 'outline' ? 'active' : ''} onClick={() => setDrawerTab('outline')}>{ar ? 'الفهرس' : 'Outline'}</button></div>
            <div className="drawer-content">{drawerTab === 'pages' ? <div className="thumb-grid">{Array.from({ length: opened.pageCount }, (_, index) => <Thumbnail key={index} page={index + 1} selected={page === index + 1} click={() => jump(index + 1)}/>)}</div> : outlineRows.length ? <div className="outline-list">{outlineRows.map(({ item, depth }, index) => <button key={index} style={{ paddingInlineStart: 9 + depth * 13 }} onClick={() => void jumpOutline(item)}>{item.title}</button>)}</div> : <div className="drawer-empty">{ar ? 'لا يحتوي الملف على فهرس' : 'No outline in this document'}</div>}</div>
          </div></motion.aside>}</AnimatePresence>
        <main className="reader-main">
          <div className="reader-toolbar"><div className="toolbar-group"><button className="icon-button" title={drawer ? 'Hide thumbnails' : 'Show thumbnails'} aria-label="Toggle thumbnails" onClick={() => setDrawer(!drawer)}>{drawer ? <PanelLeftClose size={18}/> : <PanelLeftOpen size={18}/>}</button><span className="toolbar-separator"/><button className="icon-button" disabled={page <= 1} title="Previous page" aria-label="Previous page" onClick={() => jump(page - 1)}><ChevronLeft size={18}/></button><input className="page-input" aria-label="Page number" value={pageInput} onChange={e => setPageInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') jump(Number(pageInput) || page); }} onBlur={() => jump(Number(pageInput) || page)}/><span className="page-total">/ {opened.pageCount}</span><button className="icon-button" disabled={page >= opened.pageCount} title="Next page" aria-label="Next page" onClick={() => jump(page + 1)}><ChevronRight size={18}/></button></div>
            <div className="toolbar-group zoom-group"><button className="icon-button" title="Zoom out" aria-label="Zoom out" onClick={() => { setFit('custom'); setZoom(Math.max(0.3, renderedWidth / pageSize.width - 0.1)); }}><Minus size={17}/></button><span className="zoom-value">{effectiveZoom}%</span><button className="icon-button" title="Zoom in" aria-label="Zoom in" onClick={() => { setFit('custom'); setZoom(Math.min(3, renderedWidth / pageSize.width + 0.1)); }}><Plus size={17}/></button><span className="toolbar-separator"/><button className={`fit-button ${fit === 'width' ? 'selected' : ''}`} onClick={() => setFit('width')}>{ar ? 'العرض' : 'Fit width'}</button><button className={`fit-button ${fit === 'page' ? 'selected' : ''}`} onClick={() => setFit('page')} title="Fit page"><Maximize2 size={15}/></button></div>
            <div className="toolbar-group"><button className="icon-button" title="Undo" aria-label="Undo" disabled={!history.length} onClick={undo}><RotateCcw size={17}/></button></div>
          </div>
          <div className="viewer-scroll" ref={viewerRef} onScroll={() => setSelection(null)}><div className="page-stage">{pdf && <PdfCanvas key={`${opened.path}-${page}`} page={page} width={renderedWidth} pageWidth={pageSize.width} pageHeight={pageSize.height} documentDark={documentDark} annotations={annotations} tool={tool} color={color} thickness={thickness} onAdd={addAnnotation} onUpdate={updateAnnotation} onErase={eraseAnnotation} onSelection={captureSelection} activeTextBoxId={activeTextBoxId} onActiveTextBoxChange={setActiveTextBoxId}/>}</div></div>
          <div className="bottom-dock"><div className="tool-list">{tools.map(item => <button key={item.id} className={`tool-button ${tool === item.id ? 'active' : ''}`} onClick={() => { setTool(item.id); setSelection(null); }} title={item.label} aria-label={item.label} aria-pressed={tool === item.id}><item.icon size={19} strokeWidth={1.9}/><span>{item.label}</span></button>)}</div><span className="dock-divider"/><div className="color-list" aria-label="Annotation colors">{COLORS.map(item => <button key={item.value} title={item.name} aria-label={item.name} aria-pressed={color === item.value} className={`swatch ${color === item.value ? 'selected' : ''}`} style={{ backgroundColor: item.value }} onClick={() => setColor(item.value)}/>)}</div>{(tool === 'pen' || tool === 'highlighter') && <label className="thickness-control" title="Stroke thickness"><span>{thickness}px</span><input type="range" min="2" max="18" value={thickness} aria-label="Stroke thickness" onChange={e => setThickness(Number(e.target.value))}/></label>}</div>
        </main>
      </Document> : <div className="empty-workspace" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const path = (e.dataTransfer.files[0] as File & { path?: string })?.path; if (path) void loadPath(path); }}><div className="empty-glow"/><div className="empty-art"><div className="paper back"/><div className="paper front"><div/><div/><div/><div/></div><span className="art-badge"><PenLine size={18}/></span></div><div className="eyebrow">YOUR READING SPACE</div><h1>{ar ? 'كل أفكارك، على الصفحة' : 'Read closely. Think freely.'}</h1><p>{ar ? 'افتح ملف PDF، أضف تعليقاتك، وترجم أي نص محدد دون مغادرة الصفحة.' : 'Open a PDF to read, annotate, and translate without leaving the page.'}</p><button className="primary-button empty-open" onClick={chooseFile}><FilePlus2 size={17}/>{ar ? 'فتح مستند PDF' : 'Open a PDF document'}</button><span className="drop-hint">{ar ? 'أو اسحب الملف إلى هذه النافذة' : 'or drop a PDF anywhere in this window'}</span></div>}
      <TranslateSidebar open={translateOpen} close={() => setTranslateOpen(false)} text={selection?.text || translationSource} result={translated} busy={translating} error={translationError} source={source} target={target} detected={detected} setSource={setSource} setTarget={setTarget} swap={swapLanguages} translate={() => void translate()} onInsertTextBox={insertTranslationTextBox} notify={notify} language={settings.language}/>
    </div>
    {selection && <div className="selection-pill" style={{ top: selection.top, left: selection.left }}><button onMouseDown={e => e.preventDefault()} onClick={translateSelection}><Languages size={15}/>{ar ? 'ترجمة' : 'Translate'}</button><span/><button onMouseDown={e => e.preventDefault()} onClick={highlightSelection}><Highlighter size={15}/>{ar ? 'تظليل' : 'Highlight'}</button></div>}
    <AnimatePresence>{settingsOpen && <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={e => { if (e.target === e.currentTarget) setSettingsOpen(false); }}><motion.div className="settings-modal" initial={{ opacity: 0, scale: 0.96, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 10 }} role="dialog" aria-modal="true" aria-label="Settings"><div className="settings-head"><div><div className="eyebrow">PREFERENCES</div><h2>{ar ? 'الإعدادات' : 'Settings'}</h2></div><button className="icon-button" title="Close settings" aria-label="Close settings" onClick={() => setSettingsOpen(false)}><X size={18}/></button></div><div className="settings-body"><label className="settings-field"><span>{ar ? 'لغة الواجهة' : 'Interface language'}</span><select value={settings.language} onChange={e => setSettings({ ...settings, language: e.target.value as Settings['language'] })}><option value="en">English</option><option value="ar">العربية</option></select></label><label className="settings-field"><span>{ar ? 'مزود الترجمة' : 'Translation provider'}</span><select value={settings.provider} onChange={e => setSettings({ ...settings, provider: e.target.value as Settings['provider'] })}><option value="mymemory">MyMemory · Free</option><option value="libre">LibreTranslate · Custom</option><option value="deepl">DeepL Free · API key</option></select></label>{settings.provider === 'libre' && <><label className="settings-field"><span>LibreTranslate endpoint</span><input placeholder="https://libretranslate.example.com/" value={settings.libreEndpoint} onChange={e => setSettings({ ...settings, libreEndpoint: e.target.value })}/></label><label className="settings-field"><span>API key · optional</span><input type="password" value={settings.libreKey} onChange={e => setSettings({ ...settings, libreKey: e.target.value })}/></label></>}{settings.provider === 'deepl' && <label className="settings-field"><span>DeepL Free API key</span><input type="password" value={settings.deeplKey} onChange={e => setSettings({ ...settings, deeplKey: e.target.value })}/></label>}<p className="settings-note">{ar ? 'تُحفظ الإعدادات على هذا الجهاز. ترسل الترجمة النص المحدد إلى المزود المختار.' : 'Preferences stay on this device. Translation sends selected text to the chosen provider.'}</p></div><div className="settings-footer"><button className="primary-button" onClick={() => setSettingsOpen(false)}><Check size={16}/>{ar ? 'تم' : 'Done'}</button></div></motion.div></motion.div>}</AnimatePresence>
    <AnimatePresence>{toast && <motion.div className="toast" role="status" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}><Check size={16}/><span>{toast}</span></motion.div>}</AnimatePresence>
    {busy && <div className="busy-indicator"><div className="loading-ring"/>{ar ? 'جارٍ المعالجة…' : 'Working…'}</div>}
  </div>;
}
