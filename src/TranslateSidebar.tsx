import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRightLeft, Check, Copy, Languages, LoaderCircle, Type, Volume2, X } from 'lucide-react';
import { useState } from 'react';
import { LANGUAGES } from './types';

type Props = {
  open: boolean; close: () => void; text: string; result: string; busy: boolean; error: string;
  source: string; target: string; detected: string; setSource: (value: string) => void;
  setTarget: (value: string) => void; swap: () => void; translate: () => void;
  onInsertTextBox: () => void;
  notify: (message: string) => void; language: 'en' | 'ar';
};

export default function TranslateSidebar(props: Props) {
  const [copied, setCopied] = useState<'source' | 'result' | null>(null);
  async function copy(value: string, which: 'source' | 'result') {
    try { await navigator.clipboard.writeText(value); setCopied(which); props.notify(props.language === 'ar' ? 'تم النسخ' : 'Copied to clipboard'); setTimeout(() => setCopied(null), 1500); }
    catch { props.notify(props.language === 'ar' ? 'تعذر النسخ' : 'Could not copy'); }
  }
  function speak(value: string, lang: string) {
    if (!('speechSynthesis' in window)) return props.notify('Speech is unavailable');
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(value);
    utterance.lang = lang === 'auto' ? props.detected || 'en' : lang;
    window.speechSynthesis.speak(utterance);
  }
  const ar = props.language === 'ar';
  return <AnimatePresence initial={false}>{props.open && <motion.aside className="translate-sidebar" initial={{ width: 0, opacity: 0 }} animate={{ width: 350, opacity: 1 }} exit={{ width: 0, opacity: 0 }} transition={{ type: 'spring', stiffness: 360, damping: 38 }} aria-label="Translate">
    <div className="sidebar-inner" dir={ar ? 'rtl' : 'ltr'}>
      <div className="sidebar-heading"><div className="heading-icon"><Languages size={18} /></div><div><div className="eyebrow">LUMEN TOOLS</div><h2>{ar ? 'ترجمة' : 'Translate'}</h2></div><button className="icon-button ml-auto" title={ar ? 'إغلاق' : 'Close'} aria-label="Close translate sidebar" onClick={props.close}><X size={18}/></button></div>
      <div className="translate-scroll">
        <div className="section-label">{ar ? 'اللغات' : 'LANGUAGES'}</div>
        <div className="language-bar">
          <label className="language-field"><span>{ar ? 'من' : 'FROM'}</span><select aria-label="Source language" value={props.source} onChange={e => props.setSource(e.target.value)}>{LANGUAGES.map(item => <option value={item.code} key={item.code}>{item.label}</option>)}</select></label>
          <motion.button whileTap={{ rotate: 180 }} className="swap-button" title="Swap languages" aria-label="Swap languages" onClick={props.swap}><ArrowRightLeft size={16}/></motion.button>
          <label className="language-field"><span>{ar ? 'إلى' : 'TO'}</span><select aria-label="Target language" value={props.target} onChange={e => props.setTarget(e.target.value)}>{LANGUAGES.filter(item => item.code !== 'auto').map(item => <option value={item.code} key={item.code}>{item.label}</option>)}</select></label>
        </div>
        {props.detected && props.source === 'auto' && <p className="detected">{ar ? 'تم التعرف على اللغة:' : 'Detected:'} {LANGUAGES.find(l => l.code === props.detected)?.label || props.detected}</p>}
        <div className="section-label mt-7">{ar ? 'النص المحدد' : 'SOURCE TEXT'}</div>
        <div className="translation-card source-card"><div className="card-actions"><button title="Copy source" aria-label="Copy source" onClick={() => copy(props.text, 'source')}>{copied === 'source' ? <Check size={15}/> : <Copy size={15}/>}</button><button title="Speak source" aria-label="Speak source" onClick={() => speak(props.text, props.source)}><Volume2 size={16}/></button></div><p dir="auto">{props.text || (ar ? 'حدد نصًا داخل PDF للترجمة' : 'Select text in the PDF to translate it.')}</p></div>
        <div className="translate-divider"><span>{ar ? 'الترجمة' : 'TRANSLATION'}</span></div>
        <div className="translation-card result-card"><div className="card-actions"><button disabled={!props.result} title="Copy translation" aria-label="Copy translation" onClick={() => copy(props.result, 'result')}>{copied === 'result' ? <Check size={15}/> : <Copy size={15}/>}</button><button disabled={!props.result} title="Speak translation" aria-label="Speak translation" onClick={() => speak(props.result, props.target)}><Volume2 size={16}/></button></div>
          {props.busy ? <div className="result-loading"><div className="shimmer-line"/><div className="shimmer-line short"/><LoaderCircle className="spin" size={16}/></div> : props.error ? <p className="error-text" role="alert">{props.error}</p> : <motion.p key={props.result} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} dir="auto">{props.result || (ar ? 'ستظهر الترجمة هنا' : 'Translation will appear here.')}</motion.p>}
        </div>
        <button className="insert-translation-button" onClick={props.onInsertTextBox} disabled={!props.result.trim() || props.busy}><Type size={16}/>{ar ? 'إدراج في مربع نص' : 'Insert into Text Box'}</button>
        <button className="primary-button translate-again" onClick={props.translate} disabled={!props.text || props.busy}>{ar ? 'ترجم الآن' : 'Translate now'}</button>
        <p className="privacy-note">{ar ? 'يُرسل النص المحدد إلى مزود الترجمة الذي اخترته فقط.' : 'Selected text is sent to your chosen translation provider.'}</p>
      </div>
    </div>
  </motion.aside>}</AnimatePresence>;
}
