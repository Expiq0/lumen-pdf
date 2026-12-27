import { useEffect, useRef, useState } from 'react';
import { Page } from 'react-pdf';

export default function Thumbnail({ page, selected, click }: { page: number; selected: boolean; click: () => void }) {
  const root = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!root.current) return;
    const observer = new IntersectionObserver(entries => setVisible(entries[0].isIntersecting), { rootMargin: '250px' });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  return <button ref={root} className={`thumbnail ${selected ? 'selected' : ''}`} onClick={click} aria-label={`Page ${page}`}>
    <div className="thumb-page">{visible ? <Page pageNumber={page} width={124} renderTextLayer={false} renderAnnotationLayer={false} loading={<div className="thumb-placeholder"/>}/> : <div className="thumb-placeholder"/>}</div><span>{String(page).padStart(2, '0')}</span>
  </button>;
}
