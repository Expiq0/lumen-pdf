import { Page } from 'react-pdf';
import { useRef } from 'react';
import type { Annotation, Point, TextAnnotation, Tool } from './types';
import { TEXT_BACKGROUNDS, TEXT_FONTS, textBackground, textFont } from './types';
import { uiText, type UiLanguage } from './i18n';

type Props = {
  page: number; width: number; pageWidth: number; pageHeight: number; documentDark: boolean; annotations: Annotation[]; tool: Tool;
  color: string; thickness: number; onAdd: (annotation: Annotation) => void;
  onUpdate: (id: string, update: Partial<Annotation>) => void; onErase: (id: string) => void;
  onSelection: (page: number, root: HTMLElement) => void;
  activeTextBoxId: string | null; onActiveTextBoxChange: (id: string | null) => void; language: UiLanguage;
};

const uid = () => crypto.randomUUID();
const clamp = (value: number) => Math.max(0, Math.min(1, value));

export default function PdfCanvas(props: Props) {
  const t = uiText(props.language);
  const root = useRef<HTMLDivElement>(null);
  const selectionPointerStarted = useRef(false);
  const active = useRef<string | null>(null);
  const drag = useRef<{ id: string; startX: number; startY: number; x: number; y: number; width: number; height: number } | null>(null);
  const resize = useRef<{ id: string; edge: string; startX: number; startY: number; x: number; y: number; width: number; height: number } | null>(null);
  const pageAnnotations = props.annotations.filter(item => item.page === props.page);
  function point(event: React.PointerEvent): Point {
    const rect = root.current!.getBoundingClientRect();
    return { x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) };
  }
  function begin(event: React.PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('[data-ann-id]') && props.tool !== 'eraser') return;
    if (props.tool === 'pen' || props.tool === 'highlighter') {
      event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
      const id = uid(); active.current = id;
      props.onAdd({ id, page: props.page, color: props.color, kind: 'stroke', tool: props.tool, points: [point(event)], thickness: props.thickness });
    } else if (props.tool === 'text' || props.tool === 'card') {
      if ((event.target as HTMLElement).closest('[data-ann-id]')) return;
      event.preventDefault();
      const position = point(event); const id = uid();
       if (props.tool === 'text') { props.onAdd({ id, page: props.page, color: props.color, kind: 'text', x: Math.min(position.x, 0.66), y: Math.min(position.y, 0.89), width: 0.34, height: 0.11, text: '', fontSize: 16, align: props.language === 'ar' ? 'right' : 'left', direction: props.language === 'ar' ? 'rtl' : 'ltr', fontFamily: 'system', background: '#ffffff' }); props.onActiveTextBoxChange(id); }
       else props.onAdd({ id, page: props.page, color: props.color, kind: 'card', x: position.x, y: position.y, width: 0.37, title: t.note, body: '', collapsed: false, direction: props.language === 'ar' ? 'rtl' : 'ltr' });
    } else if (props.tool === 'eraser') eraseUnder(event);
  }
  function eraseUnder(event: React.PointerEvent) {
    const element = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-ann-id]');
    if (element) props.onErase(element.getAttribute('data-ann-id')!);
  }
  function move(event: React.PointerEvent<HTMLDivElement>) {
    if (active.current) {
      const id = active.current; const existing = props.annotations.find(item => item.id === id);
      if (existing?.kind === 'stroke') props.onUpdate(id, { points: [...existing.points, point(event)] } as Partial<Annotation>);
    } else if (props.tool === 'eraser' && event.buttons) eraseUnder(event);
  }
  function end() { active.current = null; }
  function dragStart(event: React.PointerEvent, annotation: Annotation) {
    if (props.tool === 'eraser') { props.onErase(annotation.id); props.onActiveTextBoxChange(null); return; }
    if (props.tool !== 'select') return;
    event.preventDefault(); event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    if (annotation.kind === 'text') props.onActiveTextBoxChange(annotation.id);
    if (annotation.kind === 'text' || annotation.kind === 'card') drag.current = { id: annotation.id, startX: event.clientX, startY: event.clientY, x: annotation.x, y: annotation.y, width: annotation.width, height: annotation.kind === 'text' ? annotation.height : 0.12 };
  }
  function dragMove(event: React.PointerEvent) {
    if (!drag.current || !root.current) return;
    const rect = root.current.getBoundingClientRect();
    props.onUpdate(drag.current.id, { x: Math.min(1 - drag.current.width, clamp(drag.current.x + (event.clientX - drag.current.startX) / rect.width)), y: Math.min(1 - drag.current.height, clamp(drag.current.y + (event.clientY - drag.current.startY) / rect.height)) } as Partial<Annotation>);
  }
  function resizeStart(event: React.PointerEvent, annotation: TextAnnotation, edge: string) {
    event.preventDefault(); event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    props.onActiveTextBoxChange(annotation.id);
    resize.current = { id: annotation.id, edge, startX: event.clientX, startY: event.clientY, x: annotation.x, y: annotation.y, width: annotation.width, height: annotation.height };
  }
  function resizeMove(event: React.PointerEvent) {
    const start = resize.current;
    if (!start || !root.current) return;
    const bounds = root.current.getBoundingClientRect();
    const dx = (event.clientX - start.startX) / bounds.width;
    const dy = (event.clientY - start.startY) / bounds.height;
    const minWidth = Math.min(0.3, 90 / bounds.width);
    const minHeight = Math.min(0.3, 54 / bounds.height);
    let x = start.x, y = start.y, width = start.width, height = start.height;
    if (start.edge.includes('e')) width = Math.max(minWidth, Math.min(1 - x, start.width + dx));
    if (start.edge.includes('s')) height = Math.max(minHeight, Math.min(1 - y, start.height + dy));
    if (start.edge.includes('w')) { x = Math.max(0, Math.min(start.x + start.width - minWidth, start.x + dx)); width = start.x + start.width - x; }
    if (start.edge.includes('n')) { y = Math.max(0, Math.min(start.y + start.height - minHeight, start.y + dy)); height = start.y + start.height - y; }
    props.onUpdate(start.id, { x, y, width, height } as Partial<Annotation>);
  }
  return <div ref={root} dir="ltr" className={`pdf-page ${props.documentDark ? 'document-dark' : ''}`} onPointerDownCapture={event => { selectionPointerStarted.current = !!(event.target as HTMLElement).closest('.react-pdf__Page__textContent span'); }} onMouseUp={() => { if (selectionPointerStarted.current && root.current) props.onSelection(props.page, root.current); selectionPointerStarted.current = false; }}>
    <Page pageNumber={props.page} width={props.width} renderAnnotationLayer renderTextLayer loading={<div className="page-loading"><div className="shimmer-line"/><div className="shimmer-line"/><div className="shimmer-line short"/></div>}/>
    <div className={`annotation-layer ${props.tool !== 'select' ? 'tool-active' : ''}`} onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <svg className="annotation-svg" viewBox="0 0 1 1" preserveAspectRatio="none">
        {pageAnnotations.map(item => item.kind === 'selection' ? item.rects.map((rect, index) => <rect key={`${item.id}-${index}`} data-ann-id={item.id} x={rect.x} y={rect.y} width={rect.width} height={rect.height} fill={item.color} fillOpacity={0.44} onPointerDown={e => { if (props.tool === 'eraser') { e.stopPropagation(); props.onErase(item.id); } }}/>) : item.kind === 'stroke' ? <polyline key={item.id} data-ann-id={item.id} points={item.points.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke={item.color} strokeOpacity={item.tool === 'highlighter' ? 0.44 : 0.95} strokeWidth={item.thickness / props.width} strokeLinecap="round" strokeLinejoin="round" onPointerDown={e => { if (props.tool === 'eraser') { e.stopPropagation(); props.onErase(item.id); } }}/> : null)}
      </svg>
      {pageAnnotations.map(item => item.kind === 'text' ? <div key={item.id} data-ann-id={item.id} data-text-box-id={item.id} className={`text-annotation ${props.activeTextBoxId === item.id ? 'is-selected' : ''}`} style={{ left: `${item.x * 100}%`, top: `${item.y * 100}%`, width: `${item.width * 100}%`, height: `${item.height * 100}%` }} onPointerDown={() => props.onActiveTextBoxChange(item.id)}>
        {props.activeTextBoxId === item.id && <><div className={`text-formatting ${item.x > 0.4 ? 'format-align-end' : ''}`} style={{ maxWidth: Math.max(220, props.width - 18) }} onPointerDown={e => e.stopPropagation()}>
           <div className="annotation-handle" onPointerDown={e => dragStart(e, item)} onPointerMove={dragMove} onPointerUp={() => drag.current = null} aria-label={t.moveTextBox} title={t.dragTextBox}>⋮⋮ <span>{t.textBox}</span></div>
           <div className="text-options"><select aria-label={t.fontFamily} title={t.fontFamily} value={item.fontFamily || 'system'} onChange={e => props.onUpdate(item.id, { fontFamily: e.target.value } as Partial<Annotation>)}>{TEXT_FONTS.map(font => <option key={font.value} value={font.value}>{font.name}</option>)}</select><input title={t.fontSize} aria-label={t.fontSize} type="number" min="8" max="72" value={item.fontSize} onChange={e => props.onUpdate(item.id, { fontSize: Math.min(72, Math.max(8, Number(e.target.value) || 8)) } as Partial<Annotation>)}/><select aria-label={t.textAlignment} value={item.align} onChange={e => props.onUpdate(item.id, { align: e.target.value } as Partial<Annotation>)}><option value="left">{t.left}</option><option value="center">{t.center}</option><option value="right">{t.right}</option><option value="justify">{t.justify}</option></select><button title={t.toggleDirection} aria-label={t.toggleDirection} onClick={() => props.onUpdate(item.id, { direction: item.direction === 'rtl' ? 'ltr' : 'rtl' } as Partial<Annotation>)}>{item.direction.toUpperCase()}</button><label className="background-control" title={t.textBackground}><span className="background-preview" style={{ backgroundColor: textBackground(item.background).value }}/><select aria-label={t.textBackground} value={item.background || '#ffffff'} onChange={e => props.onUpdate(item.id, { background: e.target.value } as Partial<Annotation>)}>{TEXT_BACKGROUNDS.map(option => <option key={option.value} value={option.value}>{option.name}</option>)}</select></label></div>
         </div>{['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(edge => <button key={edge} type="button" className={`resize-handle resize-${edge}`} title={`${t.resizeTextBox} ${edge}`} aria-label={`${t.resizeTextBox} ${edge}`} onPointerDown={event => resizeStart(event, item, edge)} onPointerMove={resizeMove} onPointerUp={() => resize.current = null} onPointerCancel={() => resize.current = null}/>)}</>}
         <textarea dir={item.direction} style={{ fontSize: item.fontSize * props.width / props.pageWidth, textAlign: item.align, fontFamily: textFont(item.fontFamily).css, background: textBackground(item.background).value, color: textBackground(item.background).value === 'transparent' && props.documentDark ? '#f6f8fc' : textBackground(item.background).foreground }} placeholder={t.typeHere} value={item.text} onFocus={() => props.onActiveTextBoxChange(item.id)} onChange={e => props.onUpdate(item.id, { text: e.target.value } as Partial<Annotation>)}/>
      </div> : item.kind === 'card' ? <div key={item.id} data-ann-id={item.id} className="note-card" style={{ left: `${item.x * 100}%`, top: `${item.y * 100}%`, width: `${item.width * 100}%`, borderInlineStartColor: item.color }}>
         <div className="card-handle" onPointerDown={e => dragStart(e, item)} onPointerMove={dragMove} onPointerUp={() => drag.current = null}><span>⋮⋮</span><input aria-label={t.noteTitle} dir={item.direction} value={item.title} onPointerDown={e => e.stopPropagation()} onChange={e => props.onUpdate(item.id, { title: e.target.value } as Partial<Annotation>)}/><button title={item.collapsed ? t.expandCard : t.collapseCard} onPointerDown={e => e.stopPropagation()} onClick={() => props.onUpdate(item.id, { collapsed: !item.collapsed } as Partial<Annotation>)}>{item.collapsed ? '+' : '−'}</button></div>
         {!item.collapsed && <><textarea aria-label={t.noteBody} dir={item.direction} placeholder={t.writeNote} value={item.body} onChange={e => props.onUpdate(item.id, { body: e.target.value } as Partial<Annotation>)}/><button className="direction-button" onClick={() => props.onUpdate(item.id, { direction: item.direction === 'rtl' ? 'ltr' : 'rtl' } as Partial<Annotation>)}>{item.direction.toUpperCase()}</button></>}
      </div> : null)}
    </div>
  </div>;
}
