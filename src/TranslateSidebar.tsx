import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRightLeft, Check, Copy, Languages, LoaderCircle, Type, Volume2, X } from 'lucide-react';
import { useState } from 'react';
import { LANGUAGES } from './types';
import { uiText, type UiLanguage } from './i18n';

type Props = {
  open: boolean; close: () => void; text: string; result: string; busy: boolean; error: string;
  source: string; target: string; detected: string; setSource: (value: string) => void;
  setTarget: (value: string) => void; swap: () => void; translate: () => void;
  onInsertTextBox: () => void;
  notify: (message: string) => void; language: UiLanguage;
};

export default function TranslateSidebar(props: Props) {
  const t = uiText(props.language);
  const [copied, setCopied] = useState<'source' | 'result' | null>(null);
  async function copy(value: string, which: 'source' | 'result') {
    try { await navigator.clipboard.writeText(value); setCopied(which); props.notify(t.copied); setTimeout(() => setCopied(null), 1500); }
    catch { props.notify(t.copyError); }
  }
  function speak(value: string, lang: string) {
    if (!('speechSynthesis' in window)) return props.notify(t.speechUnavailable);
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(value);
    utterance.lang = lang === 'auto' ? props.detected || 'en' : lang;
    window.speechSynthesis.speak(utterance);
  }
  return <AnimatePresence initial={false}>{props.open && <motion.aside className="translate-sidebar" initial={{ width: 0, opacity: 0 }} animate={{ width: 350, opacity: 1 }} exit={{ width: 0, opacity: 0 }} transition={{ type: 'spring', stiffness: 360, damping: 38 }} aria-label={t.translateSidebar}>
    <div className="sidebar-inner" dir={props.language === 'ar' ? 'rtl' : 'ltr'}>
      <div className="sidebar-heading"><div className="heading-icon"><Languages size={18} /></div><div><div className="eyebrow">{t.tools}</div><h2>{t.translate}</h2></div><button className="icon-button ml-auto" title={t.close} aria-label={t.close} onClick={props.close}><X size={18}/></button></div>
      <div className="translate-scroll">
        <div className="section-label">{t.languages}</div>
        <div className="language-bar">
          <label className="language-field"><span>{t.from}</span><select aria-label={t.sourceLanguage} value={props.source} onChange={e => props.setSource(e.target.value)}>{LANGUAGES.map(item => <option value={item.code} key={item.code}>{item.label}</option>)}</select></label>
          <motion.button whileTap={{ rotate: 180 }} className="swap-button" title={t.swapLanguages} aria-label={t.swapLanguages} onClick={props.swap}><ArrowRightLeft size={16}/></motion.button>
          <label className="language-field"><span>{t.to}</span><select aria-label={t.targetLanguage} value={props.target} onChange={e => props.setTarget(e.target.value)}>{LANGUAGES.filter(item => item.code !== 'auto').map(item => <option value={item.code} key={item.code}>{item.label}</option>)}</select></label>
        </div>
        {props.detected && props.source === 'auto' && <p className="detected">{t.detected} {LANGUAGES.find(l => l.code === props.detected)?.label || props.detected}</p>}
        <div className="section-label mt-7">{t.sourceText}</div>
        <div className="translation-card source-card"><div className="card-actions"><button title={t.copySource} aria-label={t.copySource} onClick={() => copy(props.text, 'source')}>{copied === 'source' ? <Check size={15}/> : <Copy size={15}/>}</button><button title={t.speakSource} aria-label={t.speakSource} onClick={() => speak(props.text, props.source)}><Volume2 size={16}/></button></div><p dir="auto">{props.text || t.selectText}</p></div>
        <div className="translate-divider"><span>{t.translation}</span></div>
        <div className="translation-card result-card"><div className="card-actions"><button disabled={!props.result} title={t.copyTranslation} aria-label={t.copyTranslation} onClick={() => copy(props.result, 'result')}>{copied === 'result' ? <Check size={15}/> : <Copy size={15}/>}</button><button disabled={!props.result} title={t.speakTranslation} aria-label={t.speakTranslation} onClick={() => speak(props.result, props.target)}><Volume2 size={16}/></button></div>
          {props.busy ? <div className="result-loading"><div className="shimmer-line"/><div className="shimmer-line short"/><LoaderCircle className="spin" size={16}/></div> : props.error ? <p className="error-text" role="alert">{props.error}</p> : <motion.p key={props.result} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} dir="auto">{props.result || t.translationPlaceholder}</motion.p>}
        </div>
        <button className="insert-translation-button" onClick={props.onInsertTextBox} disabled={!props.result.trim() || props.busy}><Type size={16}/>{t.insertTextBox}</button>
        <button className="primary-button translate-again" onClick={props.translate} disabled={!props.text || props.busy}>{t.translateNow}</button>
        <p className="privacy-note">{t.privacyNote}</p>
      </div>
    </div>
  </motion.aside>}</AnimatePresence>;
}
