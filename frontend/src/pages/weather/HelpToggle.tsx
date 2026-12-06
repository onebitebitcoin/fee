// 물음표 버튼을 누르면 설명이 펼쳐지는 칸. 판정 기준·계산 방식처럼 궁금한 사람만 읽으면 되는 글을 접어 둔다.
import { useId, useState, type ReactNode } from 'react';
import { Question, X } from '@phosphor-icons/react';

interface HelpSectionProps {
  /** 제목 줄(왼쪽). 물음표 버튼은 오른쪽 끝에 붙는다 */
  heading: ReactNode;
  /** 버튼의 스크린리더 이름 */
  helpLabel: string;
  help: ReactNode;
  children?: ReactNode;
  className?: string;
}

export function HelpSection({ heading, helpLabel, help, children, className = '' }: HelpSectionProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <section className={className}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">{heading}</div>
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={open ? `${helpLabel} 닫기` : helpLabel}
          className="w-9 h-9 -mr-1.5 -my-2 flex items-center justify-center rounded-full text-label-tertiary hover:text-label-secondary hover:bg-fill-primary transition-colors flex-shrink-0"
        >
          {open ? <X className="w-4 h-4" weight="bold" /> : <Question className="w-[18px] h-[18px]" weight="bold" />}
        </button>
      </div>
      {open && (
        <div id={panelId} className="mt-2 mb-1 rounded-xl bg-fill-tertiary px-3 py-2.5 text-[11px] leading-relaxed text-label-secondary">
          {help}
        </div>
      )}
      {children}
    </section>
  );
}
